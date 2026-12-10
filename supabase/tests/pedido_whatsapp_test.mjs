// Suíte do pedido pelo WhatsApp (20261210000000_pedido_whatsapp.sql): forma de pagamento e
// recebimento escolhidos no checkout da vitrine. Banco em memória (veja run.mjs). Nada fala com o banco real.
export default async function ({ db, anon, admin, check }) {
  const q = async (sql, p) => (await db.query(sql, p)).rows
  const um = async (sql, p) => (await q(sql, p))[0]

  if (!(await q('select 1 from public.categorias')).length) {
    await db.exec(`insert into public.categorias (slug, nome, ordem) values ('roupas','Roupas',1),('perfumes','Perfumes',5);`)
  }
  const cat = (await um(`select id from public.categorias order by id limit 1`)).id

  let r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque) values ('Camiseta WhatsApp', $1, 100, 50) returning id`, [cat])
  check('cria produto barato (R$ 100)', !r.error, r.error?.message)
  const barato = r.rows[0].id
  r = await admin(`insert into public.produtos (nome, categoria_id, preco, estoque) values ('Relógio WhatsApp', $1, 700, 50) returning id`, [cat])
  check('cria produto caro (R$ 700)', !r.error, r.error?.message)
  const caro = r.rows[0].id

  let n = 100
  const pedir = async (extra, produto = barato, quantidade = 1) => {
    n++
    const pedidoSite = `RSN-2026-${String(n).padStart(6, '0')}`
    const res = await anon(`select public.registrar_pedido_site($1::jsonb) as r`, [
      JSON.stringify({
        pedidoSite,
        cliente: { nome: 'Cliente WhatsApp', email: `wa${n}@example.test`, telefone: '(42) 99999-0000' },
        itens: [{ produtoId: `crm-${produto}`, quantidade, precoUnitario: 1 }],
        ...extra,
      }),
    ])
    const venda = res.error
      ? null
      : await um(`select pagamento, frete, subtotal, total, observacao, canal from public.vendas where pedido_site = $1`, [pedidoSite])
    return { res, venda, pedidoSite }
  }

  // ---------- forma de pagamento ----------
  for (const forma of ['pix', 'credito', 'debito', 'dinheiro']) {
    const { res, venda } = await pedir({ pagamento: forma, entrega: 'retirada' })
    check(`pagamento '${forma}' é aceito`, !res.error && venda?.pagamento === forma, res.error?.message || JSON.stringify(venda))
  }
  let x = await pedir({ pagamento: ' PIX ', entrega: 'retirada' })
  check('pagamento sem diferenciar maiúsculas/espaços', x.venda?.pagamento === 'pix', JSON.stringify(x.venda))
  for (const forma of ['boleto', 'bitcoin', '', 123]) {
    const { res, venda } = await pedir({ pagamento: forma })
    check(`pagamento inválido (${JSON.stringify(forma)}) vira 'outro'`, !res.error && venda?.pagamento === 'outro', res.error?.message || JSON.stringify(venda))
  }
  x = await pedir({})
  check("sem pagamento (navegador antigo) continua 'outro'", !x.res.error && x.venda?.pagamento === 'outro', x.res.error?.message || JSON.stringify(x.venda))
  check("canal continua 'site'", x.venda?.canal === 'site', JSON.stringify(x.venda))

  // ---------- recebimento e frete ----------
  x = await pedir({ pagamento: 'pix', entrega: 'retirada' })
  check('retirada na loja: frete 0 (abaixo de R$ 599)', !x.res.error && Number(x.venda?.frete) === 0 && Number(x.venda?.total) === 100, x.res.error?.message || JSON.stringify(x.venda))
  check(
    'retirada: observação informa o recebimento',
    x.venda?.observacao === `Pedido ${x.pedidoSite} feito na loja virtual. Recebimento: Retirada na loja.`,
    x.venda?.observacao,
  )

  x = await pedir({ pagamento: 'pix', entrega: 'entrega' })
  check('entrega abaixo de R$ 599: frete 29,90', !x.res.error && Number(x.venda?.frete) === 29.9 && Number(x.venda?.total) === 129.9, x.res.error?.message || JSON.stringify(x.venda))
  check(
    'entrega: observação informa o recebimento',
    x.venda?.observacao === `Pedido ${x.pedidoSite} feito na loja virtual. Recebimento: Entrega em Imbituva.`,
    x.venda?.observacao,
  )

  x = await pedir({ pagamento: 'credito', entrega: 'entrega' }, caro)
  check('entrega a partir de R$ 599: frete grátis', !x.res.error && Number(x.venda?.frete) === 0 && Number(x.venda?.total) === 700, x.res.error?.message || JSON.stringify(x.venda))

  x = await pedir({ pagamento: 'pix', entrega: 'drone' })
  check("recebimento inválido vira 'entrega' (frete pela regra)", !x.res.error && Number(x.venda?.frete) === 29.9 && /Entrega em Imbituva/.test(x.venda?.observacao || ''), x.res.error?.message || JSON.stringify(x.venda))
  x = await pedir({ pagamento: 'pix' })
  check("sem recebimento: padrão 'entrega'", !x.res.error && Number(x.venda?.frete) === 29.9, x.res.error?.message || JSON.stringify(x.venda))

  x = await pedir({ pagamento: 'pix', entrega: 'retirada', frete: 999, observacao: 'hack', desconto: 50, canal: 'loja_fisica' })
  check(
    'vitrine ainda ignora frete/desconto/canal/observação do navegador',
    !x.res.error && Number(x.venda?.frete) === 0 && Number(x.venda?.total) === 100 && x.venda?.canal === 'site' && !/hack/.test(x.venda?.observacao || ''),
    x.res.error?.message || JSON.stringify(x.venda),
  )
  x = await pedir({ pagamento: 'pix', entrega: 'retirada' }, barato, 2)
  check('preço continua vindo do banco (2 x R$ 100)', Number(x.venda?.subtotal) === 200, JSON.stringify(x.venda))

  // ---------- Gestão (p_publico = false) não muda ----------
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [
    JSON.stringify({ canal: 'loja_fisica', pagamento: 'boleto', frete: 15, entrega: 'retirada', observacao: 'Balcão', itens: [{ produtoId: String(barato), quantidade: 1 }] }),
  ])
  check('Gestão: boleto continua aceito', !r.error && r.rows[0].v.pagamento === 'boleto', r.error?.message || JSON.stringify(r.rows?.[0]?.v))
  check('Gestão: frete informado é mantido (entrega ignorada)', Number(r.rows?.[0]?.v?.frete) === 15, JSON.stringify(r.rows?.[0]?.v))
  check('Gestão: observação livre mantida', r.rows?.[0]?.v?.observacao === 'Balcão', JSON.stringify(r.rows?.[0]?.v))
  r = await admin(`select public.registrar_venda($1::jsonb) as v`, [
    JSON.stringify({ canal: 'loja_fisica', pagamento: 'bitcoin', itens: [{ produtoId: String(barato), quantidade: 1 }] }),
  ])
  check('Gestão: pagamento inválido continua recusado', !!r.error && /Forma de pagamento inválida/.test(r.error.message), r.error?.message || 'sem erro')

  // ---------- privilégios ----------
  r = await anon(`select interno.registrar_venda('{}'::jsonb, true)`)
  check('anon NÃO chama o núcleo interno direto', !!r.error)
}
