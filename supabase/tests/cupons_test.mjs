// Suíte dos cupons de desconto e do reembolso da diferença na troca
// (20261211000000_cupons_reembolso_troca.sql). Banco em memória (veja run.mjs).
export default async function ({ db, anon, admin, user, check }) {
  const q = async (sql, p) => (await db.query(sql, p)).rows
  const um = async (sql, p) => (await q(sql, p))[0]

  if (!(await q('select 1 from public.categorias')).length) {
    await db.exec(`insert into public.categorias (slug, nome, ordem) values ('roupas','Roupas',1);`)
  }
  const cat = (await um(`select id from public.categorias order by id limit 1`)).id
  let r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque, marca) values ('Camiseta Cupom', $1, 100, 20, 'TXC') returning id`, [cat])
  const pid = r.rows[0].id
  const estoque = async () => (await um(`select estoque from public.produtos where id = $1`, [pid])).estoque
  const salvar = (c) => admin(`select public.salvar_cupom($1::jsonb) as c`, [JSON.stringify(c)])

  // ---------- cadastro ----------
  r = await user(`select public.salvar_cupom($1::jsonb)`, [JSON.stringify({ codigo: 'X10', tipo: 'percentual', valor: 10 })])
  check('não-admin NÃO cria cupom', !!r.error && /administradores/.test(r.error.message), r.error?.message)
  r = await anon(`select public.salvar_cupom($1::jsonb)`, [JSON.stringify({ codigo: 'X10', tipo: 'percentual', valor: 10 })])
  check('visitante NÃO cria cupom', !!r.error)
  r = await salvar({ codigo: ' bem vindo10 ', descricao: 'Primeira compra', tipo: 'percentual', valor: 10 })
  check('admin cria cupom; código vira MAIÚSCULO sem espaços', !r.error && r.rows[0].c.codigo === 'BEMVINDO10' && r.rows[0].c.ativo === true, r.error?.message || JSON.stringify(r.rows?.[0]))
  const bem = r.rows[0].c
  r = await salvar({ codigo: 'BEMVINDO10', tipo: 'valor', valor: 5 })
  check('código repetido é recusado', !!r.error && /Já existe/.test(r.error.message), r.error?.message)
  r = await salvar({ codigo: 'PROMOÇÃO', tipo: 'percentual', valor: 10 })
  check('código com acento é recusado', !!r.error && /letras ou números/.test(r.error.message), r.error?.message)
  r = await salvar({ codigo: 'MEIA', tipo: 'percentual', valor: 150 })
  check('percentual acima de 100% é recusado', !!r.error && /100%/.test(r.error.message), r.error?.message)
  r = await salvar({ codigo: 'DATAS', tipo: 'valor', valor: 10, inicio: '2026-12-20', fim: '2026-12-10' })
  check('fim antes do início é recusado', !!r.error && /anterior/.test(r.error.message), r.error?.message)
  r = await salvar({ codigo: 'VINTE', tipo: 'valor', valor: 20, valorMinimo: 150, limiteUsos: 1 })
  check('cupom de R$ 20 com mínimo de R$ 150 e 1 uso', !r.error, r.error?.message)
  const vinte = r.rows[0].c
  r = await salvar({ codigo: 'VELHO', tipo: 'valor', valor: 10, fim: '2020-01-31' })
  check('cupom vencido cadastrado', !r.error, r.error?.message)
  r = await salvar({ codigo: 'FUTURO', tipo: 'valor', valor: 10, inicio: '2099-01-01' })
  r = await salvar({ codigo: 'PARADO', tipo: 'valor', valor: 10, ativo: false })

  // ---------- consulta na vitrine ----------
  r = await anon(`select public.validar_cupom('bemvindo10', 200) as c`)
  check('visitante consulta cupom (minúsculo funciona): 10% de 200 = 20', !r.error && Number(r.rows[0].c.desconto) === 20 && r.rows[0].c.codigo === 'BEMVINDO10' && r.rows[0].c.id === undefined, r.error?.message || JSON.stringify(r.rows?.[0]))
  r = await anon(`select public.validar_cupom('NAOEXISTE', 200) as c`)
  check('cupom inexistente', !!r.error && /inválido ou inexistente/.test(r.error.message), r.error?.message)
  r = await anon(`select public.validar_cupom('PARADO', 200) as c`)
  check('cupom inativo = inexistente', !!r.error && /inválido ou inexistente/.test(r.error.message), r.error?.message)
  r = await anon(`select public.validar_cupom('VELHO', 200) as c`)
  check('cupom vencido', !!r.error && /expirou/.test(r.error.message), r.error?.message)
  r = await anon(`select public.validar_cupom('FUTURO', 200) as c`)
  check('cupom que ainda não começou', !!r.error && /a partir de 01\/01\/2099/.test(r.error.message), r.error?.message)
  r = await anon(`select public.validar_cupom('VINTE', 100) as c`)
  check('compra mínima', !!r.error && /a partir de R\$ 150,00/.test(r.error.message), r.error?.message)
  r = await anon(`select * from public.cupons`)
  check('visitante NÃO lê a tabela de cupons', !!r.error || r.rows.length === 0)
  r = await user(`select * from public.cupons`)
  check('não-admin NÃO lê a tabela de cupons', !!r.error || r.rows.length === 0)

  // ---------- pedido do site com cupom ----------
  const pedido = (n, cupom, qtd = 2) => JSON.stringify({
    pedidoSite: `RSN-2026-${String(700 + n).padStart(6, '0')}`, pagamento: 'pix', cupom,
    cliente: { nome: 'Cliente Cupom', email: `cupom-${n}@example.test` },
    itens: [{ produtoId: `crm-${pid}`, quantidade: qtd, precoUnitario: 1 }],
  })
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(1, 'bemvindo10')])
  check('pedido do site com cupom', !r.error, r.error?.message)
  let v = await um(`select subtotal, desconto, total, cupom_codigo from public.vendas where pedido_site = 'RSN-2026-000701'`)
  check('banco usa o preço dele e calcula o cupom (200 - 20 = 180)', Number(v?.subtotal) === 200 && Number(v?.desconto) === 20 && Number(v?.total) === 180 && v?.cupom_codigo === 'BEMVINDO10', JSON.stringify(v))
  check('uso contado no cupom', (await um(`select usos from public.cupons where id = $1`, [bem.id])).usos === 1)

  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(2, 'VINTE', 1)])
  check('pedido abaixo do mínimo do cupom é recusado', !!r.error && /150,00/.test(r.error.message), r.error?.message)
  const antes = await estoque()
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(3, 'VINTE', 2)])
  check('cupom de valor fixo aplicado (200 - 20)', !r.error && Number((await um(`select total from public.vendas where pedido_site = 'RSN-2026-000703'`)).total) === 180, r.error?.message)
  check('estoque baixou', (await estoque()) === antes - 2)
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(4, 'VINTE', 2)])
  check('cupom com limite de 1 uso esgota', !!r.error && /esgotou/.test(r.error.message), r.error?.message)
  check('... e o pedido recusado não baixa estoque', (await estoque()) === antes - 2)
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(5, 'NAOEXISTE')])
  check('pedido com cupom inexistente é recusado', !!r.error && /inexistente/.test(r.error.message), r.error?.message)
  r = await anon(`select public.registrar_pedido_site($1::jsonb)`, [pedido(1, 'bemvindo10')])
  check('pedido repetido não conta outro uso', !r.error && (await um(`select usos from public.cupons where id = $1`, [bem.id])).usos === 1, r.error?.message)

  // ---------- cancelamento devolve o uso ----------
  const v3 = await um(`select id from public.vendas where pedido_site = 'RSN-2026-000703'`)
  r = await admin(`select public.cancelar_venda($1) as v`, [v3.id])
  check('venda cancelada devolve o uso do cupom', !r.error && (await um(`select usos from public.cupons where id = $1`, [vinte.id])).usos === 0 && r.rows[0].v.cupom === 'VINTE', r.error?.message)
  r = await anon(`select public.validar_cupom('VINTE', 200) as c`)
  check('... e o cupom volta a valer', !r.error, r.error?.message)

  // ---------- Gestão também pode usar cupom na venda manual ----------
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [JSON.stringify({
    canal: 'loja_fisica', pagamento: 'dinheiro', cupom: 'BEMVINDO10', itens: [{ produtoId: String(pid), quantidade: 1 }],
  })])
  check('venda manual com cupom (100 - 10%)', !r.error && Number(r.rows[0].v.total) === 90 && r.rows[0].v.cupom === 'BEMVINDO10', r.error?.message || JSON.stringify(r.rows?.[0]))

  // ---------- edição e exclusão ----------
  r = await salvar({ id: vinte.id, codigo: 'VINTE', tipo: 'valor', valor: 25, valorMinimo: 150, limiteUsos: 5, ativo: false })
  check('admin edita cupom (valor, limite, inativo)', !r.error && Number(r.rows[0].c.valor) === 25 && r.rows[0].c.ativo === false, r.error?.message)
  r = await admin(`select public.excluir_cupom($1)`, [bem.id])
  check('cupom já usado não pode ser excluído', !!r.error && /desative/.test(r.error.message), r.error?.message)
  const futuro = await um(`select id from public.cupons where codigo = 'FUTURO'`)
  r = await user(`select public.excluir_cupom($1)`, [futuro.id])
  check('não-admin NÃO exclui', !!r.error)
  r = await admin(`select public.excluir_cupom($1)`, [futuro.id])
  check('cupom nunca usado é excluído', !r.error && !(await um(`select 1 as x from public.cupons where id = $1`, [futuro.id])), r.error?.message)

  // ---------- troca: diferença reembolsada ao cliente ----------
  r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque, marca) values ('Jaqueta R', $1, 300, 2, 'TXC') returning id`, [cat])
  const jaqueta = r.rows[0].id
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [JSON.stringify({
    canal: 'loja_fisica', pagamento: 'pix', cliente: { nome: 'Cliente Reembolso' }, itens: [{ produtoId: String(jaqueta), quantidade: 1 }],
  })])
  const vj = r.rows[0].v
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb) as t`, [JSON.stringify({
    tipo: 'troca', vendaId: vj.id, itens: [{ item: 1, quantidade: 1 }], resolucao: 'reembolso', formaReembolso: 'banana',
    novos: [{ produtoId: String(pid), quantidade: 1 }],
  })])
  check('forma de reembolso inválida é recusada', !!r.error && /Forma do reembolso/.test(r.error.message), r.error?.message)
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb) as t`, [JSON.stringify({
    tipo: 'troca', vendaId: vj.id, itens: [{ item: 1, quantidade: 1 }], resolucao: 'reembolso', formaReembolso: 'pix',
    novos: [{ produtoId: String(pid), quantidade: 1 }],
  })])
  let t = r.rows?.[0]?.t
  check('troca jaqueta (300) -> camiseta (100) com reembolso de 200', !r.error && t?.troca?.resolucao === 'reembolso' && Number(t?.troca?.diferenca) === -200 && t?.troca?.forma_reembolso === 'pix', r.error?.message || JSON.stringify(t?.troca))
  check('reembolso não gera vale', t?.vale === null && t?.troca?.vale_id === null, JSON.stringify(t?.vale))
  check('faturamento: original 300 com 300 devolvido + venda nova 100', Number(t?.venda?.valorDevolvido) === 300 && Number(t?.vendaNova?.total) === 100 && Number(t?.vendaNova?.creditoTroca) === 100, JSON.stringify([t?.venda, t?.vendaNova]))

  // devolução com reembolso registra a forma; com vale, a forma é ignorada
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [JSON.stringify({ canal: 'loja_fisica', pagamento: 'dinheiro', itens: [{ produtoId: String(pid), quantidade: 2 }] })])
  const vd = r.rows[0].v
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb) as t`, [JSON.stringify({ tipo: 'devolucao', vendaId: vd.id, itens: [{ item: 1, quantidade: 1 }], resolucao: 'reembolso', formaReembolso: 'dinheiro' })])
  check('devolução com reembolso em dinheiro', !r.error && r.rows[0].t.troca.forma_reembolso === 'dinheiro', r.error?.message)
  r = await admin(`select public.registrar_troca_devolucao($1::jsonb) as t`, [JSON.stringify({ tipo: 'devolucao', vendaId: vd.id, itens: [{ item: 1, quantidade: 1 }], resolucao: 'vale_presente', formaReembolso: 'pix' })])
  check('devolução com vale não grava forma de reembolso', !r.error && r.rows[0].t.troca.forma_reembolso === null && !!r.rows[0].t.vale, r.error?.message)
}
