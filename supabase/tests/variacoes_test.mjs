// Suíte da Fase 3: grade de cores × tamanhos (20261209000000_variacoes.sql).
// Banco em memória (veja run.mjs). Nada fala com o banco real.
export default async function ({ db, anon, admin, user, check }) {
  const q = async (sql, p) => (await db.query(sql, p)).rows
  const um = async (sql, p) => (await q(sql, p))[0]

  if (!(await q('select 1 from public.categorias')).length) {
    await db.exec(`insert into public.categorias (slug, nome, ordem) values ('roupas','Roupas',1),('perfumes','Perfumes',5);`)
  }
  const cat = (await um(`select id from public.categorias order by id limit 1`)).id

  // produto de teste (como no catálogo real: lista com erro de digitação "G e M")
  let r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque, tamanhos, cores, marca)
                       values ('Camiseta Teste', $1, 100, 3, array['G e M'], array['Preta','azul claro e branca'], 'Zara') returning id`, [cat])
  check('cria produto', !r.error, r.error?.message)
  const pid = r.rows[0].id
  r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque) values ('Perfume Teste', $1, 50, 4) returning id`, [cat])
  const perfume = r.rows[0].id

  // ---------- quem pode gravar a grade ----------
  const grade1 = JSON.stringify([
    { nome: 'Preta', hex: '#111111', tamanhos: [{ tamanho: 'gg', estoque: 1 }, { tamanho: 'P', estoque: 3 }, { tamanho: 'M', estoque: 2 }] },
    { nome: 'Azul claro', hex: '#7ec8e3', tamanhos: [{ tamanho: 'M', estoque: 1 }] },
  ])
  r = await anon(`select public.salvar_grade($1, $2::jsonb)`, [pid, grade1])
  check('anon NÃO grava grade', !!r.error)
  r = await user(`select public.salvar_grade($1, $2::jsonb)`, [pid, grade1])
  check('não-admin NÃO grava grade', !!r.error && /administradores/.test(r.error.message), r.error?.message)
  r = await anon(`insert into public.produto_variacoes (produto_id, cor_id, tamanho, estoque) values (${pid}, 1, 'X', 99)`)
  check('anon NÃO insere variação direto', !!r.error)
  r = await admin(`insert into public.produto_cores (produto_id, nome, hex) values (${pid}, 'Hack', '#000000')`)
  check('nem o admin grava cor direto (só via RPC)', !!r.error)

  // ---------- grava grade ----------
  r = await admin(`select public.salvar_grade($1, $2::jsonb) as g`, [pid, grade1])
  check('admin grava grade', !r.error, r.error?.message)
  const g = r.rows?.[0]?.g || []
  check('grade devolvida com 2 cores na ordem', g.length === 2 && g[0].nome === 'Preta' && g[1].nome === 'Azul claro', JSON.stringify(g))
  check('hex normalizado em maiúsculas', g[1]?.hex === '#7EC8E3', g[1]?.hex)
  check('tamanhos em ordem natural e maiúsculos', JSON.stringify(g[0]?.tamanhos.map((t) => t.tamanho)) === '["P","M","GG"]', JSON.stringify(g[0]?.tamanhos))
  let p = await um(`select estoque, tamanhos, cores from public.produtos where id = $1`, [pid])
  check('estoque do produto = soma (1+3+2+1 = 7)', p.estoque === 7, String(p.estoque))
  check('tamanhos derivados corrigem "G e M"', JSON.stringify(p.tamanhos) === '["P","M","GG"]', JSON.stringify(p.tamanhos))
  check('cores derivadas', JSON.stringify(p.cores) === '["Preta","Azul claro"]', JSON.stringify(p.cores))

  r = await admin(`update public.produtos set estoque = 999 where id = $1 returning estoque`, [pid])
  check('total não pode ser digitado com grade (continua a soma)', r.rows?.[0]?.estoque === 7, JSON.stringify(r.rows))

  // ---------- validações ----------
  const erro = async (grade, re, nome) => {
    const x = await admin(`select public.salvar_grade($1, $2::jsonb)`, [pid, JSON.stringify(grade)])
    check(nome, !!x.error && re.test(x.error.message), x.error?.message || 'sem erro')
  }
  await erro([{ nome: 'Preta', hex: '#111111', tamanhos: [{ tamanho: 'M' }] }, { nome: 'preta', hex: '#000000', tamanhos: [{ tamanho: 'M' }] }], /repetida/, 'cor repetida é recusada')
  await erro([{ nome: 'Preta', hex: '#111111', tamanhos: [{ tamanho: 'M' }, { tamanho: ' m ' }] }], /repetido/, 'tamanho repetido na mesma cor é recusado')
  await erro([{ nome: 'Preta', hex: 'preto', tamanhos: [{ tamanho: 'M' }] }], /tom inválido/, 'hex inválido é recusado')
  await erro([{ nome: 'Preta', hex: '#111111', tamanhos: [{ tamanho: 'M', estoque: -1 }] }], /quantidade inválida/, 'quantidade negativa é recusada')
  await erro([{ nome: 'Preta', hex: '#111111', tamanhos: [] }], /de 1 a 30 tamanhos/, 'cor sem tamanho é recusada')
  p = await um(`select estoque from public.produtos where id = $1`, [pid])
  check('erro não altera nada (transação)', p.estoque === 7)

  // ---------- fotos por cor ----------
  const preta = g[0].id
  const azul = g[1].id
  r = await admin(`insert into public.produto_imagens (produto_id, caminho, ordem, cor_id) values ($1, $2, 0, $3), ($1, $4, 1, $5), ($1, $6, 2, null)`,
    [pid, `${pid}/a.jpg`, preta, `${pid}/b.jpg`, azul, `${pid}/c.jpg`])
  check('admin grava foto amarrada à cor', !r.error, r.error?.message)
  r = await admin(`insert into public.produto_imagens (produto_id, caminho, ordem, cor_id) values ($1, $2, 3, $3)`, [perfume, `${perfume}/x.jpg`, preta])
  check('foto NÃO pode usar cor de outro produto', !!r.error)
  r = await anon(`select grade, imagens from public.vw_produtos where id = $1`, [pid])
  check('visitante lê a grade com fotos por cor', !r.error && r.rows[0].grade[0].imagens[0] === `${pid}/a.jpg` && r.rows[0].imagens.length === 3, r.error?.message || JSON.stringify(r.rows?.[0]?.grade))

  // ---------- venda pela vitrine ----------
  const pedido = (n, itens) => JSON.stringify({ pedidoSite: `RSN-2026-${String(n).padStart(6, '0')}`, cliente: { nome: 'Teste', email: `v${n}@example.test` }, itens })
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(1, [{ produtoId: `crm-${pid}`, quantidade: 1 }])])
  check('vitrine: produto com grade exige cor/tamanho', !!r.error && /escolha uma cor e um tamanho/.test(r.error.message), r.error?.message)
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(2, [{ produtoId: `crm-${pid}`, quantidade: 1, tamanho: 'G', cor: 'Preta' }])])
  check('vitrine: tamanho inexistente na cor é recusado', !!r.error && /escolha uma cor/.test(r.error.message), r.error?.message)
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(3, [{ produtoId: `crm-${pid}`, quantidade: 2, tamanho: 'p', cor: 'preta' }])])
  check('vitrine: compra Preta P x2 (sem diferenciar maiúsculas)', !r.error, r.error?.message)
  let v = await um(`select estoque from public.produto_variacoes where cor_id = $1 and tamanho = 'P'`, [preta])
  check('baixa só na variação Preta P (3 -> 1)', v.estoque === 1, String(v.estoque))
  p = await um(`select estoque from public.produtos where id = $1`, [pid])
  check('total do produto acompanha (7 -> 5)', p.estoque === 5, String(p.estoque))
  let it = await um(`select tamanho, cor, variacao_id from public.venda_itens order by venda_id desc limit 1`)
  check('item grava nome canônico e variacao_id', it.tamanho === 'P' && it.cor === 'Preta' && it.variacao_id != null, JSON.stringify(it))

  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(4, [{ produtoId: `crm-${pid}`, quantidade: 2, tamanho: 'GG', cor: 'Preta' }])])
  check('vitrine: mais que o estoque da variação -> 409', !!r.error && r.error.code === 'PT409' && /Preta GG \(disponível: 1\)/.test(r.error.message), r.error?.message)
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(5, [
    { produtoId: `crm-${pid}`, quantidade: 1, tamanho: 'M', cor: 'Azul claro' },
    { produtoId: `crm-${pid}`, quantidade: 5, tamanho: 'M', cor: 'Preta' },
  ])])
  check('falha em 1 item desfaz o pedido inteiro', !!r.error)
  v = await um(`select estoque from public.produto_variacoes where cor_id = $1 and tamanho = 'M'`, [azul])
  check('... e não baixa a outra variação', v.estoque === 1, String(v.estoque))
  check('... nem grava venda', (await q(`select 1 from public.vendas where pedido_site = 'RSN-2026-000005'`)).length === 0)

  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(6, [
    { produtoId: `crm-${pid}`, quantidade: 1, tamanho: 'M', cor: 'Preta' },
    { produtoId: `crm-${pid}`, quantidade: 1, tamanho: 'M', cor: 'Preta' },
  ])])
  check('mesma variação em 2 linhas soma (2 <= 2)', !r.error, r.error?.message)
  v = await um(`select estoque from public.produto_variacoes where cor_id = $1 and tamanho = 'M'`, [preta])
  check('Preta M zerada', v.estoque === 0, String(v.estoque))

  // ---------- produto sem grade continua igual ----------
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(7, [{ produtoId: `crm-${perfume}`, quantidade: 4 }])])
  check('produto sem grade: venda normal', !r.error, r.error?.message)
  p = await um(`select estoque from public.produtos where id = $1`, [perfume])
  check('produto sem grade: estoque 4 -> 0', p.estoque === 0, String(p.estoque))

  // ---------- gestão: venda + cancelamento ----------
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [JSON.stringify({ canal: 'loja_fisica', pagamento: 'pix', itens: [{ produtoId: String(pid), quantidade: 1, tamanho: 'GG', cor: 'Preta' }] })])
  check('gestão vende Preta GG', !r.error, r.error?.message)
  const vendaG = r.rows?.[0]?.v?.id
  v = await um(`select estoque from public.produto_variacoes where cor_id = $1 and tamanho = 'GG'`, [preta])
  check('Preta GG 1 -> 0', v.estoque === 0, String(v.estoque))
  r = await admin(`select public.cancelar_venda($1)`, [vendaG])
  check('cancela venda', !r.error, r.error?.message)
  v = await um(`select estoque from public.produto_variacoes where cor_id = $1 and tamanho = 'GG'`, [preta])
  check('cancelamento devolve à variação (0 -> 1)', v.estoque === 1, String(v.estoque))

  // ---------- estoque ausente = mantém (não sobrescreve venda feita com o formulário aberto) ----------
  r = await admin(`select public.salvar_grade($1, $2::jsonb) as g`, [pid, JSON.stringify([
    { id: preta, nome: 'Preto', hex: '#000000', tamanhos: [{ tamanho: 'P' }, { tamanho: 'M' }, { tamanho: 'GG', estoque: 4 }, { tamanho: '42', estoque: 2 }] },
    { id: azul, nome: 'Azul claro', hex: '#7EC8E3', tamanhos: [{ tamanho: 'M' }] },
  ])])
  check('renomeia cor e mantém estoques não enviados', !r.error, r.error?.message)
  const g2 = r.rows?.[0]?.g || []
  const est = Object.fromEntries((g2[0]?.tamanhos || []).map((t) => [t.tamanho, t.estoque]))
  check('P mantém 1, M mantém 0, GG = 4, 42 novo = 2', est.P === 1 && est.M === 0 && est.GG === 4 && est['42'] === 2, JSON.stringify(est))
  check('cor renomeada mantém id (fotos continuam ligadas)', g2[0]?.id === preta && g2[0]?.nome === 'Preto' && g2[0]?.imagens?.length === 1)

  // troca de nomes entre cores (A<->B) sem violar o índice único
  r = await admin(`select public.salvar_grade($1, $2::jsonb) as g`, [pid, JSON.stringify([
    { id: preta, nome: 'Azul claro', hex: '#7EC8E3', tamanhos: [{ tamanho: 'P' }] },
    { id: azul, nome: 'Preto', hex: '#000000', tamanhos: [{ tamanho: 'M' }] },
  ])])
  check('troca nomes entre duas cores', !r.error, r.error?.message)
  // volta
  await admin(`select public.salvar_grade($1, $2::jsonb)`, [pid, JSON.stringify([
    { id: preta, nome: 'Preto', hex: '#000000', tamanhos: [{ tamanho: 'P' }, { tamanho: 'GG' }] },
    { id: azul, nome: 'Azul claro', hex: '#7EC8E3', tamanhos: [{ tamanho: 'M' }] },
  ])])

  // ---------- remover cor: variações saem, foto fica geral ----------
  r = await admin(`select public.salvar_grade($1, $2::jsonb) as g`, [pid, JSON.stringify([
    { id: preta, nome: 'Preto', hex: '#000000', tamanhos: [{ tamanho: 'P' }, { tamanho: 'GG' }] },
  ])])
  check('remove a cor Azul claro', !r.error && r.rows[0].g.length === 1, r.error?.message)
  const fotoB = await um(`select cor_id from public.produto_imagens where caminho = $1`, [`${pid}/b.jpg`])
  check('foto da cor removida continua no produto, sem cor', fotoB && fotoB.cor_id === null, JSON.stringify(fotoB))
  p = await um(`select estoque, cores from public.produtos where id = $1`, [pid])
  check('total recalculado (P1 + GG0 recriado = 1) e cores = [Preto]', p.estoque === 1 && JSON.stringify(p.cores) === '["Preto"]', JSON.stringify(p))

  // ---------- cancelar venda antiga cuja variação saiu ----------
  // venda da Azul claro M (pedido 5 falhou; usa uma venda manual antiga sem variacao_id)
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [JSON.stringify({ canal: 'outro', pagamento: 'pix', itens: [{ produtoId: String(pid), quantidade: 1, tamanho: 'P', cor: 'Preto' }] })])
  const vendaP = r.rows?.[0]?.v?.id
  await db.query(`update public.venda_itens set variacao_id = null, cor = 'Verde', tamanho = 'XG' where venda_id = $1`, [vendaP])
  r = await admin(`select public.cancelar_venda($1)`, [vendaP])
  check('cancela venda antiga sem variação correspondente', !r.error, r.error?.message)
  v = await um(`select v.estoque, c.nome from public.produto_variacoes v join public.produto_cores c on c.id = v.cor_id where v.produto_id = $1 and v.tamanho = 'XG'`, [pid])
  check('... estoque volta numa variação Verde XG criada', v && v.estoque === 1 && v.nome === 'Verde', JSON.stringify(v))

  // ---------- esvaziar a grade: volta a ser produto simples ----------
  r = await admin(`select public.salvar_grade($1, '[]'::jsonb) as g`, [pid])
  check('grade vazia aceita', !r.error && r.rows[0].g.length === 0, r.error?.message)
  r = await admin(`update public.produtos set estoque = 9 where id = $1 returning estoque`, [pid])
  check('sem grade, o estoque volta a ser editável', r.rows?.[0]?.estoque === 9, JSON.stringify(r.rows))

  // ---------- limite de fotos subiu para 40 ----------
  await db.query(`insert into public.produto_imagens (produto_id, caminho, ordem) select $1::bigint, $1::bigint::text || '/f' || g || '.jpg', g from generate_series(10, 46) g`, [perfume])
  const n = (await um(`select count(*)::int n from public.produto_imagens where produto_id = $1`, [perfume])).n
  r = await admin(`insert into public.produto_imagens (produto_id, caminho, ordem) values ($1, $2, 99)`, [perfume, `${perfume}/extra.jpg`])
  check('limite de 40 fotos por produto', n === 37 && !r.error, `${n} ${r.error?.message || ''}`)
  r = await admin(`insert into public.produto_imagens (produto_id, caminho, ordem) values ($1, $2, 100), ($1, $3, 101), ($1, $4, 102)`, [perfume, `${perfume}/e1.jpg`, `${perfume}/e2.jpg`, `${perfume}/e3.jpg`])
  check('41ª foto é recusada', !!r.error && /40 imagens/.test(r.error.message), r.error?.message)
}
