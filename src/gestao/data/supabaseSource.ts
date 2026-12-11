import type { SupabaseClient } from '@supabase/supabase-js'
import { demoParaGestao, produtoCrmParaGestao } from '@/catalog/mapper'
import { PRODUCTS } from '@/data/products'
import { clienteDoCrm, produtoIdParaCrm, vendaDoCrm } from './crmSource'
import { CONFIG_SUPABASE, BUCKET_PRODUTOS, hostSupabase, urlImagemSupabase } from './supabaseConfig'
import { MENSAGEM_SESSAO_NUVEM, obterCliente, traduzirErroSupabase } from './supabaseClient'
import {
  colunasVwProdutos,
  dataHoraLocal,
  ehColunaGradeInexistente,
  linhaParaProdutoCrm,
  PAGINA_SUPABASE,
} from './supabaseRest'
import {
  ErroGestao,
  type Classificacao,
  type Cliente,
  type ClienteCRM,
  type ClienteInput,
  type Configuracoes,
  type Cupom,
  type CupomInput,
  type FormaReembolso,
  type GestaoDataSource,
  type GradeCorInput,
  type ItemDevolvido,
  type Pagamento,
  type ProdutoGestao,
  type ProdutoInput,
  type ResultadoTroca,
  type StatusFonte,
  type TrocaDevolucao,
  type TrocaInput,
  type Vale,
  type VendaCRM,
  type VendaInput,
  type VendaItemCRM,
} from './types'

/**
 * Fonte "supabase" (banco na nuvem): mesma interface das fontes crm/local, falando com o
 * PostgreSQL do Supabase pela biblioteca oficial (tabelas com RLS, RPCs de venda e Storage).
 * Só administradores logados conseguem ler/gravar os dados privados — a RLS do banco garante.
 * Mensagens de erro iguais às do CRM (servidor.js) sempre que existem.
 */

const MENSAGEM_DEMO =
  'Produtos de exemplo são somente leitura. Cadastre o produto para editá-lo.'
const LIMITE_IMAGEM_BYTES = 15 * 1024 * 1024
const MAX_IMAGENS = 40

const DEMOS_POR_ID = new Map(PRODUCTS.map((p) => [p.id, p]))

/* ───────────── Utilitários ───────────── */

/** Resposta de uma consulta (PostgREST/Storage): lança ErroGestao traduzido quando há erro. */
function exigir<T>(
  r: { data: unknown; error: unknown },
  mensagens?: Record<string, [string, number]>,
): T {
  if (r.error) throw traduzirErroSupabase(r.error, mensagens)
  return r.data as T
}

/** Executa uma chamada do cliente traduzindo também exceções (rede, biblioteca). */
async function executar<T>(
  chamada: () => PromiseLike<{ data: unknown; error: unknown }>,
  mensagens?: Record<string, [string, number]>,
): Promise<T> {
  let r: { data: unknown; error: unknown }
  try {
    r = await chamada()
  } catch (e) {
    throw traduzirErroSupabase(e, mensagens)
  }
  return exigir<T>(r, mensagens)
}

/**
 * Consulta à vw_produtos que tenta com a coluna `grade` e, se a migração de variações ainda não
 * foi aplicada (42703), repete sem ela.
 */
async function comFallbackGrade<T>(
  consulta: (colunas: string) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<{ data: unknown; error: unknown }> {
  let r = await consulta(colunasVwProdutos())
  // até 2 colunas novas podem faltar (grade, selo_ultimas): tenta de novo sem cada uma
  for (let i = 0; i < 2 && r.error && ehColunaGradeInexistente(r.error); i++) r = await consulta(colunasVwProdutos())
  return r as { data: T; error: unknown }
}

/**
 * Lê TODAS as linhas de uma consulta em páginas de 1000 (limite da API do Supabase).
 * `consulta(de, ate)` deve montar a consulta do zero (com ordenação estável) e aplicar `.range(de, ate)`.
 */
async function paginar<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const todas: T[] = []
  for (let de = 0; de < 1000 * PAGINA_SUPABASE; de += PAGINA_SUPABASE) {
    let r: { data: unknown; error: unknown }
    try {
      r = await consulta(de, de + PAGINA_SUPABASE - 1)
    } catch (e) {
      throw traduzirErroSupabase(e)
    }
    if (r.error) {
      // faixa além do fim (PGRST103) = acabou
      const codigo = (r.error as { code?: unknown }).code
      if (codigo === 'PGRST103') break
      throw traduzirErroSupabase(r.error)
    }
    const lote = (Array.isArray(r.data) ? r.data : []) as T[]
    todas.push(...lote)
    if (lote.length < PAGINA_SUPABASE) break
  }
  return todas
}

/** Texto limpo como o limparTexto() do CRM: '|' vira '/', quebras/tabs e espaços repetidos viram 1 espaço. */
function limparTexto(v: unknown): string {
  return String(v ?? '')
    .replace(/\|/g, '/')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Igual ao textoCampo() do CRM: limpa e valida o tamanho máximo. */
function textoCampo(v: unknown, max: number, rotulo: string): string {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') {
    throw new ErroGestao(`${rotulo}: valor inválido.`, 400)
  }
  const s = limparTexto(v)
  if (s.length > max) throw new ErroGestao(`${rotulo}: máximo de ${max} caracteres.`, 400)
  return s
}

const mesmoNome = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

const arred2 = (n: number): number => Math.round(n * 100) / 100

/** 'crm-12' (ou '12') → 12. Demonstrativos e outros ids → somente leitura. */
function idProduto(id: string): number {
  const m = /^(?:crm-)?(\d{1,15})$/.exec(String(id ?? '').trim())
  if (!m) throw new ErroGestao(MENSAGEM_DEMO, 400)
  return Number(m[1])
}

function idNumerico(id: string, oQue: 'Cliente' | 'Venda' | 'Cupom'): number {
  const m = /^(\d{1,15})$/.exec(String(id ?? '').trim())
  if (!m) throw new ErroGestao(`${oQue} não encontrad${oQue === 'Venda' ? 'a' : 'o'}.`, 404)
  return Number(m[1])
}

/* ───────────── Linhas do banco ───────────── */

interface LinhaCategoria {
  id: number
  nome: string
  ordem: number
}
interface LinhaSubcategoria {
  id: number
  categoria_id: number
  nome: string
  ordem: number
}
interface LinhaCliente {
  id: number
  nome: string
  email: string | null
  telefone: string
  cidade: string
  uf: string
  observacao: string
  cadastrado_em: string
  atualizado_em: string
}
interface LinhaVendaItem {
  item: number
  produto_codigo: string
  produto_nome: string
  categoria: string
  quantidade: number
  preco_unitario: number | string
  total: number | string
  tamanho: string
  cor: string
  qtd_devolvida?: number
}
interface LinhaVenda {
  id: number
  data: string
  cliente_id: number | null
  cliente_nome: string
  canal: string
  pagamento: string
  status: string
  subtotal: number | string
  desconto: number | string
  frete: number | string
  total: number | string
  pedido_site: string | null
  observacao: string
  criado_em: string
  atualizado_em: string
  venda_itens: LinhaVendaItem[] | null
  recebimento_previsto?: string | null
  recebido?: boolean
  valor_devolvido?: number | string
  troca_origem_id?: number | null
  credito_troca?: number | string
  cupom_codigo?: string | null
}
interface LinhaTroca {
  id: number
  tipo: string
  data: string
  venda_id: number
  venda_nova_id: number | null
  cliente_nome: string
  valor_devolvido: number | string
  valor_novo: number | string
  diferenca: number | string
  resolucao: string
  forma_reembolso?: string | null
  vale_id: number | null
  itens: unknown
  motivo: string
  criado_em: string
}
interface LinhaVale {
  id: number
  codigo: string
  tipo: string
  valor: number | string
  status: string
  cliente_nome: string
  venda_origem_id: number | null
  observacao: string
  usado_em: string | null
  criado_em: string
}
interface LinhaConfiguracoes {
  mostrar_demonstrativos: boolean
  estoque_minimo: number
  ultima_publicacao: string | null
}

const COLUNAS_CLIENTE = 'id,nome,email,telefone,cidade,uf,observacao,cadastrado_em,atualizado_em'
const COLUNAS_VENDA_BASE =
  'id,data,cliente_id,cliente_nome,canal,pagamento,status,subtotal,desconto,frete,total,pedido_site,' +
  'observacao,criado_em,atualizado_em,' +
  'venda_itens(item,produto_codigo,produto_nome,categoria,quantidade,preco_unitario,total,tamanho,cor)'
/** + crediário, recebimento, devoluções e trocas (migração 20261210000000_fase4_vendas_trocas.sql). */
const COLUNAS_VENDA =
  'id,data,cliente_id,cliente_nome,canal,pagamento,status,subtotal,desconto,frete,total,pedido_site,' +
  'observacao,criado_em,atualizado_em,recebimento_previsto,recebido,valor_devolvido,troca_origem_id,credito_troca,' +
  'venda_itens(item,produto_codigo,produto_nome,categoria,quantidade,preco_unitario,total,tamanho,cor,qtd_devolvida)'
/** + cupom de desconto (migração 20261211000000_cupons_reembolso_troca.sql). */
const COLUNAS_VENDA_CUPOM = COLUNAS_VENDA.replace(',credito_troca,', ',credito_troca,cupom_codigo,')
const COLUNAS_CUPOM = 'id,codigo,descricao,tipo,valor,valor_minimo,inicio,fim,limite_usos,usos,ativo,criado_em'
const MENSAGEM_SEM_CUPONS = 'O banco na nuvem ainda não tem cupons (falta aplicar a migração dos cupons).'
const COLUNAS_TROCA =
  'id,tipo,data,venda_id,venda_nova_id,cliente_nome,valor_devolvido,valor_novo,diferenca,resolucao,vale_id,itens,motivo,criado_em'
const COLUNAS_VALE = 'id,codigo,tipo,valor,status,cliente_nome,venda_origem_id,observacao,usado_em,criado_em'
const MENSAGEM_SEM_FASE4 =
  'O banco na nuvem ainda não tem trocas e devoluções (falta aplicar a migração da Fase 4).'
const COLUNAS_CONFIG = 'mostrar_demonstrativos,estoque_minimo,ultima_publicacao'

const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function clienteDaLinha(l: LinhaCliente): Cliente {
  const c: ClienteCRM = {
    id: l.id,
    nome: l.nome ?? '',
    email: l.email ?? '',
    telefone: l.telefone ?? '',
    cidade: l.cidade ?? '',
    uf: l.uf ?? '',
    observacao: l.observacao ?? '',
    cadastradoEm: dataHoraLocal(l.cadastrado_em),
    atualizadoEm: dataHoraLocal(l.atualizado_em),
  }
  return clienteDoCrm(c)
}

function vendaCrmDaLinha(l: LinhaVenda): VendaCRM {
  const itens: VendaItemCRM[] = (Array.isArray(l.venda_itens) ? l.venda_itens : [])
    .map((i) => ({
      item: num(i.item),
      produtoId: String(i.produto_codigo ?? ''),
      produtoNome: i.produto_nome ?? '',
      categoria: i.categoria ?? '',
      quantidade: num(i.quantidade),
      precoUnitario: num(i.preco_unitario),
      total: num(i.total),
      tamanho: i.tamanho ?? '',
      cor: i.cor ?? '',
      qtdDevolvida: num(i.qtd_devolvida),
    }))
    .sort((a, b) => a.item - b.item)
  return {
    id: l.id,
    data: String(l.data ?? '').slice(0, 10),
    clienteId: l.cliente_id == null ? null : num(l.cliente_id),
    clienteNome: l.cliente_nome ?? '',
    canal: l.canal as VendaCRM['canal'],
    pagamento: l.pagamento as VendaCRM['pagamento'],
    status: l.status === 'cancelada' ? 'cancelada' : 'concluida',
    subtotal: num(l.subtotal),
    desconto: num(l.desconto),
    frete: num(l.frete),
    total: num(l.total),
    pedidoSite: l.pedido_site ?? '',
    observacao: l.observacao ?? '',
    criadoEm: dataHoraLocal(l.criado_em),
    atualizadoEm: dataHoraLocal(l.atualizado_em),
    itens,
    recebimentoPrevisto: l.recebimento_previsto ? String(l.recebimento_previsto).slice(0, 10) : null,
    recebido: l.recebido !== false,
    valorDevolvido: num(l.valor_devolvido),
    trocaOrigemId: l.troca_origem_id == null ? null : num(l.troca_origem_id),
    creditoTroca: num(l.credito_troca),
    cupom: l.cupom_codigo ?? null,
  }
}

const TIPOS_RESOLUCAO = ['reembolso', 'vale_presente', 'desconto', 'pagamento_pendente', 'pago', 'sem_diferenca'] as const

function itensDevolvidos(bruto: unknown): ItemDevolvido[] {
  return (Array.isArray(bruto) ? bruto : [])
    .filter((i): i is Record<string, unknown> => !!i && typeof i === 'object')
    .map((i) => ({
      item: num(i.item),
      produtoId: produtoIdDoCodigo(String(i.produtoId ?? '')),
      produtoNome: String(i.produtoNome ?? ''),
      quantidade: num(i.quantidade),
      precoUnitario: num(i.precoUnitario),
      total: num(i.total),
      tamanho: String(i.tamanho ?? ''),
      cor: String(i.cor ?? ''),
    }))
}

/** '12' → 'crm-12' (mesmo id do ProdutoGestao); códigos avulsos ficam como estão. */
const produtoIdDoCodigo = (c: string): string => (/^\d+$/.test(c) ? `crm-${c}` : c)

const FORMAS_REEMBOLSO = ['pix', 'dinheiro', 'credito', 'debito', 'outro'] as const

function trocaDaLinha(l: LinhaTroca): TrocaDevolucao {
  const resolucao = (TIPOS_RESOLUCAO as readonly string[]).includes(l.resolucao)
    ? (l.resolucao as TrocaDevolucao['resolucao'])
    : 'reembolso'
  return {
    id: String(l.id),
    tipo: l.tipo === 'troca' ? 'troca' : 'devolucao',
    data: String(l.data ?? '').slice(0, 10),
    vendaId: String(l.venda_id),
    vendaNovaId: l.venda_nova_id == null ? null : String(l.venda_nova_id),
    clienteNome: l.cliente_nome ?? '',
    valorDevolvido: num(l.valor_devolvido),
    valorNovo: num(l.valor_novo),
    diferenca: num(l.diferenca),
    resolucao,
    formaReembolso: (FORMAS_REEMBOLSO as readonly string[]).includes(l.forma_reembolso ?? '')
      ? (l.forma_reembolso as FormaReembolso)
      : null,
    valeId: l.vale_id == null ? null : String(l.vale_id),
    itens: itensDevolvidos(l.itens),
    motivo: l.motivo ?? '',
    criadoEm: dataHoraLocal(l.criado_em),
  }
}

interface LinhaCupom {
  id: number
  codigo: string
  descricao: string | null
  tipo: string
  valor: number | string
  valor_minimo: number | string
  inicio: string | null
  fim: string | null
  limite_usos: number | null
  usos: number
  ativo: boolean
  criado_em: string
}

function cupomDaLinha(l: LinhaCupom): Cupom {
  return {
    id: String(l.id),
    codigo: l.codigo,
    descricao: l.descricao ?? '',
    tipo: l.tipo === 'valor' ? 'valor' : 'percentual',
    valor: num(l.valor),
    valorMinimo: num(l.valor_minimo),
    inicio: l.inicio ? String(l.inicio).slice(0, 10) : null,
    fim: l.fim ? String(l.fim).slice(0, 10) : null,
    limiteUsos: l.limite_usos == null ? null : Number(l.limite_usos),
    usos: Number(l.usos) || 0,
    ativo: l.ativo !== false,
    criadoEm: dataHoraLocal(l.criado_em),
  }
}

function valeDaLinha(l: LinhaVale): Vale {
  return {
    id: String(l.id),
    codigo: l.codigo,
    tipo: l.tipo === 'desconto' ? 'desconto' : 'vale_presente',
    valor: num(l.valor),
    status: l.status === 'usado' || l.status === 'cancelado' ? l.status : 'ativo',
    clienteNome: l.cliente_nome ?? '',
    vendaOrigemId: l.venda_origem_id == null ? null : String(l.venda_origem_id),
    observacao: l.observacao ?? '',
    usadoEm: l.usado_em ? dataHoraLocal(l.usado_em) : null,
    criadoEm: dataHoraLocal(l.criado_em),
  }
}

/** Mensagem traduzida de coluna/tabela inexistente (banco sem a migração da Fase 4). */
const ERRO_ESTRUTURA_ANTIGA = /does not exist|could not find|não existe/i

/** Tabela/coluna da Fase 4 inexistente (migração ainda não aplicada)? */
const semFase4 = (erro: unknown): boolean => {
  const c = erro && typeof erro === 'object' ? (erro as { code?: unknown }).code : undefined
  return c === '42703' || c === '42P01' || c === 'PGRST200' || c === 'PGRST202' || c === 'PGRST205'
}

function configuracoesDaLinha(l: LinhaConfiguracoes | null): Configuracoes {
  const minimo = Number(l?.estoque_minimo)
  return {
    mostrarDemonstrativos: l?.mostrar_demonstrativos === true,
    estoqueMinimo: Number.isInteger(minimo) && minimo >= 0 ? minimo : 5,
    ultimaPublicacao: l?.ultima_publicacao ? dataHoraLocal(l.ultima_publicacao) : null,
  }
}

const paraGestao = (linha: unknown): ProdutoGestao | null => {
  const p = linhaParaProdutoCrm(linha)
  return p ? produtoCrmParaGestao(p, urlImagemSupabase, 'nuvem') : null
}

/* ───────────── Imagens ───────────── */

/** Tipo real da imagem pelos primeiros bytes (não confia na extensão nem no type do Blob). */
function detectarImagem(b: Uint8Array): { ext: string; mime: string } | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' }
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' }
  }
  if (b.length >= 3 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { ext: 'gif', mime: 'image/gif' }
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 // WEBP
  ) {
    return { ext: 'webp', mime: 'image/webp' }
  }
  return null
}

function sufixoAleatorio(): string {
  const alfabeto = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = new Uint8Array(4)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (x) => alfabeto[x % alfabeto.length]).join('')
}

/** Remove objetos do bucket sem lançar (só avisa no console). */
async function removerDoStorage(sb: SupabaseClient, caminhos: string[]): Promise<void> {
  if (!caminhos.length) return
  try {
    const { error } = await sb.storage.from(BUCKET_PRODUTOS).remove(caminhos)
    if (error) console.warn('[ROSNER] Não foi possível apagar imagens do Storage:', caminhos, error.message)
  } catch (e) {
    console.warn('[ROSNER] Não foi possível apagar imagens do Storage:', caminhos, e)
  }
}

/* ───────────── Fonte ───────────── */

export function criarSupabaseSource(): GestaoDataSource {
  /* ---------- classificações ---------- */

  async function lerClassificacoesBrutas(): Promise<{ cats: LinhaCategoria[]; subs: LinhaSubcategoria[] }> {
    const sb = await obterCliente()
    const [cats, subs] = await Promise.all([
      paginar<LinhaCategoria>((de, ate) =>
        sb.from('categorias').select('id,nome,ordem').order('ordem').order('id').range(de, ate),
      ),
      paginar<LinhaSubcategoria>((de, ate) =>
        sb.from('subcategorias').select('id,categoria_id,nome,ordem').order('ordem').order('id').range(de, ate),
      ),
    ])
    return { cats, subs }
  }

  async function listarClassificacoes(): Promise<Classificacao[]> {
    const { cats, subs } = await lerClassificacoesBrutas()
    return cats.map((c) => ({
      categoria: c.nome,
      subcategorias: subs.filter((s) => s.categoria_id === c.id).map((s) => s.nome),
    }))
  }

  /**
   * Nome de categoria/subcategoria → ids do banco (sem diferenciar maiúsculas).
   * `subcategoria` undefined = "não informada": mantém `subAtualId` se pertencer à categoria, senão null.
   */
  async function resolverClassificacao(
    categoria: string,
    subcategoria: string | undefined,
    subAtualId: number | null,
  ): Promise<{ categoria_id: number; subcategoria_id: number | null }> {
    const { cats, subs } = await lerClassificacoesBrutas()
    const cat = cats.find((c) => mesmoNome(c.nome, String(categoria ?? '')))
    if (!cat) throw new ErroGestao('Categoria inválida.', 400)
    const daCategoria = subs.filter((s) => s.categoria_id === cat.id)
    if (subcategoria === undefined) {
      const atual = daCategoria.find((s) => s.id === subAtualId)
      return { categoria_id: cat.id, subcategoria_id: atual ? atual.id : null }
    }
    const nomeSub = limparTexto(subcategoria)
    if (!nomeSub) return { categoria_id: cat.id, subcategoria_id: null }
    const sub = daCategoria.find((s) => mesmoNome(s.nome, nomeSub))
    if (!sub) throw new ErroGestao('Subcategoria inválida para esta categoria.', 400)
    return { categoria_id: cat.id, subcategoria_id: sub.id }
  }

  /* ---------- produtos ---------- */

  async function lerProduto(n: number): Promise<ProdutoGestao> {
    const sb = await obterCliente()
    const linha = await executar<unknown>(() =>
      comFallbackGrade((colunas) => sb.from('vw_produtos').select(colunas).eq('id', n).maybeSingle()),
    )
    const produto = linha ? paraGestao(linha) : null
    if (!produto) throw new ErroGestao('Produto não encontrado.', 404)
    return produto
  }

  /** Colunas simples de produtos (sem categoria/subcategoria), validadas como no CRM. */
  function colunasProduto(input: Partial<ProdutoInput>, criando: boolean): Record<string, unknown> {
    const col: Record<string, unknown> = {}
    if (criando || input.nome !== undefined) {
      const nome = textoCampo(input.nome, 120, 'Nome do produto')
      if (!nome) throw new ErroGestao('Informe o nome do produto.', 400)
      col.nome = nome
    }
    if (criando || input.preco !== undefined) {
      const preco = Number(input.preco)
      if ((input.preco as unknown) === null || !Number.isFinite(preco) || preco < 0 || preco > 99999999) {
        throw new ErroGestao('Preço inválido.', 400)
      }
      col.preco = arred2(preco)
    }
    if (criando || input.precoPromo !== undefined) {
      const v = input.precoPromo as unknown
      if (v === null || v === undefined || v === '' || v === 0 || v === '0') col.preco_promo = null
      else {
        const n = Number(v)
        if (!Number.isFinite(n) || n < 0 || n > 99999999) throw new ErroGestao('Preço promocional inválido.', 400)
        // promoção >= preço vira "sem promoção" (o gatilho do banco também garante)
        col.preco_promo = n > 0 ? arred2(n) : null
      }
    }
    if (criando || input.estoque !== undefined) {
      const estoque = Number(input.estoque)
      if (!Number.isInteger(estoque) || estoque < 0 || estoque > 9999999) {
        throw new ErroGestao('Estoque inválido (use número inteiro).', 400)
      }
      col.estoque = estoque
    }
    if (criando || input.marca !== undefined) col.marca = textoCampo(input.marca, 60, 'Marca') || 'ROSNER'
    if (criando || input.descricao !== undefined) {
      // a descrição preserva quebras de linha (só apara as pontas)
      const descricao = String(input.descricao ?? '').replace(/\|/g, '/').trim()
      if (descricao.length > 1000) throw new ErroGestao('Descrição: máximo de 1000 caracteres.', 400)
      col.descricao = descricao
    }
    if (criando || input.ativo !== undefined) col.ativo = input.ativo !== false
    if (criando || input.destaque !== undefined) col.destaque = input.destaque === true
    if (criando || input.novidade !== undefined) col.novidade = input.novidade === true
    // selo manual "Últimas unidades" (coluna da Fase 4): só é enviado quando informado
    if (input.seloUltimas !== undefined) col.selo_ultimas = input.seloUltimas === true
    if (criando || input.genero !== undefined) {
      const genero = String(input.genero ?? 'masculino').trim().toLowerCase()
      if (!['masculino', 'feminino', 'unissex'].includes(genero)) {
        throw new ErroGestao('Gênero inválido (use masculino, feminino ou unissex).', 400)
      }
      col.genero = genero
    }
    for (const [chave, rotulo] of [
      ['tamanhos', 'Tamanhos'],
      ['cores', 'Cores'],
    ] as const) {
      if (!criando && input[chave] === undefined) continue
      const bruto = input[chave] ?? []
      if (!Array.isArray(bruto)) throw new ErroGestao(`${rotulo}: envie uma lista.`, 400)
      const lista: string[] = []
      for (const item of bruto as unknown[]) {
        const s = limparTexto(item).replace(/;/g, ' ').trim()
        if (!s) continue
        if (s.length > 30) throw new ErroGestao(`${rotulo}: cada item pode ter no máximo 30 caracteres.`, 400)
        if (!lista.some((x) => mesmoNome(x, s))) lista.push(s)
      }
      if (lista.length > 30) throw new ErroGestao(`${rotulo}: máximo de 30 itens.`, 400)
      col[chave] = lista
    }
    return col
  }

  async function lerLinhasProdutos(): Promise<unknown[]> {
    const sb = await obterCliente()
    return paginar<unknown>((de, ate) =>
      comFallbackGrade((colunas) => sb.from('vw_produtos').select(colunas).order('id').range(de, ate)),
    )
  }

  /* ---------- configurações ---------- */

  async function obterConfiguracoes(): Promise<Configuracoes> {
    const sb = await obterCliente()
    const linha = await executar<LinhaConfiguracoes | null>(() =>
      sb.from('configuracoes').select(COLUNAS_CONFIG).eq('id', true).maybeSingle(),
    )
    return configuracoesDaLinha(linha)
  }

  /* ---------- clientes ---------- */

  /** Valida ClienteInput como o validarCliente() do CRM. Campos ausentes não são alterados. */
  function colunasCliente(input: Partial<ClienteInput>, criando: boolean): Record<string, unknown> {
    if (!input || typeof input !== 'object') throw new ErroGestao('Dados do cliente inválidos.', 400)
    const col: Record<string, unknown> = {}
    const tem = (k: keyof ClienteInput) => criando || (input[k] !== undefined && input[k] !== null)
    if (tem('nome')) {
      const nome = textoCampo(input.nome, 120, 'Nome do cliente')
      if (!nome) throw new ErroGestao('Informe o nome do cliente.', 400)
      col.nome = nome
    }
    if (tem('email')) {
      const email = textoCampo(input.email, 120, 'E-mail').toLowerCase()
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroGestao('E-mail inválido.', 400)
      col.email = email || null
    }
    if (tem('telefone')) col.telefone = textoCampo(input.telefone, 30, 'Telefone')
    if (tem('cidade')) col.cidade = textoCampo(input.cidade, 60, 'Cidade')
    if (tem('uf')) {
      const uf = textoCampo(input.uf, 2, 'UF').toUpperCase()
      if (uf && !/^[A-Z]{2}$/.test(uf)) throw new ErroGestao('UF inválida (use 2 letras, ex.: SP).', 400)
      col.uf = uf
    }
    if (tem('observacao')) col.observacao = textoCampo(input.observacao, 300, 'Observação')
    return col
  }

  const ERROS_CLIENTE: Record<string, [string, number]> = {
    '23505': ['Já existe um cliente com este e-mail.', 409],
  }

  /* ---------- interface ---------- */

  return {
    modo: 'supabase',

    async status(): Promise<StatusFonte> {
      const host = hostSupabase()
      const base = {
        modo: 'supabase' as const,
        url: CONFIG_SUPABASE?.url,
        podePublicar: false,
        ultimaPublicacao: null,
      }
      try {
        const sb = await obterCliente()
        const admin = await executar<unknown>(() => sb.rpc('is_admin'))
        if (admin !== true) {
          return {
            ...base,
            conectado: false,
            titulo: 'Banco na nuvem (Supabase) sem acesso',
            descricao: 'Entre com uma conta de administrador para usar o banco na nuvem.',
          }
        }
        return {
          ...base,
          conectado: true,
          titulo: 'Banco na nuvem (Supabase)',
          descricao: `Conectado ao banco na nuvem · ${host}`,
        }
      } catch (e) {
        return {
          ...base,
          conectado: false,
          titulo: 'Banco na nuvem (Supabase) sem conexão',
          descricao:
            e instanceof Error && e.message
              ? e.message
              : 'Não foi possível falar com o banco na nuvem. Verifique sua internet.',
        }
      }
    },

    listarClassificacoes,

    async adicionarSubcategoria(categoria, subcategoria) {
      const sb = await obterCliente()
      const { cats, subs } = await lerClassificacoesBrutas()
      const cat = cats.find((c) => mesmoNome(c.nome, limparTexto(categoria)))
      if (!cat) throw new ErroGestao('Categoria inválida.', 400)
      // mesmas regras do CRM: ',' ':' (e '|') viram espaço; até 40 caracteres
      const nome = limparTexto(String(subcategoria ?? '').replace(/[,:|]/g, ' ')).slice(0, 40).trim()
      if (!nome) throw new ErroGestao('Informe o nome da subcategoria.', 400)
      const daCategoria = subs.filter((s) => s.categoria_id === cat.id)
      if (daCategoria.some((s) => mesmoNome(s.nome, nome))) return listarClassificacoes()
      const ordem = daCategoria.reduce((m, s) => Math.max(m, num(s.ordem)), 0) + 1
      let r: { error: unknown }
      try {
        r = await sb.from('subcategorias').insert({ categoria_id: cat.id, nome, ordem })
      } catch (e) {
        throw traduzirErroSupabase(e)
      }
      // 23505 = alguém criou a mesma subcategoria ao mesmo tempo: já existe, segue
      if (r.error && (r.error as { code?: unknown }).code !== '23505') throw traduzirErroSupabase(r.error)
      return listarClassificacoes()
    },

    async listarProdutos() {
      const [linhas, config] = await Promise.all([
        lerLinhasProdutos(),
        obterConfiguracoes().catch(() => null),
      ])
      const lista = linhas.map(paraGestao).filter((p): p is ProdutoGestao => p !== null)
      // demonstrativos aparecem (somente leitura) quando a vitrine também os exibe
      if (config?.mostrarDemonstrativos === true) {
        for (const p of PRODUCTS) lista.push({ ...demoParaGestao(p), editavel: false })
      }
      return lista
    },

    async criarProduto(input) {
      if (!input || typeof input !== 'object') throw new ErroGestao('Dados do produto inválidos.', 400)
      const colunas = colunasProduto(input, true)
      const classificacao = await resolverClassificacao(input.categoria, input.subcategoria ?? '', null)
      const sb = await obterCliente()
      const criado = await executar<{ id: number } | null>(() =>
        sb.from('produtos').insert({ ...colunas, ...classificacao }).select('id').single(),
      )
      if (!criado) throw new ErroGestao('Resposta inesperada do banco na nuvem.', 0)
      return lerProduto(num(criado.id))
    },

    async atualizarProduto(id, input) {
      const n = idProduto(id)
      if (!input || typeof input !== 'object') throw new ErroGestao('Dados do produto inválidos.', 400)
      const colunas = colunasProduto(input, false)
      const sb = await obterCliente()

      if (input.categoria !== undefined || input.subcategoria !== undefined) {
        const atual = await executar<{ categoria_id: number; subcategoria_id: number | null } | null>(() =>
          sb.from('produtos').select('categoria_id,subcategoria_id').eq('id', n).maybeSingle(),
        )
        if (!atual) throw new ErroGestao('Produto não encontrado.', 404)
        if (input.categoria !== undefined) {
          Object.assign(
            colunas,
            await resolverClassificacao(input.categoria, input.subcategoria, atual.subcategoria_id),
          )
        } else {
          // só a subcategoria mudou: procura dentro da categoria atual
          const { cats } = await lerClassificacoesBrutas()
          const catAtual = cats.find((c) => c.id === atual.categoria_id)
          if (!catAtual) throw new ErroGestao('Categoria inválida.', 400)
          Object.assign(colunas, await resolverClassificacao(catAtual.nome, input.subcategoria, null))
        }
      }

      if (!Object.keys(colunas).length) return lerProduto(n)
      const linhas = await executar<Array<{ id: number }> | null>(() =>
        sb.from('produtos').update(colunas).eq('id', n).select('id'),
      )
      if (!linhas?.length) throw new ErroGestao('Produto não encontrado.', 404)
      return lerProduto(n)
    },

    async excluirProduto(id) {
      const n = idProduto(id)
      const sb = await obterCliente()
      const imagens = await executar<Array<{ caminho: string }> | null>(() =>
        sb.from('produto_imagens').select('caminho').eq('produto_id', n),
      )
      const caminhos = (imagens ?? []).map((i) => i.caminho).filter(Boolean)
      // as linhas de imagem saem em cascata; os itens de vendas mantêm o histórico (produto_id vira NULL)
      const apagados = await executar<Array<{ id: number }> | null>(() =>
        sb.from('produtos').delete().eq('id', n).select('id'),
      )
      if (!apagados?.length) throw new ErroGestao('Produto não encontrado.', 404)
      await removerDoStorage(sb, caminhos)
    },

    async enviarImagem(id, arquivo, corId) {
      const n = idProduto(id)
      if (!(arquivo instanceof Blob) || arquivo.size === 0) {
        throw new ErroGestao('Formato de imagem não suportado (use JPG, PNG, WEBP ou GIF).', 415)
      }
      if (arquivo.size > LIMITE_IMAGEM_BYTES) throw new ErroGestao('Imagem maior que 15 MB.', 413)
      const tipo = detectarImagem(new Uint8Array(await arquivo.slice(0, 12).arrayBuffer()))
      if (!tipo) throw new ErroGestao('Formato de imagem não suportado (use JPG, PNG, WEBP ou GIF).', 415)

      const sb = await obterCliente()
      const existe = await executar<{ id: number } | null>(() =>
        sb.from('produtos').select('id').eq('id', n).maybeSingle(),
      )
      if (!existe) throw new ErroGestao('Produto não encontrado.', 404)

      const atuais = await executar<Array<{ ordem: number }> | null>(() =>
        sb.from('produto_imagens').select('ordem').eq('produto_id', n),
      )
      const lista = atuais ?? []
      if (lista.length >= MAX_IMAGENS) throw new ErroGestao(`Limite de ${MAX_IMAGENS} imagens por produto.`, 400)
      const ordem = lista.length ? Math.max(...lista.map((i) => num(i.ordem))) + 1 : 0

      // '12/12_m1abc2d3x9k2.jpg' — minúsculo, compatível com a checagem do banco
      const caminho = `${n}/${n}_${Date.now().toString(36)}${sufixoAleatorio()}.${tipo.ext}`.toLowerCase()
      await executar<unknown>(() =>
        sb.storage.from(BUCKET_PRODUTOS).upload(caminho, arquivo, {
          contentType: tipo.mime,
          upsert: false,
          // nome único por envio: pode ficar em cache por muito tempo
          cacheControl: '31536000',
        }),
      )

      try {
        await executar<unknown>(() =>
          sb.from('produto_imagens').insert({ produto_id: n, caminho, ordem, ...(corId ? { cor_id: corId } : {}) }),
        )
      } catch (e) {
        // a linha não foi gravada (ex.: limite atingido por outra aba): não deixa arquivo órfão
        await removerDoStorage(sb, [caminho])
        throw e
      }
      return lerProduto(n)
    },

    async removerImagem(id, arquivo) {
      const n = idProduto(id)
      const caminho = String(arquivo ?? '').trim()
      if (!caminho.startsWith(`${n}/`) || !/^\d+\/[a-z0-9_.-]+$/i.test(caminho)) {
        throw new ErroGestao('Imagem não encontrada neste produto.', 404)
      }
      const sb = await obterCliente()
      const apagadas = await executar<Array<{ id: number }> | null>(() =>
        sb.from('produto_imagens').delete().eq('produto_id', n).eq('caminho', caminho).select('id'),
      )
      if (!apagadas?.length) {
        await lerProduto(n) // 404 "Produto não encontrado." quando é o produto que não existe
        throw new ErroGestao('Imagem não encontrada neste produto.', 404)
      }
      await removerDoStorage(sb, [caminho])
      return lerProduto(n)
    },

    async salvarGrade(id, grade: GradeCorInput[]) {
      const n = idProduto(id)
      if (!Array.isArray(grade)) throw new ErroGestao('Grade de cores e tamanhos inválida.', 400)
      const corpo = grade.map((c) => ({
        ...(c.id ? { id: c.id } : {}),
        nome: limparTexto(c.nome).replace(/;/g, ' ').trim(),
        hex: String(c.hex ?? '').trim().toUpperCase(),
        tamanhos: c.tamanhos.map((t) => ({
          tamanho: limparTexto(t.tamanho).replace(/;/g, ' ').trim().toUpperCase(),
          ...(t.estoque !== undefined ? { estoque: t.estoque } : {}),
        })),
      }))
      const sb = await obterCliente()
      await executar<unknown>(() => sb.rpc('salvar_grade', { p_produto: n, p_grade: corpo }), {
        // migração de variações ainda não aplicada no banco
        PGRST202: ['O banco na nuvem ainda não tem a grade de cores e tamanhos (falta aplicar a migração de variações).', 501],
      })
      return lerProduto(n)
    },

    async definirCorImagem(id, arquivo, corId) {
      const n = idProduto(id)
      const caminho = String(arquivo ?? '').trim()
      const sb = await obterCliente()
      const linhas = await executar<Array<{ id: number }> | null>(() =>
        sb.from('produto_imagens').update({ cor_id: corId }).eq('produto_id', n).eq('caminho', caminho).select('id'),
      )
      if (!linhas?.length) throw new ErroGestao('Imagem não encontrada neste produto.', 404)
      return lerProduto(n)
    },

    async listarClientes() {
      const sb = await obterCliente()
      const linhas = await paginar<LinhaCliente>((de, ate) =>
        sb.from('clientes').select(COLUNAS_CLIENTE).order('id').range(de, ate),
      )
      return linhas.map(clienteDaLinha)
    },

    async criarCliente(input: ClienteInput) {
      const colunas = colunasCliente(input, true)
      const sb = await obterCliente()
      const linha = await executar<LinhaCliente>(
        () => sb.from('clientes').insert(colunas).select(COLUNAS_CLIENTE).single(),
        ERROS_CLIENTE,
      )
      return clienteDaLinha(linha)
    },

    async atualizarCliente(id, input) {
      const n = idNumerico(id, 'Cliente')
      const colunas = colunasCliente(input, false)
      const sb = await obterCliente()
      const linhas = Object.keys(colunas).length
        ? await executar<LinhaCliente[] | null>(
            () => sb.from('clientes').update(colunas).eq('id', n).select(COLUNAS_CLIENTE),
            ERROS_CLIENTE,
          )
        : await executar<LinhaCliente[] | null>(() =>
            sb.from('clientes').select(COLUNAS_CLIENTE).eq('id', n),
          )
      if (!linhas?.length) throw new ErroGestao('Cliente não encontrado.', 404)
      return clienteDaLinha(linhas[0])
    },

    async excluirCliente(id) {
      const n = idNumerico(id, 'Cliente')
      const sb = await obterCliente()
      const linhas = await executar<Array<{ id: number }> | null>(
        () => sb.from('clientes').delete().eq('id', n).select('id'),
        {
          '23503': ['Cliente possui vendas registradas.', 409],
          '23001': ['Cliente possui vendas registradas.', 409],
        },
      )
      if (!linhas?.length) throw new ErroGestao('Cliente não encontrado.', 404)
    },

    async listarVendas() {
      const sb = await obterCliente()
      // mesma ordem do CRM: data mais recente primeiro; no mesmo dia, id maior primeiro
      const ler = (colunas: string) =>
        paginar<LinhaVenda>((de, ate) =>
          sb
            .from('vendas')
            .select(colunas)
            .order('data', { ascending: false })
            .order('id', { ascending: false })
            .range(de, ate),
        )
      let linhas: LinhaVenda[] | null = null
      // da estrutura mais nova para a mais antiga (migrações ainda não aplicadas)
      const tentativas = [COLUNAS_VENDA_CUPOM, COLUNAS_VENDA, COLUNAS_VENDA_BASE]
      for (const [i, colunas] of tentativas.entries()) {
        try {
          linhas = await ler(colunas)
          break
        } catch (e) {
          if (i === tentativas.length - 1 || !(e instanceof ErroGestao) || !ERRO_ESTRUTURA_ANTIGA.test(e.message)) throw e
        }
      }
      if (!linhas) linhas = []
      return linhas.map((l) => vendaDoCrm(vendaCrmDaLinha(l)))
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
        ...(input.pagamento === 'crediario' ? { recebimentoPrevisto: input.recebimentoPrevisto } : {}),
        itens: input.itens.map((i) => {
          const demo = DEMOS_POR_ID.get(i.produtoId)
          const gDemo = demo ? demoParaGestao(demo) : null
          return {
            produtoId: produtoIdParaCrm(i.produtoId),
            quantidade: i.quantidade,
            precoUnitario: i.precoUnitario,
            // itens avulsos (demonstrativos) exigem nome, como no CRM
            produtoNome: i.produtoNome ?? gDemo?.nome,
            categoria: i.categoria ?? gDemo?.categoria,
            tamanho: i.tamanho,
            cor: i.cor,
          }
        }),
      }
      const sb = await obterCliente()
      const venda = await executar<VendaCRM | null>(() => sb.rpc('registrar_venda', { p_venda: corpo }))
      if (!venda || typeof venda !== 'object') throw new ErroGestao('Resposta inesperada do banco na nuvem.', 0)
      return vendaDoCrm(venda)
    },

    async listarTrocas() {
      const sb = await obterCliente()
      try {
        const ler = (colunas: string) =>
          paginar<LinhaTroca>((de, ate) =>
            sb.from('trocas').select(colunas).order('data', { ascending: false }).order('id', { ascending: false }).range(de, ate),
          )
        let linhas: LinhaTroca[]
        try {
          linhas = await ler(`${COLUNAS_TROCA},forma_reembolso`)
        } catch (e) {
          // banco sem a migração dos cupons (20261211000000): lê sem a forma do reembolso
          if (!(e instanceof ErroGestao && ERRO_ESTRUTURA_ANTIGA.test(e.message))) throw e
          linhas = await ler(COLUNAS_TROCA)
        }
        return linhas.map(trocaDaLinha)
      } catch (e) {
        if (e instanceof ErroGestao && ERRO_ESTRUTURA_ANTIGA.test(e.message)) throw new ErroGestao(MENSAGEM_SEM_FASE4, 501)
        throw e
      }
    },

    async registrarTrocaDevolucao(input: TrocaInput): Promise<ResultadoTroca> {
      const vendaId = idNumerico(input.vendaId, 'Venda')
      const corpo = {
        tipo: input.tipo,
        vendaId,
        motivo: limparTexto(input.motivo).slice(0, 300),
        itens: input.itens.map((i) => ({ item: i.item, quantidade: i.quantidade })),
        ...(input.resolucao ? { resolucao: input.resolucao } : {}),
        ...(input.resolucao === 'reembolso' && input.formaReembolso ? { formaReembolso: input.formaReembolso } : {}),
        ...(input.tipo === 'troca'
          ? {
              pagamentoDiferenca: input.pagamentoDiferenca ?? 'pendente',
              ...(input.pagamentoDiferenca === 'crediario' ? { recebimentoPrevisto: input.recebimentoPrevisto } : {}),
              novos: (input.novos ?? []).map((i) => ({
                produtoId: produtoIdParaCrm(i.produtoId),
                quantidade: i.quantidade,
                precoUnitario: i.precoUnitario,
                produtoNome: i.produtoNome,
                categoria: i.categoria,
                tamanho: i.tamanho,
                cor: i.cor,
              })),
            }
          : {}),
      }
      const sb = await obterCliente()
      const r = await executar<Record<string, unknown> | null>(() => sb.rpc('registrar_troca_devolucao', { p: corpo }), {
        PGRST202: [MENSAGEM_SEM_FASE4, 501],
      })
      if (!r || typeof r !== 'object') throw new ErroGestao('Resposta inesperada do banco na nuvem.', 0)
      return {
        troca: trocaDaLinha(r.troca as LinhaTroca),
        venda: vendaDoCrm(r.venda as VendaCRM),
        vendaNova: r.vendaNova ? vendaDoCrm(r.vendaNova as VendaCRM) : null,
        vale: r.vale ? valeDaLinha(r.vale as LinhaVale) : null,
      }
    },

    async marcarRecebido(vendaId: string, pagamento?: Pagamento) {
      const n = idNumerico(vendaId, 'Venda')
      const sb = await obterCliente()
      const venda = await executar<VendaCRM | null>(
        () => sb.rpc('marcar_recebido', { p_id: n, p_pagamento: pagamento ?? null }),
        { PGRST202: [MENSAGEM_SEM_FASE4, 501] },
      )
      if (!venda || typeof venda !== 'object') throw new ErroGestao('Venda não encontrada.', 404)
      return vendaDoCrm(venda)
    },

    async listarVales() {
      const sb = await obterCliente()
      let r: { data: unknown; error: unknown }
      try {
        r = await sb.from('vales').select(COLUNAS_VALE).order('id', { ascending: false }).limit(1000)
      } catch (e) {
        throw traduzirErroSupabase(e)
      }
      if (r.error) {
        if (semFase4(r.error)) throw new ErroGestao(MENSAGEM_SEM_FASE4, 501)
        throw traduzirErroSupabase(r.error)
      }
      return ((r.data as LinhaVale[] | null) ?? []).map(valeDaLinha)
    },

    async alterarVale(id, status) {
      const n = idNumerico(id, 'Venda')
      const sb = await obterCliente()
      const linha = await executar<LinhaVale | null>(() => sb.rpc('alterar_vale', { p_id: n, p_status: status }), {
        PGRST202: [MENSAGEM_SEM_FASE4, 501],
      })
      if (!linha) throw new ErroGestao('Vale não encontrado.', 404)
      return valeDaLinha(linha)
    },

    async listarCupons() {
      const sb = await obterCliente()
      let r: { data: unknown; error: unknown }
      try {
        r = await sb.from('cupons').select(COLUNAS_CUPOM).order('ativo', { ascending: false }).order('id', { ascending: false }).limit(1000)
      } catch (e) {
        throw traduzirErroSupabase(e)
      }
      if (r.error) {
        if (semFase4(r.error)) throw new ErroGestao(MENSAGEM_SEM_CUPONS, 501)
        throw traduzirErroSupabase(r.error)
      }
      return ((r.data as LinhaCupom[] | null) ?? []).map(cupomDaLinha)
    },

    async salvarCupom(input: CupomInput, id?: string) {
      const corpo = {
        ...(id ? { id: idNumerico(id, 'Cupom') } : {}),
        codigo: input.codigo.toUpperCase().replace(/\s+/g, ''),
        descricao: limparTexto(input.descricao).slice(0, 120),
        tipo: input.tipo,
        valor: input.valor,
        valorMinimo: input.valorMinimo || 0,
        inicio: input.inicio || null,
        fim: input.fim || null,
        limiteUsos: input.limiteUsos ?? null,
        ativo: input.ativo,
      }
      const sb = await obterCliente()
      const linha = await executar<LinhaCupom | null>(() => sb.rpc('salvar_cupom', { p: corpo }), {
        PGRST202: [MENSAGEM_SEM_CUPONS, 501],
      })
      if (!linha) throw new ErroGestao('Resposta inesperada do banco na nuvem.', 0)
      return cupomDaLinha(linha)
    },

    async excluirCupom(id: string) {
      const n = idNumerico(id, 'Cupom')
      const sb = await obterCliente()
      await executar<unknown>(() => sb.rpc('excluir_cupom', { p_id: n }), { PGRST202: [MENSAGEM_SEM_CUPONS, 501] })
    },

    async cancelarVenda(id) {
      const n = idNumerico(id, 'Venda')
      const sb = await obterCliente()
      const venda = await executar<VendaCRM | null>(() => sb.rpc('cancelar_venda', { p_id: n }))
      if (!venda || typeof venda !== 'object') throw new ErroGestao('Venda não encontrada.', 404)
      return vendaDoCrm(venda)
    },

    obterConfiguracoes,

    async salvarConfiguracoes(c) {
      const colunas: Record<string, unknown> = {}
      if (c.mostrarDemonstrativos !== undefined) colunas.mostrar_demonstrativos = c.mostrarDemonstrativos === true
      if (c.estoqueMinimo !== undefined) {
        const n = Number(c.estoqueMinimo)
        if (!Number.isInteger(n) || n < 0 || n > 9999) {
          throw new ErroGestao('Estoque mínimo inválido (use número inteiro de 0 a 9999).', 400)
        }
        colunas.estoque_minimo = n
      }
      if (!Object.keys(colunas).length) return obterConfiguracoes()
      const sb = await obterCliente()
      const linhas = await executar<LinhaConfiguracoes[] | null>(() =>
        sb.from('configuracoes').update(colunas).eq('id', true).select(COLUNAS_CONFIG),
      )
      // nenhuma linha alterada = a RLS recusou (sessão sem perfil de administrador)
      if (!linhas?.length) throw new ErroGestao(MENSAGEM_SESSAO_NUVEM, 403)
      return configuracoesDaLinha(linhas[0])
    },
  }
}
