import { normalizarCatalogoPublico, normalizarProdutoCrm } from '@/catalog/mapper'
import { agoraLocalISO } from './format'
import { CONFIG_SUPABASE, cabecalhosSupabase } from './supabaseConfig'
import { ErroGestao, type CatalogoPublico, type ProdutoCRM } from './types'

/**
 * Chamadas leves ao Supabase para a VITRINE (catálogo + checkout), com `fetch` puro:
 * a biblioteca @supabase/supabase-js não entra no bundle principal do site.
 * Roda sempre como visitante (anon): a RLS do banco só deixa ler produtos ativos e a coluna
 * pública de configurações, e chamar a RPC do checkout.
 */

export const TIMEOUT_SUPABASE_MS = 8000
/** Limite de linhas por resposta da API do Supabase (PostgREST max-rows padrão). */
export const PAGINA_SUPABASE = 1000

export const MENSAGEM_SEM_CONEXAO_NUVEM = 'Não foi possível falar com o banco na nuvem. Verifique sua internet.'
export const MENSAGEM_NUVEM_NAO_CONFIGURADA = 'O banco na nuvem não está configurado neste site.'

/** Colunas lidas da view vw_produtos (vitrine e gestão usam as mesmas). */
export const COLUNAS_VW_PRODUTOS_BASE =
  'id,nome,slug,categoria,subcategoria,preco,preco_promo,estoque,marca,descricao,ativo,destaque,novidade,' +
  'genero,tamanhos,cores,imagens,cadastrado_em,atualizado_em'
/** + grade de cores × tamanhos (migração 20261209000000_variacoes.sql) + selo manual (Fase 4). */
export const COLUNAS_VW_PRODUTOS = `${COLUNAS_VW_PRODUTOS_BASE},grade,selo_ultimas`

/**
 * As colunas `grade` e `selo_ultimas` só existem depois das migrações das Fases 3 e 4. Se o site for
 * publicado antes delas, a consulta falha com 42703 (coluna inexistente): aí o site passa a ler sem
 * a coluna que falta, em vez de ficar sem catálogo.
 */
let gradeIndisponivel = false
let seloIndisponivel = false
export const colunasVwProdutos = (): string =>
  COLUNAS_VW_PRODUTOS_BASE + (gradeIndisponivel ? '' : ',grade') + (seloIndisponivel ? '' : ',selo_ultimas')
export function ehColunaGradeInexistente(erro: unknown): boolean {
  const r = erro && typeof erro === 'object' ? (erro as Record<string, unknown>) : {}
  const msg = typeof r.message === 'string' ? r.message : ''
  if (r.code !== '42703') return false
  if (/selo_ultimas/.test(msg) && !seloIndisponivel) {
    seloIndisponivel = true
    return true
  }
  if (/grade/.test(msg) && !gradeIndisponivel) {
    gradeIndisponivel = true
    return true
  }
  return false
}

/** timestamptz do banco → 'YYYY-MM-DDTHH:MM:SS' no fuso local (mesmo formato do CRM). */
export function dataHoraLocal(valor: unknown): string {
  if (typeof valor !== 'string' || !valor) return ''
  const d = new Date(valor)
  return Number.isNaN(d.getTime()) ? valor : agoraLocalISO(d)
}

/** Linha da vw_produtos → ProdutoCRM (imagens = caminhos no bucket, ex.: '12/12_abc.jpg'). */
export function linhaParaProdutoCrm(linha: unknown): ProdutoCRM | null {
  if (!linha || typeof linha !== 'object') return null
  const r = linha as Record<string, unknown>
  return normalizarProdutoCrm({
    id: r.id,
    nome: r.nome,
    categoria: r.categoria,
    subcategoria: r.subcategoria,
    preco: r.preco == null ? 0 : Number(r.preco),
    precoPromo: r.preco_promo == null ? null : Number(r.preco_promo),
    estoque: r.estoque,
    imagens: Array.isArray(r.imagens) ? r.imagens : [],
    cadastradoEm: dataHoraLocal(r.cadastrado_em),
    atualizadoEm: dataHoraLocal(r.atualizado_em) || dataHoraLocal(r.cadastrado_em),
    marca: r.marca,
    descricao: r.descricao,
    ativo: r.ativo,
    destaque: r.destaque,
    novidade: r.novidade,
    seloUltimas: r.selo_ultimas === true,
    genero: r.genero,
    tamanhos: Array.isArray(r.tamanhos) ? r.tamanhos : [],
    cores: Array.isArray(r.cores) ? r.cores : [],
    slug: r.slug,
    ...(Array.isArray(r.grade) ? { grade: r.grade } : {}),
  })
}

interface OpcoesRest {
  metodo?: 'GET' | 'POST'
  corpo?: unknown
  timeoutMs?: number
}

/** fetch com timeout (AbortController) e cabeçalhos públicos. Falha de rede → ErroGestao amigável. */
async function requisitarRest(caminho: string, opcoes: OpcoesRest = {}): Promise<Response> {
  if (!CONFIG_SUPABASE) throw new ErroGestao(MENSAGEM_NUVEM_NAO_CONFIGURADA, 0)
  const { metodo = 'GET', corpo, timeoutMs = TIMEOUT_SUPABASE_MS } = opcoes
  const headers: Record<string, string> = { ...cabecalhosSupabase(), Accept: 'application/json' }
  if (corpo !== undefined) headers['Content-Type'] = 'application/json'

  const controle = new AbortController()
  const timer = window.setTimeout(() => controle.abort(), timeoutMs)
  try {
    return await fetch(`${CONFIG_SUPABASE.url}${caminho}`, {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      signal: controle.signal,
    })
  } catch {
    throw new ErroGestao(MENSAGEM_SEM_CONEXAO_NUVEM, 0)
  } finally {
    window.clearTimeout(timer)
  }
}

/** Lê o corpo JSON (ou null). Falha ao ler o corpo (conexão caiu no meio) → mensagem de rede. */
async function lerJson(resposta: Response): Promise<unknown> {
  let texto: string
  try {
    texto = await resposta.text()
  } catch {
    throw new ErroGestao(MENSAGEM_SEM_CONEXAO_NUVEM, 0)
  }
  if (!texto) return null
  try {
    return JSON.parse(texto) as unknown
  } catch {
    return null
  }
}

/** Erro do PostgREST: { code, message, details, hint }. */
function erroPostgrest(dados: unknown): { code: string; message: string } {
  const r = dados && typeof dados === 'object' ? (dados as Record<string, unknown>) : {}
  return {
    code: typeof r.code === 'string' ? r.code : '',
    message: typeof r.message === 'string' ? r.message : '',
  }
}

class ErroColunaGrade extends Error {}

async function getJson(caminho: string): Promise<unknown> {
  const resposta = await requisitarRest(caminho)
  const dados = await lerJson(resposta)
  if (!resposta.ok) {
    if (ehColunaGradeInexistente(dados)) throw new ErroColunaGrade()
    const { code, message } = erroPostgrest(dados)
    // mensagens 'PTxxx' são as amigáveis escritas no banco; o resto é técnico
    throw new ErroGestao(
      /^PT\d{3}$/.test(code) && message ? message : `O banco na nuvem respondeu com erro (${resposta.status}).`,
      resposta.status,
    )
  }
  return dados
}

/* ───────────── Catálogo da vitrine ───────────── */

async function buscarLinhasProdutos(): Promise<unknown[]> {
  const todas: unknown[] = []
  // pagina de 1000 em 1000 até vir uma página incompleta (limite de segurança: 100 mil produtos)
  for (let offset = 0; offset < 100 * PAGINA_SUPABASE; offset += PAGINA_SUPABASE) {
    const url = () =>
      `/rest/v1/vw_produtos?select=${colunasVwProdutos()}&ativo=is.true&order=id.asc` +
      `&limit=${PAGINA_SUPABASE}&offset=${offset}`
    let dados: unknown
    for (let tentativa = 0; ; tentativa++) {
      try {
        dados = await getJson(url())
        break
      } catch (e) {
        // de novo, já sem a coluna que falta (até 2: grade e selo_ultimas)
        if (!(e instanceof ErroColunaGrade) || tentativa >= 2) throw e
      }
    }
    const lote = Array.isArray(dados) ? dados : []
    todas.push(...lote)
    if (lote.length < PAGINA_SUPABASE) break
  }
  return todas
}

async function buscarMostrarDemonstrativos(): Promise<boolean> {
  // o visitante só pode ler ESTA coluna (e o id) de configuracoes
  const dados = await getJson('/rest/v1/configuracoes?select=mostrar_demonstrativos&id=is.true')
  const linha = Array.isArray(dados) ? (dados[0] as Record<string, unknown> | undefined) : undefined
  return linha?.mostrar_demonstrativos === true
}

/**
 * Catálogo público lido direto do banco (só produtos ativos), no mesmo formato do catalogo.json.
 * Lança ErroGestao em falha (o loader mantém o último catálogo carregado).
 */
export async function buscarCatalogoSupabase(): Promise<CatalogoPublico> {
  const [linhas, mostrarDemonstrativos] = await Promise.all([
    buscarLinhasProdutos(),
    // loja real: sem a configuração (ou com erro), os produtos de exemplo NÃO aparecem
    buscarMostrarDemonstrativos().catch(() => false),
  ])
  const produtos = linhas.map(linhaParaProdutoCrm).filter((p): p is ProdutoCRM => p !== null)
  return normalizarCatalogoPublico({
    versao: 1,
    geradoEm: null,
    configuracoes: { mostrarDemonstrativos },
    produtos,
  })
}

/* ───────────── Checkout ───────────── */

export interface PedidoSiteSupabase {
  pedidoSite: string
  cliente: { nome: string; email: string; telefone: string }
  /** cupom de desconto (o banco valida e calcula; migração 20261211000000) */
  cupom?: string
  itens: Array<{
    produtoId: string
    quantidade: number
    precoUnitario: number
    produtoNome: string
    categoria: string
    tamanho: string
    cor: string
  }>
}

/**
 * Registra o pedido do checkout pela RPC pública `registrar_pedido_site` (anon).
 * O banco define preço, frete, data, canal e pagamento; é idempotente pelo número do pedido e
 * recusa estoque insuficiente (409). Lança ErroGestao com mensagem pronta para o cliente.
 */
export async function registrarPedidoSiteSupabase(
  p: PedidoSiteSupabase,
  opcoes: { timeoutMs?: number } = {},
): Promise<{ ok: true; repetido: boolean }> {
  const resposta = await requisitarRest('/rest/v1/rpc/registrar_pedido_site', {
    metodo: 'POST',
    corpo: { p_pedido: p },
    timeoutMs: opcoes.timeoutMs ?? TIMEOUT_SUPABASE_MS,
  })
  const dados = await lerJson(resposta)
  if (!resposta.ok) {
    const { code, message } = erroPostgrest(dados)
    // só as mensagens escritas no banco (códigos PTxxx) são exibidas; erros técnicos ficam genéricos
    const amigavel = /^PT\d{3}$/.test(code) ? message : ''
    throw new ErroGestao(amigavel || 'Não foi possível registrar o pedido.', resposta.status)
  }
  const r = dados && typeof dados === 'object' ? (dados as Record<string, unknown>) : {}
  return { ok: true, repetido: r.repetido === true }
}

/* ───────────── Cupom de desconto ───────────── */

export interface CupomValidado {
  codigo: string
  descricao: string
  tipo: 'percentual' | 'valor'
  /** percentual: % ; valor: reais */
  valor: number
  valorMinimo: number
  /** desconto calculado pelo banco sobre o subtotal enviado */
  desconto: number
}

/**
 * Consulta um cupom pela RPC pública `validar_cupom` (anon). Só mostra o desconto na sacola: no
 * pedido o banco valida de novo e recalcula sobre os preços dele. Lança ErroGestao com a mensagem
 * pronta (cupom inexistente, expirado, esgotado, compra mínima...).
 */
export async function validarCupomSupabase(codigo: string, subtotal: number): Promise<CupomValidado> {
  const resposta = await requisitarRest('/rest/v1/rpc/validar_cupom', {
    metodo: 'POST',
    corpo: { p_codigo: codigo, p_subtotal: Math.max(0, Math.round(subtotal * 100) / 100) },
  })
  const dados = await lerJson(resposta)
  if (!resposta.ok) {
    const { code, message } = erroPostgrest(dados)
    if (code === 'PGRST202') throw new ErroGestao('Cupons ainda não estão disponíveis.', resposta.status)
    const amigavel = /^PT\d{3}$/.test(code) ? message : ''
    throw new ErroGestao(amigavel || 'Não foi possível verificar o cupom.', resposta.status)
  }
  const r = dados && typeof dados === 'object' ? (dados as Record<string, unknown>) : {}
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
  return {
    codigo: String(r.codigo ?? codigo),
    descricao: String(r.descricao ?? ''),
    tipo: r.tipo === 'valor' ? 'valor' : 'percentual',
    valor: n(r.valor),
    valorMinimo: n(r.valorMinimo),
    desconto: n(r.desconto),
  }
}
