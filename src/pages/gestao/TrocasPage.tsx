import { ArrowLeftRight, Gift, Minus, Plus, Repeat, RotateCcw, Trash2, Undo2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Botao,
  Campo,
  Card,
  EmptyState,
  ErroBox,
  formatBRL,
  PageHeader,
  Spinner,
  StatusBadge,
  type TomBadge,
} from '@/components/gestao/ui'
import { SITE } from '@/config/site'
import { useToast } from '@/context/ToastContext'
import { arred, dataValida } from '@/gestao/analytics'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { formatarDataBR, hojeISO, ROTULO_PAGAMENTO } from '@/gestao/data/format'
import type {
  FormaReembolso,
  Pagamento,
  ProdutoGestao,
  ResolucaoTroca,
  ResultadoTroca,
  StatusVale,
  TipoTroca,
  TrocaDevolucao,
  TrocaInput,
  Vale,
  Venda,
} from '@/gestao/data/types'
import { cx, normalizeText } from '@/utils/format'

/* ───────────── Rótulos ───────────── */

const ROTULO_RESOLUCAO: Record<ResolucaoTroca, string> = {
  reembolso: 'Reembolso',
  vale_presente: 'Vale-presente',
  desconto: 'Crédito de desconto',
  pagamento_pendente: 'Pagamento em aberto',
  pago: 'Diferença paga',
  sem_diferenca: 'Sem diferença',
}
const TOM_RESOLUCAO: Record<ResolucaoTroca, TomBadge> = {
  reembolso: 'neutro',
  vale_presente: 'ouro',
  desconto: 'ouro',
  pagamento_pendente: 'alerta',
  pago: 'ok',
  sem_diferenca: 'ok',
}
const ROTULO_STATUS_VALE: Record<StatusVale, string> = { ativo: 'Ativo', usado: 'Usado', cancelado: 'Cancelado' }
const TOM_STATUS_VALE: Record<StatusVale, TomBadge> = { ativo: 'ok', usado: 'neutro', cancelado: 'perigo' }
/** Formas para pagar a diferença na hora (crediário pede data; 'pendente' = ordem em aberto). */
const FORMAS_DIFERENCA: Pagamento[] = ['pix', 'credito', 'debito', 'dinheiro', 'boleto', 'crediario']
const ROTULO_FORMA_REEMBOLSO: Record<FormaReembolso, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  credito: 'Estorno no cartão de crédito',
  debito: 'Estorno no cartão de débito',
  outro: 'Outra forma',
}

const precoVigente = (p: ProdutoGestao) => (p.precoPromo != null && p.precoPromo < p.preco ? p.precoPromo : p.preco)
/** Nº do item na venda (o banco numera 1, 2, …). */
const numItem = (i: Venda['itens'][number], idx: number) => i.item ?? idx + 1
const restante = (i: Venda['itens'][number]) => Math.max(0, i.quantidade - (i.qtdDevolvida ?? 0))
const diasDesde = (iso: string) => {
  const [a, b] = [new Date(`${iso}T00:00:00`), new Date(`${hojeISO()}T00:00:00`)]
  return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

interface NovoItem {
  uid: number
  produtoId: string
  cor: string
  tamanho: string
  quantidade: number
}

let proximoUid = 1

export default function TrocasPage() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const [params, setParams] = useSearchParams()
  const suportado = !!fonte.registrarTrocaDevolucao

  const { dados, erro, carregando, recarregar } = useDadosGestao(async (f) => {
    if (!f.registrarTrocaDevolucao) return null
    const [vendas, produtos, trocas, vales] = await Promise.all([
      f.listarVendas(),
      f.listarProdutos(),
      f.listarTrocas?.() ?? Promise.resolve([] as TrocaDevolucao[]),
      f.listarVales?.() ?? Promise.resolve([] as Vale[]),
    ])
    return { vendas, produtos, trocas, vales }
  })

  /* ───────────── Formulário ───────────── */
  const [tipo, setTipo] = useState<TipoTroca>(params.get('tipo') === 'troca' ? 'troca' : 'devolucao')
  const [vendaId, setVendaId] = useState(params.get('venda') ?? '')
  const [buscaVenda, setBuscaVenda] = useState('')
  const [qtds, setQtds] = useState<Record<number, number>>({})
  const [motivo, setMotivo] = useState('')
  const [resolucaoDev, setResolucaoDev] = useState<'reembolso' | 'vale_presente'>('reembolso')
  const [resolucaoCredito, setResolucaoCredito] = useState<'reembolso' | 'vale_presente' | 'desconto'>('vale_presente')
  const [formaReembolso, setFormaReembolso] = useState<FormaReembolso>('pix')
  const [pagDiferenca, setPagDiferenca] = useState<Pagamento | 'pendente'>('pendente')
  const [recebimento, setRecebimento] = useState('')
  const [novos, setNovos] = useState<NovoItem[]>([])
  const [buscaProduto, setBuscaProduto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erroForm, setErroForm] = useState<string | null>(null)
  const [resultado, setResultado] = useState<ResultadoTroca | null>(null)
  const [alterandoVale, setAlterandoVale] = useState<string | null>(null)

  const vendas = useMemo(() => dados?.vendas ?? [], [dados])
  const produtos = useMemo(() => dados?.produtos ?? [], [dados])
  const porProduto = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos])

  /** Vendas concluídas que ainda têm itens para devolver (mais recentes primeiro). */
  const elegiveis = useMemo(
    () => vendas.filter((v) => v.status === 'concluida' && v.itens.some((i) => restante(i) > 0)),
    [vendas],
  )
  const elegiveisFiltradas = useMemo(() => {
    const q = normalizeText(buscaVenda.trim())
    if (!q) return elegiveis.slice(0, 200)
    return elegiveis
      .filter((v) => normalizeText(`${v.id} ${v.clienteNome} ${v.itens.map((i) => i.produtoNome).join(' ')}`).includes(q))
      .slice(0, 200)
  }, [elegiveis, buscaVenda])
  const venda = vendaId ? (vendas.find((v) => v.id === vendaId) ?? null) : null

  function escolherVenda(id: string) {
    setVendaId(id)
    setQtds({})
    setErroForm(null)
    setResultado(null)
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual)
        if (id) p.set('venda', id)
        else p.delete('venda')
        return p
      },
      { replace: true },
    )
  }

  /* valor que volta ao cliente — mesma regra do banco: desconto rateado, frete não volta */
  const calculo = useMemo(() => {
    if (!venda) return { bruto: 0, valor: 0, qtdTotal: 0 }
    let bruto = 0
    let qtdTotal = 0
    for (const [idx, i] of venda.itens.entries()) {
      const q = Math.min(qtds[numItem(i, idx)] ?? 0, restante(i))
      bruto += arred(q * i.precoUnitario)
      qtdTotal += q
    }
    const fator = venda.subtotal > 0 ? (venda.subtotal - venda.desconto) / venda.subtotal : 0
    const disponivel = Math.max(0, venda.total - venda.frete - (venda.valorDevolvido ?? 0))
    const tudo = venda.itens.every((i, idx) => (qtds[numItem(i, idx)] ?? 0) >= restante(i))
    const valor = qtdTotal === 0 ? 0 : tudo ? disponivel : Math.min(arred(bruto * fator), disponivel)
    return { bruto, valor, qtdTotal }
  }, [venda, qtds])

  const totalNovo = useMemo(
    () =>
      arred(
        novos.reduce((s, n) => {
          const p = porProduto.get(n.produtoId)
          return s + (p ? precoVigente(p) * n.quantidade : 0)
        }, 0),
      ),
    [novos, porProduto],
  )
  const diferenca = arred(totalNovo - calculo.valor)

  const produtosBusca = useMemo(() => {
    const q = normalizeText(buscaProduto.trim())
    if (!q) return []
    return produtos
      .filter((p) => p.ativo && p.estoque > 0 && normalizeText(`${p.nome} ${p.marca} ${p.categoria}`).includes(q))
      .slice(0, 8)
  }, [produtos, buscaProduto])

  function adicionarNovo(p: ProdutoGestao) {
    const cores = (p.grade ?? []).filter((c) => c.tamanhos.some((t) => t.estoque > 0))
    const cor = cores.length === 1 ? cores[0] : undefined
    const tamanhos = cor?.tamanhos.filter((t) => t.estoque > 0) ?? []
    setNovos((l) => [
      ...l,
      {
        uid: proximoUid++,
        produtoId: p.id,
        cor: cor?.nome ?? (p.grade?.length ? '' : p.cores.length === 1 ? p.cores[0] : ''),
        tamanho: tamanhos.length === 1 ? tamanhos[0].tamanho : p.grade?.length ? '' : p.tamanhos.length === 1 ? p.tamanhos[0] : '',
        quantidade: 1,
      },
    ])
    setBuscaProduto('')
  }
  const alterarNovo = (uid: number, mudanca: Partial<NovoItem>) =>
    setNovos((l) => l.map((n) => (n.uid === uid ? { ...n, ...mudanca } : n)))

  function validar(): string | null {
    if (!venda) return 'Selecione a venda.'
    if (calculo.qtdTotal < 1) return 'Informe a quantidade de pelo menos um item devolvido.'
    if (motivo.length > 300) return 'Motivo: máximo de 300 caracteres.'
    if (tipo === 'troca') {
      if (!novos.length) return 'Troca: escolha o produto que o cliente vai levar.'
      for (const n of novos) {
        const p = porProduto.get(n.produtoId)
        if (!p) return 'Produto da troca não encontrado.'
        if (p.grade?.length) {
          const cor = p.grade.find((c) => c.nome === n.cor)
          if (!cor) return `${p.nome}: escolha a cor.`
          const t = cor.tamanhos.find((x) => x.tamanho === n.tamanho)
          if (!t) return `${p.nome}: escolha o tamanho.`
          if (n.quantidade > t.estoque) return `${p.nome}: só ${t.estoque} em estoque nesta cor/tamanho.`
        } else {
          if (p.tamanhos.length && !n.tamanho) return `${p.nome}: escolha o tamanho.`
          if (p.cores.length && !n.cor) return `${p.nome}: escolha a cor.`
          if (n.quantidade > p.estoque) return `${p.nome}: só ${p.estoque} em estoque.`
        }
        if (n.quantidade < 1) return `${p.nome}: quantidade inválida.`
      }
      if (diferenca > 0 && pagDiferenca === 'crediario') {
        if (!dataValida(recebimento)) return 'Crediário: informe a data programada de recebimento.'
        if (recebimento < hojeISO()) return 'Crediário: a data de recebimento não pode ser anterior a hoje.'
      }
    }
    return null
  }

  async function registrar(e: FormEvent) {
    e.preventDefault()
    if (salvando || !fonte.registrarTrocaDevolucao || !venda) return
    const problema = validar()
    if (problema) {
      setErroForm(problema)
      return
    }
    const input: TrocaInput = {
      tipo,
      vendaId: venda.id,
      motivo: motivo.trim(),
      itens: venda.itens
        .map((i, idx) => ({ item: numItem(i, idx), quantidade: Math.min(qtds[numItem(i, idx)] ?? 0, restante(i)) }))
        .filter((i) => i.quantidade > 0),
    }
    if (tipo === 'devolucao') {
      input.resolucao = resolucaoDev
      if (resolucaoDev === 'reembolso') input.formaReembolso = formaReembolso
    }
    else {
      input.novos = novos.map((n) => {
        const p = porProduto.get(n.produtoId)!
        return {
          produtoId: p.id,
          quantidade: n.quantidade,
          precoUnitario: precoVigente(p),
          produtoNome: p.nome,
          categoria: p.categoria,
          tamanho: n.tamanho || undefined,
          cor: n.cor || undefined,
        }
      })
      if (diferenca > 0) {
        input.pagamentoDiferenca = pagDiferenca
        if (pagDiferenca === 'crediario') input.recebimentoPrevisto = recebimento
      } else if (diferenca < 0) {
        input.resolucao = resolucaoCredito
        if (resolucaoCredito === 'reembolso') input.formaReembolso = formaReembolso
      }
    }
    setSalvando(true)
    setErroForm(null)
    try {
      const r = await fonte.registrarTrocaDevolucao(input)
      setResultado(r)
      setQtds({})
      setNovos([])
      setMotivo('')
      alterou()
      show({
        title: tipo === 'troca' ? 'Troca registrada' : 'Devolução registrada',
        message: `Venda ${venda.id}: ${formatBRL(r.troca.valorDevolvido)} saiu do faturamento e o estoque foi reposto.${
          r.vale ? ` Vale ${r.vale.codigo} de ${formatBRL(r.vale.valor)} gerado.` : ''
        }`,
        tone: 'success',
      })
    } catch (err) {
      setErroForm(mensagemErro(err))
    } finally {
      setSalvando(false)
    }
  }

  async function mudarVale(v: Vale, status: StatusVale) {
    if (!fonte.alterarVale) return
    setAlterandoVale(v.id)
    try {
      await fonte.alterarVale(v.id, status)
      alterou()
      show({ title: 'Vale atualizado', message: `${v.codigo}: ${ROTULO_STATUS_VALE[status].toLowerCase()}.`, tone: 'success' })
    } catch (err) {
      show({ title: 'Não foi possível alterar o vale', message: mensagemErro(err), tone: 'error' })
    } finally {
      setAlterandoVale(null)
    }
  }

  /* ───────────── Render ───────────── */

  const cabecalho = (
    <PageHeader
      titulo="Trocas e devoluções"
      subtitulo={`Devolução tira o valor do faturamento e devolve o item ao estoque. Troca exige escolher o produto novo. Política da loja: até ${SITE.exchangeDays} dias.`}
    />
  )

  if (!suportado) {
    return (
      <>
        {cabecalho}
        <EmptyState
          icone={<ArrowLeftRight size={22} />}
          titulo="Disponível no modo banco na nuvem"
          texto="Trocas, devoluções e vales-presente são gravados no banco na nuvem. Troque a fonte de dados em Configurações."
          acoes={
            <Botao variante="primario" to="/gestao/configuracoes">
              Ir para Configurações
            </Botao>
          }
        />
      </>
    )
  }

  if (carregando && !dados) return (<>{cabecalho}<Spinner rotulo="Carregando vendas e trocas…" /></>)
  if (erro && !dados) return (<>{cabecalho}<ErroBox mensagem={erro} onTentar={recarregar} /></>)

  const trocas = dados?.trocas ?? []
  const vales = dados?.vales ?? []
  const emAberto = vendas.filter((v) => v.status === 'concluida' && v.recebido === false)
  const dias = venda ? diasDesde(venda.data) : 0

  return (
    <>
      {cabecalho}

      <form className="gst-trocas" onSubmit={registrar} noValidate>
        <Card titulo="Nova troca ou devolução">
          <div className="gst-trocas-tipo" role="radiogroup" aria-label="Tipo">
            {(
              [
                ['devolucao', 'Devolução', 'O cliente devolve e recebe o dinheiro ou um vale.', Undo2],
                ['troca', 'Troca', 'O cliente devolve e leva outro produto.', Repeat],
              ] as const
            ).map(([valor, rotulo, texto, Icone]) => (
              <label key={valor} className={cx('gst-trocas-opcao', tipo === valor && 'is-ativo')}>
                <input type="radio" name="tipo" value={valor} checked={tipo === valor} onChange={() => setTipo(valor)} />
                <Icone size={18} aria-hidden />
                <span>
                  <strong>{rotulo}</strong>
                  <small>{texto}</small>
                </span>
              </label>
            ))}
          </div>

          <div className="gst-venda-grid2 gst-trocas-venda">
            <Campo rotulo="Buscar venda" placeholder="Nº da venda, cliente ou produto" value={buscaVenda} onChange={(e) => setBuscaVenda(e.target.value)} />
            <Campo rotulo="Venda" obrigatorio>
              <select className="gst-select" value={vendaId} onChange={(e) => escolherVenda(e.target.value)}>
                <option value="">Selecione…</option>
                {venda && !elegiveisFiltradas.some((v) => v.id === venda.id) && (
                  <option value={venda.id}>
                    {venda.id} · {formatarDataBR(venda.data)} · {venda.clienteNome || 'Sem cliente'} · {formatBRL(venda.total)}
                  </option>
                )}
                {elegiveisFiltradas.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} · {formatarDataBR(v.data)} · {v.clienteNome || 'Sem cliente'} · {formatBRL(v.total)}
                  </option>
                ))}
              </select>
            </Campo>
          </div>

          {venda && venda.status !== 'concluida' && (
            <p className="gst-venda-erro" role="alert">Esta venda está cancelada: não há o que trocar ou devolver.</p>
          )}
          {venda && venda.status === 'concluida' && (
            <>
              {dias > SITE.exchangeDays && (
                <p className="gst-venda-aviso" role="note">
                  Venda feita há {dias} dias, fora do prazo de {SITE.exchangeDays} dias da política de trocas. Registre só se for uma exceção autorizada.
                </p>
              )}
              <div className="gst-table-wrap">
                <table className="gst-table gst-venda-itens gst-trocas-itens">
                  <caption className="sr-only">Itens da venda {venda.id}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Produto</th>
                      <th scope="col">Variação</th>
                      <th scope="col" className="gst-num">Unitário</th>
                      <th scope="col" className="gst-num">Restam</th>
                      <th scope="col" className="gst-num">Devolver</th>
                    </tr>
                  </thead>
                  <tbody>
                    {venda.itens.map((i, idx) => {
                      const n = numItem(i, idx)
                      const max = restante(i)
                      const q = Math.min(qtds[n] ?? 0, max)
                      return (
                        <tr key={n} className={max === 0 ? 'is-muted' : undefined}>
                          <td>
                            <span className="gst-venda-item-nome">{i.produtoNome}</span>
                            {(i.qtdDevolvida ?? 0) > 0 && <span className="gst-venda-sub">{i.qtdDevolvida} já devolvido</span>}
                          </td>
                          <td>{[i.tamanho, i.cor].filter(Boolean).join(' · ') || '-'}</td>
                          <td className="gst-num">{formatBRL(i.precoUnitario)}</td>
                          <td className="gst-num">{max}</td>
                          <td className="gst-num">
                            <span className="gst-trocas-qtd">
                              <button type="button" aria-label={`Diminuir ${i.produtoNome}`} disabled={q <= 0} onClick={() => setQtds((m) => ({ ...m, [n]: q - 1 }))}>
                                <Minus size={13} />
                              </button>
                              <output aria-live="polite">{q}</output>
                              <button type="button" aria-label={`Aumentar ${i.produtoNome}`} disabled={q >= max} onClick={() => setQtds((m) => ({ ...m, [n]: q + 1 }))}>
                                <Plus size={13} />
                              </button>
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="gst-trocas-valor">
                Valor devolvido ao cliente: <strong>{formatBRL(calculo.valor)}</strong>
                {venda.desconto > 0 && <span className="gst-venda-sub"> · com o desconto da venda rateado</span>}
                {venda.frete > 0 && <span className="gst-venda-sub"> · o frete não é devolvido</span>}
              </p>
            </>
          )}
        </Card>

        {venda && venda.status === 'concluida' && tipo === 'devolucao' && (
          <Card titulo="Como o cliente recebe">
            <div className="gst-trocas-tipo">
              {(
                [
                  ['reembolso', 'Reembolso', 'Devolve o dinheiro ao cliente.'],
                  ['vale_presente', 'Vale-presente', 'Gera um código de vale com o valor para a próxima compra.'],
                ] as const
              ).map(([valor, rotulo, texto]) => (
                <label key={valor} className={cx('gst-trocas-opcao', resolucaoDev === valor && 'is-ativo')}>
                  <input type="radio" name="resolucaoDev" checked={resolucaoDev === valor} onChange={() => setResolucaoDev(valor)} />
                  {valor === 'reembolso' ? <RotateCcw size={18} aria-hidden /> : <Gift size={18} aria-hidden />}
                  <span>
                    <strong>{rotulo}</strong>
                    <small>{texto}</small>
                  </span>
                </label>
              ))}
            </div>
            {resolucaoDev === 'reembolso' && (
              <SeletorFormaReembolso valor={formaReembolso} onChange={setFormaReembolso} valorReembolso={calculo.valor} />
            )}
          </Card>
        )}

        {venda && venda.status === 'concluida' && tipo === 'troca' && (
          <Card titulo="Produto que o cliente vai levar" subtitulo="Obrigatório na troca: o estoque do produto novo é baixado.">
            <Campo rotulo="Buscar produto" placeholder="Nome, marca ou categoria" value={buscaProduto} onChange={(e) => setBuscaProduto(e.target.value)} />
            {produtosBusca.length > 0 && (
              <ul className="gst-trocas-busca" aria-label="Produtos encontrados">
                {produtosBusca.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => adicionarNovo(p)}>
                      <strong>{p.nome}</strong>
                      <span className="gst-venda-sub">
                        {formatBRL(precoVigente(p))} · {p.estoque} em estoque
                      </span>
                      <Plus size={15} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {buscaProduto.trim() && !produtosBusca.length && <p className="gst-venda-dica">Nenhum produto ativo com estoque encontrado.</p>}

            {novos.length > 0 && (
              <ul className="gst-venda-linhas" aria-label="Produtos da troca">
                {novos.map((n) => {
                  const p = porProduto.get(n.produtoId)
                  if (!p) return null
                  const comGrade = (p.grade?.length ?? 0) > 0
                  const corGrade = comGrade ? p.grade!.find((c) => c.nome === n.cor) : undefined
                  return (
                    <li key={n.uid} className="gst-venda-linha">
                      <div className="gst-venda-linha__produto">
                        <strong>{p.nome}</strong>
                        <span className="gst-venda-sub">{formatBRL(precoVigente(p))} cada</span>
                      </div>
                      {(comGrade || p.cores.length > 0) && (
                        <label className="gst-venda-linha__campo">
                          <span className="gst-venda-linha__lbl">Cor</span>
                          <select
                            className="gst-select"
                            value={n.cor}
                            onChange={(e) => {
                              const nova = p.grade?.find((c) => c.nome === e.target.value)
                              const comEstoque = nova?.tamanhos.filter((t) => t.estoque > 0) ?? []
                              alterarNovo(n.uid, {
                                cor: e.target.value,
                                ...(comGrade ? { tamanho: comEstoque.length === 1 ? comEstoque[0].tamanho : '' } : {}),
                              })
                            }}
                          >
                            <option value="">Cor…</option>
                            {comGrade
                              ? p.grade!.filter((c) => c.tamanhos.some((t) => t.estoque > 0)).map((c) => (
                                  <option key={c.id} value={c.nome}>{c.nome}</option>
                                ))
                              : p.cores.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </label>
                      )}
                      {(comGrade ? (corGrade?.tamanhos.some((t) => t.tamanho) ?? true) : p.tamanhos.length > 0) && (
                        <label className="gst-venda-linha__campo">
                          <span className="gst-venda-linha__lbl">Tamanho</span>
                          <select className="gst-select" value={n.tamanho} onChange={(e) => alterarNovo(n.uid, { tamanho: e.target.value })}>
                            <option value="">Tam…</option>
                            {comGrade
                              ? (corGrade?.tamanhos ?? []).map((t) => (
                                  <option key={t.tamanho} value={t.tamanho} disabled={t.estoque <= 0}>
                                    {t.tamanho || 'Único'} ({t.estoque})
                                  </option>
                                ))
                              : p.tamanhos.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="gst-venda-linha__campo">
                        <span className="gst-venda-linha__lbl">Qtd.</span>
                        <input
                          className="gst-input"
                          type="number"
                          min={1}
                          value={n.quantidade}
                          onChange={(e) => alterarNovo(n.uid, { quantidade: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                        />
                      </label>
                      <strong className="gst-venda-linha__total">{formatBRL(precoVigente(p) * n.quantidade)}</strong>
                      <Botao
                        tamanho="sm"
                        variante="fantasma"
                        className="gst-venda-linha__remover"
                        icone={<Trash2 size={15} aria-hidden />}
                        aria-label={`Remover ${p.nome}`}
                        onClick={() => setNovos((l) => l.filter((x) => x.uid !== n.uid))}
                      />
                    </li>
                  )
                })}
              </ul>
            )}

            <dl className="gst-venda-totais gst-trocas-resumo">
              <div>
                <dt>Produto(s) novo(s)</dt>
                <dd>{formatBRL(totalNovo)}</dd>
              </div>
              <div>
                <dt>Crédito da devolução</dt>
                <dd>− {formatBRL(calculo.valor)}</dd>
              </div>
              <div className="gst-venda-totais__total">
                <dt>
                  {diferenca > 0
                    ? 'Cliente paga'
                    : diferenca < 0
                      ? resolucaoCredito === 'reembolso'
                        ? 'Devolver ao cliente'
                        : 'Crédito do cliente'
                      : 'Diferença'}
                </dt>
                <dd>{formatBRL(Math.abs(diferenca))}</dd>
              </div>
            </dl>

            {novos.length > 0 && diferenca > 0 && (
              <div className="gst-venda-grid2">
                <Campo rotulo="Pagamento da diferença">
                  <select className="gst-select" value={pagDiferenca} onChange={(e) => setPagDiferenca(e.target.value as Pagamento | 'pendente')}>
                    <option value="pendente">Ordem de pagamento em aberto</option>
                    {FORMAS_DIFERENCA.map((p) => (
                      <option key={p} value={p}>Pago agora · {ROTULO_PAGAMENTO[p]}</option>
                    ))}
                  </select>
                </Campo>
                {pagDiferenca === 'crediario' && (
                  <Campo rotulo="Recebimento programado" type="date" min={hojeISO()} obrigatorio value={recebimento} onChange={(e) => setRecebimento(e.target.value)} />
                )}
              </div>
            )}
            {novos.length > 0 && diferenca < 0 && (
              <div className="gst-trocas-tipo">
                {(
                  [
                    ['reembolso', 'Devolver a diferença', 'O valor que sobrou volta ao cliente (Pix, dinheiro ou estorno).'],
                    ['vale_presente', 'Vale-presente', 'Código de vale com o valor que sobrou.'],
                    ['desconto', 'Crédito de desconto', 'Desconto guardado para a próxima compra do cliente.'],
                  ] as const
                ).map(([valor, rotulo, texto]) => (
                  <label key={valor} className={cx('gst-trocas-opcao', resolucaoCredito === valor && 'is-ativo')}>
                    <input type="radio" name="resolucaoCredito" checked={resolucaoCredito === valor} onChange={() => setResolucaoCredito(valor)} />
                    {valor === 'reembolso' ? <RotateCcw size={18} aria-hidden /> : <Gift size={18} aria-hidden />}
                    <span>
                      <strong>{rotulo}</strong>
                      <small>{texto}</small>
                    </span>
                  </label>
                ))}
              </div>
            )}
            {novos.length > 0 && diferenca < 0 && resolucaoCredito === 'reembolso' && (
              <SeletorFormaReembolso valor={formaReembolso} onChange={setFormaReembolso} valorReembolso={-diferenca} />
            )}
          </Card>
        )}

        {venda && venda.status === 'concluida' && (
          <Card>
            <Campo rotulo="Motivo" dica={`${motivo.length}/300`}>
              <textarea className="gst-textarea" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: tamanho não serviu" />
            </Campo>
            {erroForm && <p className="gst-venda-erro" role="alert">{erroForm}</p>}
            <div className="gst-trocas-acoes">
              <Botao type="submit" variante="primario" carregando={salvando} icone={tipo === 'troca' ? <Repeat size={15} aria-hidden /> : <Undo2 size={15} aria-hidden />}>
                {tipo === 'troca' ? 'Registrar troca' : 'Registrar devolução'}
              </Botao>
            </div>
          </Card>
        )}
      </form>

      {resultado && (
        <Card titulo="Registrado" className="gst-trocas-ok">
          <p>
            {resultado.troca.tipo === 'troca' ? 'Troca' : 'Devolução'} da venda{' '}
            <Link to={`/gestao/vendas?venda=${encodeURIComponent(resultado.venda.id)}`}>{resultado.venda.id}</Link>:{' '}
            {formatBRL(resultado.troca.valorDevolvido)} saiu do faturamento e o estoque foi reposto.
          </p>
          {resultado.vendaNova && (
            <p>
              Venda nova da troca: <Link to={`/gestao/vendas?venda=${encodeURIComponent(resultado.vendaNova.id)}`}>{resultado.vendaNova.id}</Link> ·{' '}
              {formatBRL(resultado.vendaNova.total)} · {ROTULO_RESOLUCAO[resultado.troca.resolucao]}
              {resultado.troca.resolucao === 'pagamento_pendente' && ` (${formatBRL(resultado.troca.diferenca)} a receber)`}
            </p>
          )}
          {resultado.troca.resolucao === 'reembolso' && (
            <p>
              <RotateCcw size={15} aria-hidden /> Devolver ao cliente:{' '}
              <strong>{formatBRL(Math.abs(resultado.troca.tipo === 'troca' ? resultado.troca.diferenca : resultado.troca.valorDevolvido))}</strong>
              {resultado.troca.formaReembolso && ` via ${ROTULO_FORMA_REEMBOLSO[resultado.troca.formaReembolso].toLowerCase()}`}.
            </p>
          )}
          {resultado.vale && (
            <p>
              <Gift size={15} aria-hidden /> {resultado.vale.tipo === 'desconto' ? 'Crédito de desconto' : 'Vale-presente'}{' '}
              <code className="gst-trocas-codigo">{resultado.vale.codigo}</code> de <strong>{formatBRL(resultado.vale.valor)}</strong>.
            </p>
          )}
        </Card>
      )}

      {emAberto.length > 0 && (
        <Card titulo="Pagamentos em aberto" subtitulo="Crediário e diferenças de troca a receber. Marque como recebido no detalhe da venda.">
          <ul className="gst-trocas-lista">
            {emAberto.map((v) => (
              <li key={v.id}>
                <Link to={`/gestao/vendas?venda=${encodeURIComponent(v.id)}`}>Venda {v.id}</Link>
                <span>{v.clienteNome || 'Sem cliente'}</span>
                <span>{v.recebimentoPrevisto ? `Crediário · ${formatarDataBR(v.recebimentoPrevisto)}` : 'Diferença de troca'}</span>
                <strong>{formatBRL(Math.max(0, v.total - (v.creditoTroca ?? 0)))}</strong>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card titulo="Histórico" subtitulo={`${trocas.length} registro${trocas.length === 1 ? '' : 's'}`} semEspaco={trocas.length > 0}>
        {trocas.length === 0 ? (
          <p className="gst-venda-dica">Nenhuma troca ou devolução registrada ainda.</p>
        ) : (
          <div className="gst-table-wrap">
            <table className="gst-table gst-table--stack">
              <caption className="sr-only">Trocas e devoluções registradas</caption>
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Venda</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Itens devolvidos</th>
                  <th scope="col" className="gst-num">Devolvido</th>
                  <th scope="col" className="gst-num">Novo</th>
                  <th scope="col">Resolução</th>
                </tr>
              </thead>
              <tbody>
                {trocas.map((t) => {
                  const vale = t.valeId ? vales.find((v) => v.id === t.valeId) : undefined
                  return (
                    <tr key={t.id}>
                      <td data-label="Data">{formatarDataBR(t.data)}</td>
                      <td data-label="Tipo">{t.tipo === 'troca' ? 'Troca' : 'Devolução'}</td>
                      <td data-label="Venda">
                        <Link to={`/gestao/vendas?venda=${encodeURIComponent(t.vendaId)}`}>{t.vendaId}</Link>
                        {t.vendaNovaId && (
                          <span className="gst-venda-sub">
                            {' '}→ <Link to={`/gestao/vendas?venda=${encodeURIComponent(t.vendaNovaId)}`}>{t.vendaNovaId}</Link>
                          </span>
                        )}
                      </td>
                      <td data-label="Cliente">{t.clienteNome || <span className="gst-muted">-</span>}</td>
                      <td data-label="Itens">
                        {t.itens.map((i) => `${i.quantidade}× ${i.produtoNome}${i.tamanho || i.cor ? ` (${[i.tamanho, i.cor].filter(Boolean).join('/')})` : ''}`).join(', ')}
                        {t.motivo && <span className="gst-venda-sub"> · {t.motivo}</span>}
                      </td>
                      <td data-label="Devolvido" className="gst-num">{formatBRL(t.valorDevolvido)}</td>
                      <td data-label="Novo" className="gst-num">{t.tipo === 'troca' ? formatBRL(t.valorNovo) : '-'}</td>
                      <td data-label="Resolução">
                        <StatusBadge tom={TOM_RESOLUCAO[t.resolucao]}>{ROTULO_RESOLUCAO[t.resolucao]}</StatusBadge>
                        {t.resolucao === 'reembolso' && (
                          <span className="gst-venda-sub">
                            {' '}
                            {formatBRL(Math.abs(t.tipo === 'troca' ? t.diferenca : t.valorDevolvido))}
                            {t.formaReembolso && ` · ${ROTULO_FORMA_REEMBOLSO[t.formaReembolso]}`}
                          </span>
                        )}
                        {vale && <code className="gst-trocas-codigo">{vale.codigo}</code>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card titulo="Vales-presente e créditos" subtitulo="Gerados por devoluções e trocas com crédito sobrando." semEspaco={vales.length > 0}>
        {vales.length === 0 ? (
          <p className="gst-venda-dica">Nenhum vale gerado ainda.</p>
        ) : (
          <div className="gst-table-wrap">
            <table className="gst-table gst-table--stack">
              <caption className="sr-only">Vales-presente</caption>
              <thead>
                <tr>
                  <th scope="col">Código</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Cliente</th>
                  <th scope="col" className="gst-num">Valor</th>
                  <th scope="col">Situação</th>
                  <th scope="col" className="gst-actions-col"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {vales.map((v) => (
                  <tr key={v.id} className={v.status !== 'ativo' ? 'is-muted' : undefined}>
                    <td data-label="Código"><code className="gst-trocas-codigo">{v.codigo}</code></td>
                    <td data-label="Tipo">{v.tipo === 'desconto' ? 'Desconto' : 'Vale-presente'}</td>
                    <td data-label="Cliente">{v.clienteNome || <span className="gst-muted">-</span>}</td>
                    <td data-label="Valor" className="gst-num"><strong>{formatBRL(v.valor)}</strong></td>
                    <td data-label="Situação">
                      <StatusBadge tom={TOM_STATUS_VALE[v.status]}>{ROTULO_STATUS_VALE[v.status]}</StatusBadge>
                    </td>
                    <td className="gst-actions-col">
                      <div className="gst-row-actions">
                        {v.status === 'ativo' ? (
                          <>
                            <Botao tamanho="sm" carregando={alterandoVale === v.id} onClick={() => mudarVale(v, 'usado')}>Marcar usado</Botao>
                            <Botao tamanho="sm" variante="fantasma" disabled={alterandoVale === v.id} onClick={() => mudarVale(v, 'cancelado')}>Cancelar</Botao>
                          </>
                        ) : (
                          <Botao tamanho="sm" variante="fantasma" carregando={alterandoVale === v.id} onClick={() => mudarVale(v, 'ativo')}>Reativar</Botao>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

/** Forma do reembolso (devolução ou diferença de troca devolvida ao cliente). */
function SeletorFormaReembolso({
  valor,
  onChange,
  valorReembolso,
}: {
  valor: FormaReembolso
  onChange: (v: FormaReembolso) => void
  valorReembolso: number
}) {
  return (
    <div className="gst-venda-grid2">
      <Campo rotulo={`Como devolver ${formatBRL(valorReembolso)} ao cliente`}>
        <select className="gst-select" value={valor} onChange={(e) => onChange(e.target.value as FormaReembolso)}>
          {(Object.keys(ROTULO_FORMA_REEMBOLSO) as FormaReembolso[]).map((f) => (
            <option key={f} value={f}>
              {ROTULO_FORMA_REEMBOLSO[f]}
            </option>
          ))}
        </select>
      </Campo>
    </div>
  )
}
