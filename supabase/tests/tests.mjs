// Suíte principal: segurança (RLS, grants, RPCs), regras de venda/estoque, integridade e imagens.
// Roda contra o esquema de ../migrations num banco em memória (veja run.mjs).
export default async function ({ db, anon, admin, user, check, info }) {
  const q = async (sql, p) => (await db.query(sql, p)).rows

  // ---------- categorias ----------
  // As migrações NÃO semeiam categorias: elas chegam pela etapa de importação (migracao-saida/importacao.sql).
  // Por isso isto é só uma observação; sem categorias, a suíte cria as 6 da loja para poder testar.
  const cats = await q('select slug, nome from public.categorias order by ordem, id')
  info(cats.length
    ? `categorias já presentes após as migrações: ${cats.length}`
    : 'nenhuma categoria após as migrações (esperado: vêm da importação) — a suíte cria as 6 da loja')
  if (!cats.length) {
    await db.exec(`insert into public.categorias (slug, nome, ordem) values
      ('roupas','Roupas',1),('bones','Bonés',2),('oculos','Óculos',3),('relogios','Relógios',4),('perfumes','Perfumes',5),('acessorios','Acessórios',6);
      insert into public.subcategorias (categoria_id, nome) select id, 'Colares' from public.categorias where slug='acessorios';
      insert into public.subcategorias (categoria_id, nome) select id, 'Juliet' from public.categorias where slug='oculos';`)
  }
  const catId = (await q(`select id from public.categorias where slug='acessorios'`))[0].id
  const subId = (await q(`select s.id from public.subcategorias s where s.categoria_id=$1 and lower(s.nome)='colares'`, [catId]))[0]?.id

  // ---------- admin product CRUD ----------
  let r = await admin(`insert into public.produtos (nome, categoria_id, subcategoria_id, preco, estoque, tamanhos)
                       values ('Corrente Groumette Ouro 18k', $1, $2, 239.90, 3, array['P','p',' M ']) returning id, slug, tamanhos`, [catId, subId])
  check('admin inserts product', !r.error, r.error?.message)
  const pid = r.rows?.[0]?.id
  check('slug generated like CRM', r.rows?.[0]?.slug === `corrente-groumette-ouro-18k-${pid}`, r.rows?.[0]?.slug)
  check('list normalized (dedupe/trim)', JSON.stringify(r.rows?.[0]?.tamanhos) === '["P","M"]', JSON.stringify(r.rows?.[0]?.tamanhos))
  r = await admin(`update public.produtos set preco = 199.90 where id = $1 returning preco`, [pid])
  check('admin updates price', !r.error && Number(r.rows[0].preco) === 199.9, r.error?.message)
  r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque, ativo) values ('Inativo', $1, 10, 5, false) returning id`, [catId])
  const pidInativo = r.rows?.[0]?.id

  // ---------- anon / non-admin read rules ----------
  r = await anon(`select id from public.vw_produtos`)
  check('anon reads catalog view', !r.error, r.error?.message)
  check('anon sees only active products', r.rows && r.rows.every((x) => x.id !== pidInativo) && r.rows.some((x) => x.id === pid))
  r = await user(`select id from public.vw_produtos`)
  check('non-admin authenticated sees only active', r.rows && r.rows.every((x) => x.id !== pidInativo))
  r = await admin(`select id from public.vw_produtos`)
  check('admin sees inactive too', r.rows && r.rows.some((x) => x.id === pidInativo))
  r = await anon(`select * from public.clientes`)
  check('anon cannot read clientes', !!r.error || r.rows.length === 0, r.error?.message)
  r = await user(`select * from public.clientes`)
  check('non-admin cannot read clientes', !!r.error || r.rows.length === 0)
  r = await anon(`select * from public.vendas`)
  check('anon cannot read vendas', !!r.error || r.rows.length === 0)
  r = await anon(`insert into public.produtos (nome, categoria_id, preco) values ('hack', ${catId}, 1)`)
  check('anon cannot insert product', !!r.error)
  r = await user(`update public.produtos set preco = 1 where id = ${pid} returning id`)
  check('non-admin cannot update product', !!r.error || r.rows.length === 0)
  r = await anon(`select mostrar_demonstrativos from public.configuracoes`)
  check('anon reads mostrar_demonstrativos', !r.error, r.error?.message)
  r = await anon(`select estoque_minimo from public.configuracoes`)
  check('anon cannot read estoque_minimo (column grant)', !!r.error)
  r = await user(`update public.perfis set admin = true where id = auth.uid() returning admin`)
  check('user cannot promote self to admin', !!r.error || r.rows.length === 0, r.error?.message)
  r = await anon(`select public.registrar_venda('{}'::jsonb)`)
  check('anon cannot call registrar_venda', !!r.error)
  r = await user(`select public.registrar_venda('{"itens":[]}'::jsonb)`)
  check('non-admin cannot call registrar_venda', !!r.error && /administradores|permission/i.test(r.error.message), r.error?.message)
  r = await anon(`select public.cancelar_venda(1)`)
  check('anon cannot call cancelar_venda', !!r.error)
  r = await anon(`select interno.slugify('x')`)
  check('anon cannot call interno functions', !!r.error)

  // ---------- storefront checkout RPC (anon) ----------
  const pedido = (num, itens, cliente = { nome: 'Ana', email: 'ana@example.test', telefone: '11999990000' }) => JSON.stringify({ pedidoSite: num, cliente, itens })
  r = await anon(`select public.registrar_pedido_site($1::jsonb) as r`, [pedido('RSN-2026-100001', [{ produtoId: `crm-${pid}`, quantidade: 2, precoUnitario: 0.01 }])])
  check('anon checkout registers sale', !r.error && r.rows[0].r.ok === true, r.error?.message)
  let v = await q(`select v.*, (select json_agg(i) from public.venda_itens i where i.venda_id = v.id) itens from public.vendas v where pedido_site='RSN-2026-100001'`)
  check('site sale uses DB price, not browser price', Number(v[0]?.itens?.[0]?.preco_unitario) === 199.9, JSON.stringify(v[0]?.itens?.[0]))
  check('site sale shipping recalculated (<599 => 29.90)', Number(v[0]?.frete) === 29.9 && Number(v[0]?.total) === 429.7, `${v[0]?.frete} ${v[0]?.total}`)
  check('stock decremented 3 -> 1', (await q(`select estoque from public.produtos where id=$1`, [pid]))[0].estoque === 1)
  check('customer created from checkout', (await q(`select count(*)::int n from public.clientes where email='ana@example.test'`))[0].n === 1)
  r = await anon(`select public.registrar_pedido_site($1::jsonb) as r`, [pedido('RSN-2026-100001', [{ produtoId: `crm-${pid}`, quantidade: 1 }])])
  check('same order number is idempotent', !r.error && r.rows[0].r.repetido === true && (await q(`select estoque from public.produtos where id=$1`, [pid]))[0].estoque === 1, r.error?.message)
  const vendasAntes = (await q(`select count(*)::int n from public.vendas`))[0].n
  const clientesAntes = (await q(`select count(*)::int n from public.clientes`))[0].n
  r = await anon(`select public.registrar_pedido_site($1::jsonb) as r`, [pedido('RSN-2026-100002', [{ produtoId: `crm-${pid}`, quantidade: 5 }], { nome: 'Bia', email: 'bia@example.test' })])
  check('insufficient stock rejected', !!r.error && /Estoque insuficiente/.test(r.error.message), r.error?.message)
  check('rejected sale rolled back fully (no sale, no customer, stock intact)',
    (await q(`select count(*)::int n from public.vendas`))[0].n === vendasAntes &&
    (await q(`select count(*)::int n from public.clientes`))[0].n === clientesAntes &&
    (await q(`select estoque from public.produtos where id=$1`, [pid]))[0].estoque === 1)
  r = await anon(`select public.registrar_pedido_site($1::jsonb) as r`, [pedido('RSN-2026-100003', [{ produtoId: `crm-${pidInativo}`, quantidade: 1 }])])
  check('anon cannot buy inactive product', !!r.error, r.error?.message)
  r = await anon(`select public.registrar_pedido_site($1::jsonb) as r`, [pedido('RSN-2026-100004', [{ produtoId: 'rsn-012', quantidade: 1, precoUnitario: 349, produtoNome: 'Demo', categoria: 'Óculos' }])])
  check('demo item (rsn-xxx) sold as avulso without stock', !r.error, r.error?.message)
  r = await anon(`select public.registrar_pedido_site($1::jsonb) as r`, [pedido('HACK-1', [{ produtoId: `crm-${pid}`, quantidade: 1 }])])
  check('invalid order number rejected', !!r.error)

  // ---------- admin sale / cancel ----------
  await db.exec(`update public.produtos set estoque = 10 where id = ${pid}`)
  r = await admin(`select public.registrar_venda($1::jsonb) as r`, [JSON.stringify({ data: '2026-12-01', canal: 'loja_fisica', pagamento: 'pix', desconto: 10, frete: 0, observacao: 'balcão', itens: [{ produtoId: `crm-${pid}`, quantidade: 3, precoUnitario: 150 }], cliente: { nome: 'Carlos' } })])
  check('admin registers sale', !r.error, r.error?.message)
  const vj = r.rows?.[0]?.r
  check('sale JSON matches VendaCRM shape', vj && vj.id && vj.itens?.[0]?.produtoId === String(pid) && Number(vj.total) === 440 && vj.data === '2026-12-01', JSON.stringify(vj))
  check('stock 10 -> 7', (await q(`select estoque from public.produtos where id=$1`, [pid]))[0].estoque === 7)
  r = await admin(`select public.cancelar_venda($1) as r`, [vj?.id])
  check('admin cancels sale', !r.error && r.rows[0].r.status === 'cancelada', r.error?.message)
  check('stock returned 7 -> 10', (await q(`select estoque from public.produtos where id=$1`, [pid]))[0].estoque === 10)
  r = await admin(`select public.cancelar_venda($1) as r`, [vj?.id])
  check('cancel twice -> 409', !!r.error && /já está cancelada/.test(r.error.message))
  r = await admin(`select public.registrar_venda($1::jsonb) as r`, [JSON.stringify({ canal: 'outro', pagamento: 'pix', desconto: 999, itens: [{ produtoId: `crm-${pid}`, quantidade: 1 }] })])
  check('discount > subtotal rejected', !!r.error)

  // ---------- integrity ----------
  const cli = (await q(`select id from public.clientes where email='ana@example.test'`))[0].id
  r = await admin(`delete from public.clientes where id = $1`, [cli])
  check('customer with sales cannot be deleted (FK restrict)', !!r.error && ['23503','23001'].includes(r.error.code), r.error?.code)
  r = await admin(`insert into public.vendas (canal, pagamento, subtotal, total) values ('site','pix',10,10)`)
  check('admin cannot write vendas directly (RPC only)', !!r.error)
  r = await admin(`update public.vendas set total = 1`)
  check('admin cannot update vendas directly', !!r.error)
  r = await admin(`delete from public.produtos where id = $1`, [pid])
  check('admin deletes product with sale history', !r.error, r.error?.message)
  check('sale items preserved with produto_id NULL', (await q(`select count(*)::int n from public.venda_itens where produto_codigo=$1 and produto_id is null`, [String(pid)]))[0].n >= 1)
  r = await admin(`insert into public.produtos (nome, categoria_id, preco) values ('Novo', ${catId}, 5) returning id`)
  check('deleted product id is never reused', r.rows?.[0]?.id > pid, `${r.rows?.[0]?.id} vs ${pid}`)

  // ---------- images ----------
  const p2 = r.rows[0].id
  r = await admin(`insert into public.produto_imagens (produto_id, caminho, ordem) values ($1, $2, 0)`, [p2, `${p2}/${p2}_abc.jpg`])
  check('admin inserts image row', !r.error, r.error?.message)
  r = await admin(`insert into public.produto_imagens (produto_id, caminho, ordem) values ($1, $2, 0)`, [p2, `999/${p2}_x.jpg`])
  check('image path must be in product folder', !!r.error)
  r = await anon(`insert into storage.objects (bucket_id, name) values ('produtos', '${p2}/x.jpg')`)
  check('anon cannot upload to storage', !!r.error)
  r = await user(`insert into storage.objects (bucket_id, name) values ('produtos', '${p2}/x.jpg')`)
  check('non-admin cannot upload to storage', !!r.error)
  r = await admin(`insert into storage.objects (bucket_id, name) values ('produtos', '${p2}/${p2}_ok.jpg')`)
  check('admin can upload to storage', !r.error, r.error?.message)
  const b = await q(`select public, file_size_limit from storage.buckets where id='produtos'`)
  check('bucket produtos is public with 15MB limit', b[0]?.public === true && Number(b[0]?.file_size_limit) === 15728640)

  // ---------- configuracoes ----------
  r = await admin(`update public.configuracoes set estoque_minimo = 3 where id returning estoque_minimo`)
  check('admin updates configuracoes', !r.error && r.rows[0]?.estoque_minimo === 3, r.error?.message)
  r = await user(`update public.configuracoes set estoque_minimo = 99 where id returning estoque_minimo`)
  check('non-admin cannot update configuracoes', !!r.error || r.rows.length === 0)
  r = await admin(`insert into public.subcategorias (categoria_id, nome) values (${catId}, 'Anéis') returning id`)
  check('admin adds subcategory', !r.error, r.error?.message)
}
