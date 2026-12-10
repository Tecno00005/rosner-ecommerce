import { Check, Minus, PackageSearch, Plus, Search, Trash2, UserPlus, UserRound, UserX } from 'lucide-react'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Botao, Campo, Card, ErroBox, formatBRL, PageHeader, Spinner, StatusBadge } from '@/components/gestao/ui'
import { useToast } from '@/context/ToastContext'
import { arred, dataValida } from '@/gestao/analytics'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { CANAIS, formatarDataBR, hojeISO, PAGAMENTOS, ROTULO_CANAL, ROTULO_PAGAMENTO } from '@/gestao/data/format'
import type { Canal, Cliente, ClienteInput, Pagamento, ProdutoGestao, VendaInput } from '@/gestao/data/types'
import { cx, normalizeText } from '@/utils/format'

type ModoCliente = 'nenhum' | 'existente' | 'novo'

interface Linha {
  uid: number
  produtoId: string
  nome: string
  categoria: string
  /** Texto do campo (aceita só dígitos) */
  quantidade: string
  /** Texto do campo, com vírgula ou ponto */
  preco: string
  tamanho: string
  cor: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const CLIENTE_VAZIO: ClienteInput = { nome: '', email: '', telefone: '', cidade: '', uf: '', observacao: '' }
const MAX_RESULTADOS = 8

/** "1.234,56" | "1234.56" | "12,5" → número (NaN se inválido). Vazio → 0. */
function lerValor(texto: string): number {
  const t = texto.trim().replace(/\s|R\$/g, '')
  if (!t) return 0
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  return /^\d+(\.\d{1,2})?$/.test(normal) ? Number(normal) : NaN
}

const paraCampo = (n: number) => n.toFixed(2).replace('.', ',')
const precoVigente = (p: ProdutoGestao) => (p.precoPromo != null && p.precoPromo < p.preco ? p.precoPromo : p.preco)

export default function NovaVendaPage() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const navigate = useNavigate()
  // ?cliente=ID (vindo do painel do cliente) já abre com o cliente selecionado
  const [params] = useSearchParams()
  const clienteInicial = params.get('cliente')
  const { dados, erro, carregando, recarregar } = useDadosGestao(async (f) => {
    const [produtos, clientes] = await Promise.all([f.listarProdutos(), f.listarClientes()])
    return { produtos, clientes }
  })

  const hoje = hojeISO()
  const [data, setData] = useState(hoje)
  const [canal, setCanal] = useState<Canal>('loja_fisica')
  const [pagamento, setPagamento] = useState<Pagamento>('pix')
  /** Crediário: data programada de recebimento (o crediário não cai no dia) */
  const [recebimento, setRecebimento] = useState('')
  // crediário é exclusivo da venda manual; o CRM em TXT não conhece essa forma de pagamento
  const pagamentos = PAGAMENTOS.filter((p) => p !== 'crediario' || fonte.modo !== 'crm')
  const [modoCliente, setModoCliente] = useState<ModoCliente>(clienteInicial ? 'existente' : 'nenhum')
  const [clienteId, setClienteId] = useState<string | null>(clienteInicial)
  const [buscaCliente, setBuscaCliente] = useState('')
  const [novoCliente, setNovoCliente] = useState<ClienteInput>(CLIENTE_VAZIO)
  const [buscaProduto, setBuscaProduto] = useState('')
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [desconto, setDesconto] = useState('')
  const [frete, setFrete] = useState('')
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erroServidor, setErroServidor] = useState<string | null>(null)
  const [tentouSalvar, setTentouSalvar] = useState(false)
  const [registrada, setRegistrada] = useState(false)
  const proximoUid = useRef(1)
  const alertaRef = useRef<HTMLDivElement>(null)

  const produtos = useMemo(() => dados?.produtos ?? [], [dados])
  const clientes = useMemo(() => dados?.clientes ?? [], [dados])
  const porId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos])

  /** Nos modos CRM e nuvem, produtos demonstrativos entram como "item avulso" (sem estoque controlado). */
  const controlaEstoque = (p: ProdutoGestao) =>
    !((fonte.modo === 'crm' || fonte.modo === 'supabase') && p.origem === 'demonstrativo')

  const qtdNaVenda = (produtoId: string, excetoUid?: number) =>
    linhas.reduce((s, l) => (l.produtoId === produtoId && l.uid !== excetoUid ? s + (parseInt(l.quantidade, 10) || 0) : s), 0)

  /** Produto com grade (banco na nuvem): cada cor × tamanho tem estoque próprio. */
  const temGrade = (p: ProdutoGestao) => (p.grade?.length ?? 0) > 0
  const variacao = (p: ProdutoGestao, cor: string, tamanho: string) =>
    p.grade?.find((c) => c.nome === cor)?.tamanhos.find((t) => t.tamanho === tamanho)
  const qtdNaVariacao = (produtoId: string, cor: string, tamanho: string, excetoUid?: number) =>
    linhas.reduce(
      (s, l) =>
        l.produtoId === produtoId && l.cor === cor && l.tamanho === tamanho && l.uid !== excetoUid
          ? s + (parseInt(l.quantidade, 10) || 0)
          : s,
      0,
    )

  /**
   * Quanto ainda pode ser adicionado deste produto (Infinity = sem controle de estoque).
   * Com grade e cor/tamanho escolhidos, o limite é o estoque daquela combinação.
   */
  const disponivel = (p: ProdutoGestao, excetoUid?: number, linha?: Pick<Linha, 'cor' | 'tamanho'>) => {
    if (!controlaEstoque(p)) return Infinity
    const doProduto = Math.max(0, p.estoque - qtdNaVenda(p.id, excetoUid))
    if (!linha || !temGrade(p)) return doProduto
    const v = variacao(p, linha.cor, linha.tamanho)
    if (!v) return doProduto
    return Math.min(doProduto, Math.max(0, v.estoque - qtdNaVariacao(p.id, linha.cor, linha.tamanho, excetoUid)))
  }

  /* ───────────── Busca de produtos: ativos com estoque primeiro ───────────── */
  const resultados = useMemo(() => {
    const termo = normalizeText(buscaProduto)
    if (!termo) return []
    const vendavel = (p: ProdutoGestao) => (p.ativo && (!controlaEstoque(p) || p.estoque > 0) ? 0 : 1)
    return produtos
      .filter((p) => normalizeText(`${p.nome} ${p.id} ${p.marca} ${p.categoria}`).includes(termo))
      .sort((a, b) => vendavel(a) - vendavel(b) || a.nome.localeCompare(b.nome, 'pt-BR'))
      .slice(0, MAX_RESULTADOS)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaProduto, produtos, fonte.modo])

  function adicionar(p: ProdutoGestao) {
    if (disponivel(p) <= 0) return
    setErroServidor(null)
    const temVariacao = p.tamanhos.length > 0 || p.cores.length > 0
    const existente = !temVariacao && linhas.find((l) => l.produtoId === p.id)
    if (existente) {
      setLinhas((ls) =>
        ls.map((l) => (l.uid === existente.uid ? { ...l, quantidade: String((parseInt(l.quantidade, 10) || 0) + 1) } : l)),
      )
    } else {
      setLinhas((ls) => [
        ...ls,
        {
          uid: proximoUid.current++,
          produtoId: p.id,
          nome: p.nome,
          categoria: p.categoria,
          quantidade: '1',
          preco: paraCampo(precoVigente(p)),
          ...(temGrade(p)
            ? (() => {
                // grade: já escolhe quando só existe uma opção
                const cores = (p.grade ?? []).filter((c) => c.tamanhos.length)
                const cor = cores.length === 1 ? cores[0] : undefined
                return {
                  cor: cor?.nome ?? '',
                  tamanho: cor && cor.tamanhos.length === 1 ? cor.tamanhos[0].tamanho : '',
                }
              })()
            : {
                tamanho: p.tamanhos.length === 1 ? p.tamanhos[0] : '',
                cor: p.cores.length === 1 ? p.cores[0] : '',
              }),
        },
      ])
    }
    setBuscaProduto('')
  }

  const alterarLinha = (uid: number, campos: Partial<Linha>) => {
    setErroServidor(null)
    setLinhas((ls) => ls.map((l) => (l.uid === uid ? { ...l, ...campos } : l)))
  }
  const removerLinha = (uid: number) => setLinhas((ls) => ls.filter((l) => l.uid !== uid))

  /* ───────────── Cálculo e validação (ao vivo) ───────────── */
  const calculo = useMemo(() => {
    const errosLinha: Record<number, string> = {}
    let subtotal = 0
    let unidades = 0
    for (const l of linhas) {
      const p = porId.get(l.produtoId)
      const qtd = Number(l.quantidade)
      const preco = lerValor(l.preco)
      const limite = p ? disponivel(p, l.uid, l) : Infinity
      const grade = p ? temGrade(p) : false
      if (!Number.isInteger(qtd) || qtd < 1 || qtd > 9999) errosLinha[l.uid] = 'Quantidade inválida (1 a 9999).'
      else if (grade && p && !l.cor) errosLinha[l.uid] = 'Escolha a cor.'
      else if (grade && p && !variacao(p, l.cor, l.tamanho)) errosLinha[l.uid] = 'Escolha o tamanho.'
      else if (qtd > limite) errosLinha[l.uid] = `Estoque insuficiente (disponível: ${limite}).`
      else if (!Number.isFinite(preco) || preco < 0) errosLinha[l.uid] = 'Preço unitário inválido.'
      else if (!grade && p && p.tamanhos.length > 0 && !l.tamanho) errosLinha[l.uid] = 'Escolha o tamanho.'
      else if (!grade && p && p.cores.length > 0 && !l.cor) errosLinha[l.uid] = 'Escolha a cor.'
      if (Number.isInteger(qtd) && qtd > 0 && Number.isFinite(preco)) {
        subtotal += arred(qtd * preco)
        unidades += qtd
      }
    }
    subtotal = arred(subtotal)
    const vDesconto = lerValor(desconto)
    const vFrete = lerValor(frete)
    const total = arred(subtotal - (Number.isFinite(vDesconto) ? vDesconto : 0) + (Number.isFinite(vFrete) ? vFrete : 0))

    const erros: Record<string, string> = {}
    if (!dataValida(data)) erros.data = 'Informe uma data válida.'
    else if (data > hoje) erros.data = 'A data da venda não pode ser futura.'
    if (!linhas.length) erros.itens = 'Adicione pelo menos um item.'
    else if (Object.keys(errosLinha).length) erros.itens = 'Corrija os itens destacados.'
    if (pagamento === 'crediario') {
      if (!dataValida(recebimento)) erros.recebimento = 'Crediário: informe a data programada de recebimento.'
      else if (dataValida(data) && recebimento < data) {
        erros.recebimento = 'A data de recebimento não pode ser anterior à data da venda.'
      }
    }
    if (!Number.isFinite(vDesconto) || vDesconto < 0) erros.desconto = 'Desconto inválido (use 0 ou um valor como 10,50).'
    if (!Number.isFinite(vFrete) || vFrete < 0) erros.frete = 'Frete inválido (use 0 ou um valor como 25,00).'
    // mesma regra do CRM (e do modo local): o desconto não pode passar do subtotal dos itens
    if (Number.isFinite(vDesconto) && vDesconto >= 0 && arred(vDesconto) > subtotal) {
      erros.desconto = 'O desconto não pode ser maior que o subtotal.'
    }
    // (o id pode ter vindo de ?cliente= e não existir nesta fonte de dados)
    if (modoCliente === 'existente' && (!clienteId || !clientes.some((c) => c.id === clienteId))) {
      erros.cliente = 'Escolha o cliente na lista.'
    }
    if (modoCliente === 'novo') {
      if (!novoCliente.nome.trim()) erros.clienteNome = 'Informe o nome do cliente.'
      if (novoCliente.email.trim() && !EMAIL_RE.test(novoCliente.email.trim())) erros.clienteEmail = 'E-mail inválido.'
      if (novoCliente.uf.trim() && !/^[A-Za-z]{2}$/.test(novoCliente.uf.trim())) erros.clienteUf = 'Use 2 letras (ex.: SP).'
    }
    return { errosLinha, erros, subtotal, unidades, desconto: vDesconto, frete: vFrete, total }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, porId, desconto, frete, data, hoje, modoCliente, clienteId, clientes, novoCliente, fonte.modo, pagamento, recebimento])

  const valido = Object.keys(calculo.erros).length === 0
  const mostrar = (k: string) => (tentouSalvar && !registrada ? calculo.erros[k] ?? null : null)

  /* ───────────── Clientes ───────────── */
  const clienteSelecionado = clienteId ? clientes.find((c) => c.id === clienteId) ?? null : null
  const clientesFiltrados = useMemo(() => {
    const termo = normalizeText(buscaCliente)
    const lista = termo
      ? clientes.filter((c) => normalizeText(`${c.nome} ${c.email} ${c.telefone} ${c.cidade}`).includes(termo))
      : clientes
    return [...lista].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, MAX_RESULTADOS)
  }, [buscaCliente, clientes])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (salvando || registrada) return
    setTentouSalvar(true)
    setErroServidor(null)
    if (!valido) {
      requestAnimationFrame(() => alertaRef.current?.focus())
      return
    }
    const input: VendaInput = {
      data,
      clienteId: modoCliente === 'existente' ? clienteId : null,
      cliente:
        modoCliente === 'novo'
          ? {
              nome: novoCliente.nome.trim(),
              email: novoCliente.email.trim().toLowerCase(),
              telefone: novoCliente.telefone.trim(),
              cidade: novoCliente.cidade.trim(),
              uf: novoCliente.uf.trim().toUpperCase(),
              observacao: '',
            }
          : undefined,
      canal,
      pagamento,
      ...(pagamento === 'crediario' ? { recebimentoPrevisto: recebimento } : {}),
      desconto: calculo.desconto,
      frete: calculo.frete,
      observacao: observacao.trim(),
      itens: linhas.map((l) => ({
        produtoId: l.produtoId,
        quantidade: Number(l.quantidade),
        precoUnitario: lerValor(l.preco),
        produtoNome: l.nome,
        categoria: l.categoria,
        tamanho: l.tamanho || undefined,
        cor: l.cor || undefined,
      })),
    }
    setSalvando(true)
    try {
      const venda = await fonte.registrarVenda(input)
      // a partir daqui o formulário está "concluído": o estoque recarregado (já baixado) não pode
      // acusar "estoque insuficiente" enquanto a próxima tela carrega
      setRegistrada(true)
      alterou()
      show({
        title: 'Venda registrada',
        message: `Venda ${venda.id} · ${formatBRL(venda.total)}${venda.clienteNome ? ` · ${venda.clienteNome}` : ''}`,
        tone: 'success',
        action: { label: 'Ver detalhes', to: `/gestao/vendas?venda=${encodeURIComponent(venda.id)}` },
      })
      navigate('/gestao/vendas')
    } catch (err) {
      setErroServidor(mensagemErro(err))
      requestAnimationFrame(() => alertaRef.current?.focus())
    } finally {
      setSalvando(false)
    }
  }

  const header = (
    <PageHeader
      titulo="Nova venda"
      subtitulo={
        fonte.modo === 'crm'
          ? 'Registra a venda no CRM local e baixa o estoque dos produtos do CRM.'
          : fonte.modo === 'supabase'
            ? 'Registra a venda no banco na nuvem e baixa o estoque dos produtos cadastrados.'
            : 'Modo demonstração: a venda e a baixa de estoque ficam salvas apenas neste navegador.'
      }
    />
  )

  if (!dados) {
    return (
      <>
        {header}
        {erro ? <ErroBox mensagem={erro} onTentar={recarregar} /> : carregando && <Spinner rotulo="Carregando produtos e clientes…" />}
      </>
    )
  }

  const mensagensResumo = tentouSalvar && !registrada ? Object.values(calculo.erros) : []

  return (
    <>
      {header}
      {erro && <ErroBox mensagem={erro} onTentar={recarregar} />}

      <form className="gst-venda-form" onSubmit={salvar} noValidate>
        <div className="gst-venda-form__principal">
          {/* ───────────── Dados ───────────── */}
          <Card titulo="Dados da venda">
            <div className="gst-venda-grid3">
              <Campo
                rotulo="Data da venda"
                type="date"
                value={data}
                max={hoje}
                obrigatorio
                erro={mostrar('data')}
                onChange={(e) => setData(e.target.value)}
              />
              <Campo rotulo="Canal" obrigatorio>
                <select className="gst-select" value={canal} onChange={(e) => setCanal(e.target.value as Canal)}>
                  {CANAIS.map((c) => (
                    <option key={c} value={c}>
                      {ROTULO_CANAL[c]}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo rotulo="Pagamento" obrigatorio>
                <select className="gst-select" value={pagamento} onChange={(e) => setPagamento(e.target.value as Pagamento)}>
                  {pagamentos.map((p) => (
                    <option key={p} value={p}>
                      {ROTULO_PAGAMENTO[p]}
                    </option>
                  ))}
                </select>
              </Campo>
            </div>
            {pagamento === 'crediario' && (
              <div className="gst-venda-grid3 gst-venda-crediario">
                <Campo
                  rotulo="Recebimento programado"
                  type="date"
                  value={recebimento}
                  min={data}
                  obrigatorio
                  erro={mostrar('recebimento')}
                  dica="O crediário não cai no dia: informe quando o valor será recebido."
                  onChange={(e) => setRecebimento(e.target.value)}
                />
              </div>
            )}
          </Card>

          {/* ───────────── Cliente ───────────── */}
          <Card titulo="Cliente">
            <div className="gst-venda-modos" role="radiogroup" aria-label="Cliente da venda">
              {(
                [
                  ['nenhum', 'Não identificado', <UserX key="i" size={15} aria-hidden />],
                  ['existente', 'Cliente cadastrado', <UserRound key="i" size={15} aria-hidden />],
                  ['novo', 'Novo cliente', <UserPlus key="i" size={15} aria-hidden />],
                ] as const
              ).map(([valor, rotulo, icone]) => (
                <label key={valor} className={cx('gst-venda-modo', modoCliente === valor && 'is-ativo')}>
                  <input
                    type="radio"
                    name="modo-cliente"
                    value={valor}
                    checked={modoCliente === valor}
                    onChange={() => setModoCliente(valor)}
                  />
                  {icone}
                  {rotulo}
                </label>
              ))}
            </div>

            {modoCliente === 'nenhum' && (
              <p className="gst-muted gst-venda-dica">Venda de balcão sem cadastro. Ela entra no faturamento, mas não no ranking de clientes.</p>
            )}

            {modoCliente === 'existente' &&
              (clienteSelecionado ? (
                <div className="gst-venda-cliente">
                  <div>
                    <strong>{clienteSelecionado.nome}</strong>
                    <span className="gst-venda-sub">
                      {[clienteSelecionado.email, clienteSelecionado.telefone, clienteSelecionado.cidade && `${clienteSelecionado.cidade}${clienteSelecionado.uf ? `/${clienteSelecionado.uf}` : ''}`]
                        .filter(Boolean)
                        .join(' · ') || 'Sem contato cadastrado'}
                    </span>
                  </div>
                  <Botao variante="fantasma" tamanho="sm" onClick={() => setClienteId(null)}>
                    Trocar
                  </Botao>
                </div>
              ) : clientes.length === 0 ? (
                <p className="gst-venda-dica">
                  Nenhum cliente cadastrado ainda.{' '}
                  <button type="button" className="gst-venda-linkbtn" onClick={() => setModoCliente('novo')}>
                    Cadastrar um novo cliente agora
                  </button>
                </p>
              ) : (
                <div className="gst-venda-busca">
                  <label className="gst-search">
                    <Search size={15} aria-hidden />
                    <span className="sr-only">Buscar cliente por nome, e-mail ou telefone</span>
                    <input
                      type="search"
                      className="gst-input"
                      placeholder="Buscar cliente por nome, e-mail ou telefone"
                      value={buscaCliente}
                      onChange={(e) => setBuscaCliente(e.target.value)}
                      aria-invalid={mostrar('cliente') ? true : undefined}
                    />
                  </label>
                  {mostrar('cliente') && <span className="gst-field__error">{mostrar('cliente')}</span>}
                  <ul className="gst-venda-resultados" aria-label="Clientes encontrados">
                    {clientesFiltrados.map((c: Cliente) => (
                      <li key={c.id}>
                        <button type="button" className="gst-venda-resultado" onClick={() => setClienteId(c.id)}>
                          <span className="gst-venda-resultado__nome">{c.nome}</span>
                          <span className="gst-venda-sub">{[c.email, c.telefone].filter(Boolean).join(' · ') || '-'}</span>
                        </button>
                      </li>
                    ))}
                    {clientesFiltrados.length === 0 && <li className="gst-venda-dica">Nenhum cliente encontrado.</li>}
                  </ul>
                </div>
              ))}

            {modoCliente === 'novo' && (
              <div className="gst-venda-grid2">
                <Campo
                  rotulo="Nome"
                  obrigatorio
                  maxLength={120}
                  value={novoCliente.nome}
                  erro={mostrar('clienteNome')}
                  onChange={(e) => setNovoCliente((c) => ({ ...c, nome: e.target.value }))}
                />
                <Campo
                  rotulo="E-mail"
                  type="email"
                  maxLength={120}
                  value={novoCliente.email}
                  erro={mostrar('clienteEmail')}
                  dica="Se já houver cliente com este e-mail, ele é reaproveitado."
                  onChange={(e) => setNovoCliente((c) => ({ ...c, email: e.target.value }))}
                />
                <Campo
                  rotulo="Telefone"
                  type="tel"
                  maxLength={30}
                  value={novoCliente.telefone}
                  onChange={(e) => setNovoCliente((c) => ({ ...c, telefone: e.target.value }))}
                />
                <div className="gst-venda-grid-cidade">
                  <Campo
                    rotulo="Cidade"
                    maxLength={60}
                    value={novoCliente.cidade}
                    onChange={(e) => setNovoCliente((c) => ({ ...c, cidade: e.target.value }))}
                  />
                  <Campo
                    rotulo="UF"
                    maxLength={2}
                    value={novoCliente.uf}
                    erro={mostrar('clienteUf')}
                    onChange={(e) => setNovoCliente((c) => ({ ...c, uf: e.target.value.toUpperCase() }))}
                  />
                </div>
              </div>
            )}
          </Card>

          {/* ───────────── Itens ───────────── */}
          <Card titulo="Itens" subtitulo="Busque por nome, ID, marca ou categoria. Ativos com estoque aparecem primeiro.">
            <div className="gst-venda-busca">
              <label className="gst-search">
                <PackageSearch size={15} aria-hidden />
                <span className="sr-only">Buscar produto</span>
                <input
                  type="search"
                  className="gst-input"
                  placeholder="Buscar produto para adicionar"
                  value={buscaProduto}
                  onChange={(e) => setBuscaProduto(e.target.value)}
                  aria-invalid={mostrar('itens') && !linhas.length ? true : undefined}
                />
              </label>
              {buscaProduto.trim() && (
                <ul className="gst-venda-resultados" aria-label="Produtos encontrados">
                  {resultados.map((p) => {
                    const disp = disponivel(p)
                    const esgotado = disp <= 0
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          className="gst-venda-resultado"
                          onClick={() => adicionar(p)}
                          disabled={esgotado}
                          aria-label={`Adicionar ${p.nome}, ${formatBRL(precoVigente(p))}${
                            controlaEstoque(p) ? `, ${p.estoque} em estoque` : ', item avulso'
                          }${esgotado ? ', indisponível' : ''}`}
                        >
                          <span className="gst-venda-resultado__nome">
                            {p.nome}
                            <span className="gst-venda-sub">
                              <code>{p.id}</code> · {p.categoria}
                              {p.marca ? ` · ${p.marca}` : ''}
                            </span>
                          </span>
                          <span className="gst-venda-resultado__meta">
                            <strong>{formatBRL(precoVigente(p))}</strong>
                            {!p.ativo && <StatusBadge tom="neutro">Inativo</StatusBadge>}
                            {controlaEstoque(p) ? (
                              p.estoque <= 0 ? (
                                <StatusBadge tom="perigo">Esgotado</StatusBadge>
                              ) : esgotado ? (
                                <StatusBadge tom="alerta">Todo na venda</StatusBadge>
                              ) : (
                                <span className="gst-venda-sub">{p.estoque} em estoque</span>
                              )
                            ) : (
                              <StatusBadge tom="info">Avulso</StatusBadge>
                            )}
                            {!esgotado && <Plus size={15} aria-hidden />}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                  {resultados.length === 0 && <li className="gst-venda-dica">Nenhum produto encontrado.</li>}
                </ul>
              )}
            </div>

            {linhas.length === 0 ? (
              <p className={cx('gst-venda-dica', mostrar('itens') && 'gst-field__error')}>
                {mostrar('itens') ?? 'Nenhum item ainda. Busque um produto acima para adicioná-lo.'}
              </p>
            ) : (
              <ul className="gst-venda-linhas" aria-label="Itens da venda">
                {linhas.map((l) => {
                  const p = porId.get(l.produtoId)
                  const limite = p ? disponivel(p, l.uid, l) : Infinity
                  const qtd = parseInt(l.quantidade, 10) || 0
                  const corGrade = p && temGrade(p) ? p.grade?.find((c) => c.nome === l.cor) : undefined
                  const preco = lerValor(l.preco)
                  const erroLinha = calculo.errosLinha[l.uid]
                  return (
                    <li key={l.uid} className={cx('gst-venda-linha', erroLinha && 'has-error')}>
                      <div className="gst-venda-linha__produto">
                        <strong>{l.nome}</strong>
                        <span className="gst-venda-sub">
                          <code>{l.produtoId}</code> · {l.categoria}
                          {p && controlaEstoque(p)
                            ? ` · ${Number.isFinite(limite) ? limite : '-'} disponível${limite === 1 ? '' : 'is'}`
                            : ' · item avulso (sem baixa de estoque)'}
                        </span>
                      </div>

                      {p && temGrade(p) && (
                        <>
                          <label className="gst-venda-linha__campo">
                            <span className="gst-venda-linha__lbl">Cor</span>
                            <select
                              className="gst-select"
                              value={l.cor}
                              onChange={(e) => {
                                const nova = p.grade?.find((c) => c.nome === e.target.value)
                                // mantém o tamanho se existir na nova cor; senão escolhe sozinho quando só há um
                                const manter = nova?.tamanhos.some((t) => t.tamanho === l.tamanho)
                                alterarLinha(l.uid, {
                                  cor: e.target.value,
                                  tamanho: manter ? l.tamanho : nova?.tamanhos.length === 1 ? nova.tamanhos[0].tamanho : '',
                                })
                              }}
                            >
                              <option value="">Selecione</option>
                              {(p.grade ?? [])
                                .filter((c) => c.tamanhos.length)
                                .map((c) => (
                                  <option key={c.id} value={c.nome}>
                                    {c.nome}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <label className="gst-venda-linha__campo">
                            <span className="gst-venda-linha__lbl">Tamanho</span>
                            <select
                              className="gst-select"
                              value={variacao(p, l.cor, l.tamanho) ? l.tamanho : '\u0000'}
                              disabled={!corGrade}
                              onChange={(e) => alterarLinha(l.uid, { tamanho: e.target.value })}
                            >
                              <option value={'\u0000'}>Selecione</option>
                              {(corGrade?.tamanhos ?? []).map((t) => (
                                <option key={t.tamanho} value={t.tamanho} disabled={t.estoque <= 0}>
                                  {(t.tamanho || 'Único') + ` (${t.estoque})`}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      )}
                      {p && !temGrade(p) && p.tamanhos.length > 0 && (
                        <label className="gst-venda-linha__campo">
                          <span className="gst-venda-linha__lbl">Tamanho</span>
                          <select
                            className="gst-select"
                            value={l.tamanho}
                            onChange={(e) => alterarLinha(l.uid, { tamanho: e.target.value })}
                          >
                            <option value="">Selecione</option>
                            {p.tamanhos.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {p && !temGrade(p) && p.cores.length > 0 && (
                        <label className="gst-venda-linha__campo">
                          <span className="gst-venda-linha__lbl">Cor</span>
                          <select className="gst-select" value={l.cor} onChange={(e) => alterarLinha(l.uid, { cor: e.target.value })}>
                            <option value="">Selecione</option>
                            {p.cores.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      <div className="gst-venda-linha__campo">
                        <span className="gst-venda-linha__lbl" id={`qtd-${l.uid}`}>
                          Qtd.
                        </span>
                        <div className="gst-venda-qtd" role="group" aria-labelledby={`qtd-${l.uid}`}>
                          <button
                            type="button"
                            aria-label={`Diminuir quantidade de ${l.nome}`}
                            disabled={qtd <= 1}
                            onClick={() => alterarLinha(l.uid, { quantidade: String(Math.max(1, qtd - 1)) })}
                          >
                            <Minus size={13} aria-hidden />
                          </button>
                          <input
                            className="gst-input"
                            inputMode="numeric"
                            aria-label={`Quantidade de ${l.nome}`}
                            value={l.quantidade}
                            onChange={(e) => alterarLinha(l.uid, { quantidade: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                          />
                          <button
                            type="button"
                            aria-label={`Aumentar quantidade de ${l.nome}`}
                            disabled={qtd >= Math.min(9999, limite)}
                            onClick={() => alterarLinha(l.uid, { quantidade: String(qtd + 1) })}
                          >
                            <Plus size={13} aria-hidden />
                          </button>
                        </div>
                      </div>

                      <label className="gst-venda-linha__campo">
                        <span className="gst-venda-linha__lbl">Preço unit. (R$)</span>
                        <input
                          className="gst-input gst-venda-preco"
                          inputMode="decimal"
                          value={l.preco}
                          onChange={(e) => alterarLinha(l.uid, { preco: e.target.value })}
                          onBlur={() => Number.isFinite(lerValor(l.preco)) && alterarLinha(l.uid, { preco: paraCampo(lerValor(l.preco)) })}
                        />
                      </label>

                      <div className="gst-venda-linha__total">
                        <span className="gst-venda-linha__lbl">Total</span>
                        <strong>{Number.isFinite(preco) ? formatBRL(arred(qtd * preco)) : '-'}</strong>
                      </div>

                      <Botao
                        variante="fantasma"
                        tamanho="sm"
                        className="gst-venda-linha__remover"
                        icone={<Trash2 size={15} aria-hidden />}
                        aria-label={`Remover ${l.nome}`}
                        title="Remover item"
                        onClick={() => removerLinha(l.uid)}
                      />

                      {erroLinha && !registrada && (tentouSalvar || erroLinha.startsWith('Estoque')) && (
                        <span className="gst-field__error gst-venda-linha__erro">{erroLinha}</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          {/* ───────────── Ajustes ───────────── */}
          <Card titulo="Desconto, frete e observação">
            <div className="gst-venda-grid2">
              <Campo
                rotulo="Desconto (R$)"
                inputMode="decimal"
                placeholder="0,00"
                value={desconto}
                erro={mostrar('desconto')}
                onChange={(e) => setDesconto(e.target.value)}
              />
              <Campo
                rotulo="Frete (R$)"
                inputMode="decimal"
                placeholder="0,00"
                value={frete}
                erro={mostrar('frete')}
                onChange={(e) => setFrete(e.target.value)}
              />
            </div>
            <Campo rotulo="Observação" dica={`${observacao.length}/300`}>
              <textarea
                className="gst-textarea"
                rows={3}
                maxLength={300}
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
            </Campo>
          </Card>
        </div>

        {/* ───────────── Resumo (ao vivo) ───────────── */}
        <aside className="gst-venda-form__resumo" aria-label="Resumo da venda">
          <Card titulo="Resumo">
            <dl className="gst-venda-totais">
              <div>
                <dt>
                  Subtotal ({calculo.unidades} {calculo.unidades === 1 ? 'item' : 'itens'})
                </dt>
                <dd>{formatBRL(calculo.subtotal)}</dd>
              </div>
              <div>
                <dt>Desconto</dt>
                <dd>{Number.isFinite(calculo.desconto) && calculo.desconto > 0 ? `− ${formatBRL(calculo.desconto)}` : formatBRL(0)}</dd>
              </div>
              <div>
                <dt>Frete</dt>
                <dd>{formatBRL(Number.isFinite(calculo.frete) ? calculo.frete : 0)}</dd>
              </div>
              <div className="gst-venda-totais__total">
                <dt>Total</dt>
                <dd aria-live="polite">{formatBRL(calculo.total)}</dd>
              </div>
            </dl>
            <p className="gst-venda-sub gst-venda-resumo-meta">
              {formatarResumo(data, canal, pagamento, modoCliente, clienteSelecionado?.nome ?? novoCliente.nome)}
              {pagamento === 'crediario' && dataValida(recebimento) && ` · recebe em ${formatarDataBR(recebimento)}`}
            </p>

            <div ref={alertaRef} tabIndex={-1} className="gst-venda-alertas">
              {erroServidor && (
                <div className="gst-venda-erro" role="alert">
                  <strong>Não foi possível registrar a venda.</strong> {erroServidor}
                </div>
              )}
              {mensagensResumo.length > 0 && (
                <ul className="gst-venda-erro" role="alert">
                  {mensagensResumo.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
            </div>

            <Botao
              type="submit"
              variante="primario"
              className="gst-venda-salvar"
              carregando={salvando || registrada}
              icone={<Check size={16} aria-hidden />}
            >
              Registrar venda
            </Botao>
            <Botao variante="fantasma" to="/gestao/vendas" className="gst-venda-salvar">
              Cancelar
            </Botao>
          </Card>
        </aside>
      </form>
    </>
  )
}

function formatarResumo(data: string, canal: Canal, pagamento: Pagamento, modo: ModoCliente, nome: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data)
  const dataBR = m ? `${m[3]}/${m[2]}/${m[1]}` : 'sem data'
  const cliente = modo === 'nenhum' ? 'cliente não identificado' : nome.trim() || 'cliente a definir'
  return `${dataBR} · ${ROTULO_CANAL[canal]} · ${ROTULO_PAGAMENTO[pagamento]} · ${cliente}`
}
