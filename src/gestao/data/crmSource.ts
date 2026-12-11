import { demoParaGestao, normalizarProdutoCrm, produtoCrmParaGestao } from '@/catalog/mapper'
import { PRODUCTS } from '@/data/products'
import {
  ErroGestao,
  type Canal,
  type Classificacao,
  type Cliente,
  type ClienteCRM,
  type ClienteInput,
  type Configuracoes,
  type GestaoDataSource,
  type Pagamento,
  type ProdutoCRM,
  type ProdutoGestao,
  type ProdutoInput,
  type ResultadoPublicacao,
  type StatusFonte,
  type StatusVenda,
  type Venda,
  type VendaCRM,
  type VendaInput,
} from './types'

/**
 * Fonte "crm": conversa com o CRM local (servidor.js em 127.0.0.1:8080) por HTTP.
 * O código de acesso vai no cabeçalho X-Rosner-Token (nunca na URL).
 */

export const TIMEOUT_CRM_MS = 8000

/** Remove espaços e barras finais: 'http://127.0.0.1:8080/' → 'http://127.0.0.1:8080'. */
export function normalizarUrlCrm(url: string): string {
  return String(url ?? '').trim().replace(/\/+$/, '')
}

export const mensagemSemConexao = (url: string): string =>
  `Não foi possível falar com o CRM em ${url}. Verifique se o INICIAR_SERVIDOR.bat está aberto.`

export interface OpcoesRequisicao {
  metodo?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  corpo?: unknown
  /** Corpo binário (upload de imagem) — enviado como application/octet-stream */
  binario?: Blob
  token?: string
  timeoutMs?: number
}

/**
 * fetch com timeout, cabeçalho do token e erros traduzidos para ErroGestao
 * (mensagem `erro` do servidor; falha de rede → mensagem clara sobre o INICIAR_SERVIDOR.bat).
 */
export async function requisitarCrm<T>(
  urlBase: string,
  caminho: string,
  opcoes: OpcoesRequisicao = {},
): Promise<T> {
  const base = normalizarUrlCrm(urlBase)
  const { metodo = 'GET', corpo, binario, token, timeoutMs = TIMEOUT_CRM_MS } = opcoes
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (token) headers['X-Rosner-Token'] = token
  let body: BodyInit | undefined
  if (binario) {
    headers['Content-Type'] = 'application/octet-stream'
    body = binario
  } else if (corpo !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(corpo)
  }

  const controle = new AbortController()
  const timer = window.setTimeout(() => controle.abort(), timeoutMs)
  let resposta: Response
  try {
    resposta = await fetch(base + caminho, {
      method: metodo,
      headers,
      body,
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      signal: controle.signal,
    })
  } catch {
    throw new ErroGestao(mensagemSemConexao(base), 0)
  } finally {
    window.clearTimeout(timer)
  }

  let dados: unknown = null
  try {
    const textoResposta = await resposta.text()
    dados = textoResposta ? JSON.parse(textoResposta) : null
  } catch {
    dados = null
  }
  if (!resposta.ok) {
    const erro =
      dados && typeof dados === 'object' && typeof (dados as { erro?: unknown }).erro === 'string'
        ? (dados as { erro: string }).erro
        : resposta.status === 401
          ? 'Código de acesso inválido.'
          : `O CRM respondeu com erro (${resposta.status}).`
    throw new ErroGestao(erro, resposta.status)
  }
  return dados as T
}

/* ───────────── Mapeamento de ids ───────────── */

/** 'crm-12' (ou '12') → 12. Outros ids → erro amigável. */
function idProdutoCrm(id: string): number {
  const m = /^(?:crm-)?(\d+)$/.exec(String(id))
  if (!m) {
    throw new ErroGestao(
      'Produtos de exemplo são somente leitura no modo CRM. Cadastre o produto no CRM para editá-lo.',
      400,
    )
  }
  return Number(m[1])
}

function idNumerico(id: string, oQue: string): number {
  const m = /^(\d+)$/.exec(String(id))
  if (!m) throw new ErroGestao(`${oQue} não encontrado.`, 404)
  return Number(m[1])
}

/** produtoId vindo do CRM: '12' → 'crm-12'; ids externos ('rsn-012') ficam como estão. */
export const produtoIdDoCrm = (id: unknown): string => {
  const s = String(id ?? '')
  return /^\d+$/.test(s) ? `crm-${s}` : s
}

/** produtoId enviado ao CRM: 'crm-12' → '12'. */
export const produtoIdParaCrm = (id: string): string => {
  const m = /^crm-(\d+)$/.exec(id)
  return m ? m[1] : id
}

const str = (v: unknown): string => (v == null ? '' : String(v))
const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export function clienteDoCrm(c: ClienteCRM): Cliente {
  return {
    id: str(c.id),
    nome: str(c.nome),
    email: str(c.email),
    telefone: str(c.telefone),
    cidade: str(c.cidade),
    uf: str(c.uf),
    observacao: str(c.observacao),
    cadastradoEm: str(c.cadastradoEm),
    atualizadoEm: str(c.atualizadoEm) || str(c.cadastradoEm),
  }
}

export function vendaDoCrm(v: VendaCRM): Venda {
  return {
    id: str(v.id),
    data: str(v.data),
    clienteId: str(v.clienteId) ? str(v.clienteId) : null,
    clienteNome: str(v.clienteNome),
    canal: (str(v.canal) || 'outro') as Canal,
    pagamento: (str(v.pagamento) || 'outro') as Pagamento,
    status: (v.status === 'cancelada' ? 'cancelada' : 'concluida') as StatusVenda,
    subtotal: num(v.subtotal),
    desconto: num(v.desconto),
    frete: num(v.frete),
    total: num(v.total),
    pedidoSite: str(v.pedidoSite),
    observacao: str(v.observacao),
    criadoEm: str(v.criadoEm),
    atualizadoEm: str(v.atualizadoEm) || str(v.criadoEm),
    // campos do banco na nuvem (ausentes no CRM em TXT)
    recebimentoPrevisto: str(v.recebimentoPrevisto) ? str(v.recebimentoPrevisto).slice(0, 10) : null,
    recebido: v.recebido !== false,
    valorDevolvido: num(v.valorDevolvido),
    trocaOrigemId: v.trocaOrigemId == null ? null : str(v.trocaOrigemId),
    creditoTroca: num(v.creditoTroca),
    cupom: str(v.cupom) || null,
    itens: (Array.isArray(v.itens) ? v.itens : []).map((i, idx) => ({
      item: Number.isInteger(Number(i.item)) && Number(i.item) > 0 ? Number(i.item) : idx + 1,
      produtoId: produtoIdDoCrm(i.produtoId),
      produtoNome: str(i.produtoNome),
      categoria: str(i.categoria),
      quantidade: num(i.quantidade),
      precoUnitario: num(i.precoUnitario),
      total: num(i.total),
      tamanho: str(i.tamanho),
      cor: str(i.cor),
      qtdDevolvida: num(i.qtdDevolvida),
    })),
  }
}

function configuracoesDoCrm(raw: unknown): Configuracoes {
  const c = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const minimo = Number(c.estoqueMinimo)
  return {
    mostrarDemonstrativos: c.mostrarDemonstrativos !== false,
    estoqueMinimo: Number.isInteger(minimo) && minimo >= 0 ? minimo : 5,
    ultimaPublicacao: typeof c.ultimaPublicacao === 'string' && c.ultimaPublicacao ? c.ultimaPublicacao : null,
  }
}

const DEMOS_POR_ID = new Map(PRODUCTS.map((p) => [p.id, p]))

/* ───────────── Fonte ───────────── */

export function criarCrmSource(url: string, token: string): GestaoDataSource {
  const base = normalizarUrlCrm(url)
  const req = <T,>(caminho: string, opcoes: OpcoesRequisicao = {}) =>
    requisitarCrm<T>(base, caminho, { ...opcoes, token })

  const urlImagem = (arq: string) => `${base}/img/${encodeURIComponent(arq)}`
  const paraGestao = (p: ProdutoCRM): ProdutoGestao => produtoCrmParaGestao(p, urlImagem, 'crm')

  /** Aceita tanto ProdutoCRM quanto { produto } / { arquivo, produto } (upload de imagem). */
  const produtoDaResposta = (dados: unknown): ProdutoGestao => {
    const bruto =
      dados && typeof dados === 'object' && 'produto' in dados ? (dados as { produto: unknown }).produto : dados
    const p = normalizarProdutoCrm(bruto)
    if (!p) throw new ErroGestao('Resposta inesperada do CRM.', 0)
    return paraGestao(p)
  }

  const obterConfiguracoes = async (): Promise<Configuracoes> =>
    configuracoesDoCrm(await req<unknown>('/api/configuracoes'))

  async function listarProdutosCrm(): Promise<ProdutoCRM[]> {
    const dados = await req<{ produtos?: unknown[] }>('/api/produtos')
    return (dados?.produtos ?? []).map(normalizarProdutoCrm).filter((p): p is ProdutoCRM => p !== null)
  }

  function corpoProduto(input: Partial<ProdutoInput>): Record<string, unknown> {
    const corpo: Record<string, unknown> = {}
    const chaves: Array<keyof ProdutoInput> = [
      'nome', 'categoria', 'subcategoria', 'preco', 'precoPromo', 'estoque', 'marca', 'descricao',
      'ativo', 'destaque', 'novidade', 'genero', 'tamanhos', 'cores',
    ]
    for (const k of chaves) if (input[k] !== undefined) corpo[k] = input[k]
    return corpo
  }

  return {
    modo: 'crm',

    async status(): Promise<StatusFonte> {
      const falha = (descricao: string): StatusFonte => ({
        modo: 'crm',
        conectado: false,
        titulo: 'CRM local (TXT) sem conexão',
        descricao,
        url: base,
        podePublicar: false,
        ultimaPublicacao: null,
      })
      try {
        const st = await requisitarCrm<{ recursos?: unknown }>(base, '/api/status')
        // valida o código de acesso numa rota protegida
        const config = await obterConfiguracoes()
        const recursos = Array.isArray(st?.recursos) ? st.recursos : []
        return {
          modo: 'crm',
          conectado: true,
          titulo: 'CRM local (TXT)',
          descricao: `Conectado ao CRM local (TXT) · ${base}`,
          url: base,
          podePublicar: recursos.includes('publicar'),
          ultimaPublicacao: config.ultimaPublicacao,
        }
      } catch (e) {
        return falha(e instanceof Error ? e.message : mensagemSemConexao(base))
      }
    },

    async listarClassificacoes(): Promise<Classificacao[]> {
      const dados = await req<{ categorias?: Classificacao[] }>('/api/classificacoes')
      return dados?.categorias ?? []
    },

    async adicionarSubcategoria(categoria, subcategoria) {
      const dados = await req<{ categorias?: Classificacao[] }>('/api/classificacoes', {
        metodo: 'POST',
        corpo: { categoria, subcategoria },
      })
      return dados?.categorias ?? []
    },

    async listarProdutos() {
      const [produtos, config] = await Promise.all([
        listarProdutosCrm(),
        obterConfiguracoes().catch(() => null),
      ])
      const lista = produtos.map(paraGestao)
      // demonstrativos aparecem (somente leitura) quando a vitrine também os exibe
      if (config?.mostrarDemonstrativos !== false) {
        for (const p of PRODUCTS) lista.push({ ...demoParaGestao(p), editavel: false })
      }
      return lista
    },

    async criarProduto(input) {
      return produtoDaResposta(await req('/api/produtos', { metodo: 'POST', corpo: corpoProduto(input) }))
    },

    async atualizarProduto(id, input) {
      const n = idProdutoCrm(id)
      const corpo = corpoProduto(input)
      // o PUT exige os campos legados: completa com o valor atual quando a edição é parcial
      const legados: Array<keyof ProdutoInput> = ['nome', 'categoria', 'subcategoria', 'preco', 'estoque']
      if (legados.some((k) => corpo[k] === undefined)) {
        const atual = (await listarProdutosCrm()).find((p) => p.id === n)
        if (!atual) throw new ErroGestao('Produto não encontrado.', 404)
        for (const k of legados) if (corpo[k] === undefined) corpo[k] = atual[k as keyof ProdutoCRM]
      }
      return produtoDaResposta(await req(`/api/produtos/${n}`, { metodo: 'PUT', corpo }))
    },

    async excluirProduto(id) {
      await req(`/api/produtos/${idProdutoCrm(id)}`, { metodo: 'DELETE' })
    },

    async enviarImagem(id, arquivo) {
      const n = idProdutoCrm(id)
      return produtoDaResposta(
        await req(`/api/produtos/${n}/imagens`, { metodo: 'POST', binario: arquivo, timeoutMs: 30000 }),
      )
    },

    async removerImagem(id, arquivo) {
      const n = idProdutoCrm(id)
      return produtoDaResposta(
        await req(`/api/produtos/${n}/imagens/${encodeURIComponent(arquivo)}`, { metodo: 'DELETE' }),
      )
    },

    async listarClientes() {
      const dados = await req<{ clientes?: ClienteCRM[] }>('/api/clientes')
      return (dados?.clientes ?? []).map(clienteDoCrm)
    },

    async criarCliente(input: ClienteInput) {
      return clienteDoCrm(await req<ClienteCRM>('/api/clientes', { metodo: 'POST', corpo: input }))
    },

    async atualizarCliente(id, input) {
      const n = idNumerico(id, 'Cliente')
      return clienteDoCrm(await req<ClienteCRM>(`/api/clientes/${n}`, { metodo: 'PUT', corpo: input }))
    },

    async excluirCliente(id) {
      await req(`/api/clientes/${idNumerico(id, 'Cliente')}`, { metodo: 'DELETE' })
    },

    async listarVendas() {
      const dados = await req<{ vendas?: VendaCRM[] }>('/api/vendas')
      return (dados?.vendas ?? []).map(vendaDoCrm)
    },

    async registrarVenda(input: VendaInput) {
      const corpo = {
        data: input.data || undefined,
        clienteId: input.clienteId ? idNumerico(input.clienteId, 'Cliente') : null,
        cliente: input.clienteId ? undefined : input.cliente,
        canal: input.canal,
        pagamento: input.pagamento,
        desconto: input.desconto,
        frete: input.frete,
        observacao: input.observacao,
        pedidoSite: input.pedidoSite || undefined,
        itens: input.itens.map((i) => {
          const demo = DEMOS_POR_ID.get(i.produtoId)
          const gDemo = demo ? demoParaGestao(demo) : null
          return {
            produtoId: produtoIdParaCrm(i.produtoId),
            quantidade: i.quantidade,
            precoUnitario: i.precoUnitario,
            // itens avulsos (demonstrativos) exigem nome no CRM
            produtoNome: i.produtoNome ?? gDemo?.nome,
            categoria: i.categoria ?? gDemo?.categoria,
            tamanho: i.tamanho,
            cor: i.cor,
          }
        }),
      }
      return vendaDoCrm(await req<VendaCRM>('/api/vendas', { metodo: 'POST', corpo }))
    },

    async cancelarVenda(id) {
      const n = idNumerico(id, 'Venda')
      return vendaDoCrm(await req<VendaCRM>(`/api/vendas/${n}/cancelar`, { metodo: 'POST' }))
    },

    obterConfiguracoes,

    async salvarConfiguracoes(c) {
      const corpo: Record<string, unknown> = {}
      if (c.mostrarDemonstrativos !== undefined) corpo.mostrarDemonstrativos = c.mostrarDemonstrativos
      if (c.estoqueMinimo !== undefined) corpo.estoqueMinimo = c.estoqueMinimo
      return configuracoesDoCrm(await req('/api/configuracoes', { metodo: 'PUT', corpo }))
    },

    async publicarCatalogo(): Promise<ResultadoPublicacao> {
      const r = await req<Record<string, unknown>>('/api/publicar', { metodo: 'POST', timeoutMs: 60000 })
      return {
        arquivo: str(r?.arquivo),
        produtos: num(r?.produtos),
        imagens: num(r?.imagens),
        geradoEm: str(r?.geradoEm),
        avisos: Array.isArray(r?.avisos) ? r.avisos.map(str).filter(Boolean) : [],
      }
    },
  }
}
