// Suíte da Fase 4: selo manual, pagamento da vitrine, crediário, trocas e devoluções
// (20261210000000_fase4_vendas_trocas.sql). Banco em memória (veja run.mjs).
export default async function ({ db, anon, admin, user, check }) {
  const q = async (sql, p) => (await db.query(sql, p)).rows
  const um = async (sql, p) => (await q(sql, p))[0]

  if (!(await q('select 1 from public.categorias')).length) {
    await db.exec(`insert into public.categorias (slug, nome, ordem) values ('roupas','Roupas',1);`)
  }
  const cat = (await um(`select id from public.categorias order by id limit 1`)).id

  // ---------- selo manual ----------
  let r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque, marca) values ('Polo F4', $1, 100, 0, 'TXC') returning id, selo_ultimas`, [cat])
  check('produto novo nasce sem selo', !r.error && r.rows[0].selo_ultimas === false, r.error?.message)
  const pid = r.rows[0].id
  r = await admin(`update public.produtos set selo_ultimas = true where id = $1`, [pid])
  check('admin marca o selo', !r.error, r.error?.message)
  r = await anon(`select selo_ultimas from public.vw_produtos where id = $1`, [pid])
  check('visitante lê o selo na vw_produtos', !r.error && r.rows[0]?.selo_ultimas === true, r.error?.message)

  r = await admin(`select public.salvar_grade($1, $2::jsonb) as g`, [pid, JSON.stringify([
    { nome: 'Preta', hex: '#111111', tamanhos: [{ tamanho: 'M', estoque: 5 }, { tamanho: 'G', estoque: 5 }] },
  ])])
  check('grade do produto de teste', !r.error, r.error?.message)
  const varM = async () => (await um(`select v.estoque from public.produto_variacoes v where v.produto_id = $1 and v.tamanho = 'M'`, [pid])).estoque
  const varG = async () => (await um(`select v.estoque from public.produto_variacoes v where v.produto_id = $1 and v.tamanho = 'G'`, [pid])).estoque

  // ---------- vitrine: Pix / crédito ----------
  const pedido = (n, pagamento) => JSON.stringify({
    pedidoSite: `RSN-2026-${String(900 + n).padStart(6, '0')}`, pagamento,
    cliente: { nome: 'Teste F4', email: `f4-${n}@example.test` },
    itens: [{ produtoId: `crm-${pid}`, quantidade: 1, tamanho: 'M', cor: 'Preta' }],
  })
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(1, 'pix')])
  check('vitrine registra pedido com Pix', !r.error, r.error?.message)
  let v = await um(`select pagamento, recebido from public.vendas where pedido_site = 'RSN-2026-000901'`)
  check('pagamento pix gravado', v?.pagamento === 'pix' && v.recebido === true, JSON.stringify(v))
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(2, 'crediario')])
  v = await um(`select pagamento from public.vendas where pedido_site = 'RSN-2026-000902'`)
  check('vitrine NÃO consegue crediário (vira outro)', !r.error && v?.pagamento === 'outro', r.error?.message || JSON.stringify(v))
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(3, 'credito')])
  v = await um(`select pagamento from public.vendas where pedido_site = 'RSN-2026-000903'`)
  check('vitrine registra crédito', !r.error && v?.pagamento === 'credito', r.error?.message)
  check('estoque M 5 -> 2', (await varM()) === 2, String(await varM()))

  // ---------- crediário ----------
  const venda = (extra) => JSON.stringify({ canal: 'loja_fisica', data: '2026-12-10', itens: [{ produtoId: String(pid), quantidade: 2, tamanho: 'G', cor: 'Preta' }], ...extra })
  r = await admin(`select public.registrar_venda($1::jsonb)`, [venda({ pagamento: 'crediario' })])
  check('crediário sem data é recusado', !!r.error && /data programada/.test(r.error.message), r.error?.message)
  r = await admin(`select public.registrar_venda($1::jsonb)`, [venda({ pagamento: 'crediario', recebimentoPrevisto: '2026-12-01' })])
  check('crediário com data anterior à venda é recusado', !!r.error && /anterior/.test(r.error.message), r.error?.message)
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [venda({ pagamento: 'crediario', recebimentoPrevisto: '2027-01-10' })])
  check('crediário com data é registrado', !r.error, r.error?.message)
  const cred = r.rows?.[0]?.v
  check('crediário nasce a receber, com a data', cred?.recebido === false && cred?.recebimentoPrevisto === '2027-01-10' && cred?.pagamento === 'crediario', JSON.stringify(cred))
  r = await user(`select public.marcar_recebido($1)`, [cred.id])
  check('não-admin não marca recebido', !!r.error)
  r = await admin(`select public.marcar_recebido($1) as v`, [cred.id])
  check('admin marca crediário recebido', !r.error && r.rows[0].v.recebido === true && r.rows[0].v.pagamento === 'crediario', r.error?.message)

  // ---------- devolução parcial ----------
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [JSON.stringify({
    canal: 'loja_fisica', pagamento: 'pix', desconto: 20,
    itens: [{ produtoId: String(pid), quantidade: 2, tamanho: 'M', cor: 'Preta' }],
  })])
  check('venda para devolver (2 x 100, desconto 20)', !r.error, r.error?.message)
  const vd = r.rows[0].v
  check('estoque M 2 -> 0', (await varM()) === 0)
  r = await anon(`select public.registrar_troca_devolucao($1::jsonb)`, [JSON.stringify({ tipo: 'devolucao', vendaId: vd.id, itens: [{ item: 1, quantidade: 1 }] })])
  check('anon NÃO registra devolução', !!r.error)
  r = await user(`select public.registrar_troca_devolucao($1::jsonb)`, [JSON.stringify({ tipo: 'devolucao', vendaId: vd.id, itens: [{ item: 1, quantidade: 1 }] })])
  check('não-admin NÃO registra devolução', !!r.error && /administradores/.test(r.error.message), r.error?.message)
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb) as t`, [JSON.stringify({ tipo: 'devolucao', vendaId: vd.id, itens: [{ item: 1, quantidade: 1 }], motivo: 'Não serviu' })])
  check('admin devolve 1 unidade', !r.error, r.error?.message)
  let t = r.rows?.[0]?.t
  check('valor devolvido com desconto rateado (100 x 180/200 = 90)', Number(t?.troca?.valor_devolvido) === 90 && t?.troca?.resolucao === 'reembolso', JSON.stringify(t?.troca))
  check('venda mostra valorDevolvido e qtdDevolvida', Number(t?.venda?.valorDevolvido) === 90 && t?.venda?.itens?.[0]?.qtdDevolvida === 1, JSON.stringify(t?.venda))
  check('estoque M volta 0 -> 1', (await varM()) === 1, String(await varM()))
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb)`, [JSON.stringify({ tipo: 'devolucao', vendaId: vd.id, itens: [{ item: 1, quantidade: 2 }] })])
  check('não devolve mais do que restou', !!r.error && /restam 1/.test(r.error.message), r.error?.message)
  check('... e nada muda', (await varM()) === 1)
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb) as t`, [JSON.stringify({ tipo: 'devolucao', vendaId: vd.id, itens: [{ item: 1, quantidade: 1 }], resolucao: 'vale_presente' })])
  t = r.rows?.[0]?.t
  check('última devolução fecha o valor exato (180 no total)', !r.error && Number(t?.venda?.valorDevolvido) === 180, r.error?.message || JSON.stringify(t?.venda))
  check('vale-presente gerado com código', /^VALE-[A-Z0-9]{6}$/.test(t?.vale?.codigo ?? '') && Number(t?.vale?.valor) === 90, JSON.stringify(t?.vale))
  check('estoque M 1 -> 2', (await varM()) === 2)
  r = await admin(`select public.cancelar_venda($1)`, [vd.id])
  check('cancelar venda já toda devolvida não repõe de novo', !r.error && (await varM()) === 2, r.error?.message || String(await varM()))

  // ---------- troca com diferença a pagar (ordem em aberto) ----------
  r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque, marca) values ('Calça F4', $1, 150, 3, 'Jeans') returning id`, [cat])
  const calca = r.rows[0].id
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [JSON.stringify({
    canal: 'whatsapp', pagamento: 'pix', cliente: { nome: 'Cliente Troca' },
    itens: [{ produtoId: String(pid), quantidade: 1, tamanho: 'G', cor: 'Preta' }],
  })])
  const vt = r.rows[0].v
  const gAntes = await varG()
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb)`, [JSON.stringify({ tipo: 'troca', vendaId: vt.id, itens: [{ item: 1, quantidade: 1 }] })])
  check('troca sem produto novo é recusada', !!r.error && /produto/.test(r.error.message), r.error?.message)
  check('... e o estoque não muda (transação)', (await varG()) === gAntes)
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb) as t`, [JSON.stringify({
    tipo: 'troca', vendaId: vt.id, itens: [{ item: 1, quantidade: 1 }], pagamentoDiferenca: 'pendente',
    novos: [{ produtoId: String(calca), quantidade: 1 }],
  })])
  check('troca polo (100) -> calça (150) com pagamento em aberto', !r.error, r.error?.message)
  t = r.rows?.[0]?.t
  check('diferença 50 em aberto', Number(t?.troca?.diferenca) === 50 && t?.troca?.resolucao === 'pagamento_pendente', JSON.stringify(t?.troca))
  check('venda nova: total cheio 150 com crédito de 100, a receber, ligada à original', Number(t?.vendaNova?.total) === 150 && Number(t?.vendaNova?.creditoTroca) === 100 && Number(t?.vendaNova?.desconto) === 0 && t?.vendaNova?.recebido === false && t?.vendaNova?.trocaOrigemId === vt.id && t?.vendaNova?.clienteNome === 'Cliente Troca', JSON.stringify(t?.vendaNova))
  check('estoque: polo G volta, calça baixa', (await varG()) === gAntes + 1 && (await um(`select estoque from public.produtos where id = $1`, [calca])).estoque === 2)
  r = await admin(`select public.marcar_recebido($1)`, [t.vendaNova.id])
  check('ordem em aberto exige a forma de pagamento', !!r.error && /forma de pagamento/.test(r.error.message), r.error?.message)
  r = await admin(`select public.marcar_recebido($1, 'dinheiro') as v`, [t.vendaNova.id])
  check('ordem recebida em dinheiro', !r.error && r.rows[0].v.recebido === true && r.rows[0].v.pagamento === 'dinheiro', r.error?.message)

  // ---------- troca com crédito sobrando (vale) ----------
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [JSON.stringify({
    canal: 'loja_fisica', pagamento: 'credito', itens: [{ produtoId: String(calca), quantidade: 1 }],
  })])
  const vc = r.rows[0].v
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb) as t`, [JSON.stringify({
    tipo: 'troca', vendaId: vc.id, itens: [{ item: 1, quantidade: 1 }], resolucao: 'desconto',
    novos: [{ produtoId: String(pid), quantidade: 1, tamanho: 'M', cor: 'Preta' }],
  })])
  t = r.rows?.[0]?.t
  check('troca calça (150) -> polo (100) gera desconto de 50', !r.error && Number(t?.vale?.valor) === 50 && t?.vale?.tipo === 'desconto' && Number(t?.vendaNova?.total) === 100 && Number(t?.vendaNova?.creditoTroca) === 100, r.error?.message || JSON.stringify(t))
  r = await admin(`select public.alterar_vale($1, 'usado') as x`, [t.vale.id])
  check('vale marcado como usado', !r.error && r.rows[0].x.status === 'usado', r.error?.message)

  // ---------- leitura protegida ----------
  r = await anon(`select * from public.trocas`)
  check('visitante NÃO lê trocas', !!r.error || r.rows.length === 0)
  r = await anon(`select * from public.vales`)
  check('visitante NÃO lê vales', !!r.error || r.rows.length === 0)
  r = await user(`select * from public.trocas`)
  check('não-admin NÃO vê trocas', !!r.error || r.rows.length === 0)
  r = await admin(`select count(*)::int as n from public.trocas`)
  check('admin vê as trocas registradas (4)', !r.error && r.rows[0].n === 4, r.error?.message || JSON.stringify(r.rows))
}
