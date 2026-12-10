import {
  demoParaGestao,
  normalizarCatalogoPublico,
  produtoCrmParaGestao,
} from '@/catalog/mapper'
import { PRODUCTS } from '@/data/products'
import { asset } from '@/utils/asset'
import { slugify } from '@/utils/format'
import { agoraLocalISO, CANAIS, GENEROS, hojeISO, PAGAMENTOS } from './format'
import {
  ErroGestao,
  type Canal,
  type CatalogoPublico,
  type Classificacao,
  type Cliente,
  type ClienteInput,
  type Configuracoes,
  type GestaoDataSource,
  type Pagamento,
  type ProdutoGestao,
  type ProdutoInput,
  type Venda,
  type VendaItem,
} from './types'

/**
 * Fonte "local" — MODO DEMONSTRAÇÃO: tudo fica no localStorage deste navegador.
 * Produtos efetivos = catálogo publicado (catalogo.json) + demonstrativos, sobrepostos pelas
 * edições locais, menos os removidos, mais os criados aqui (ids 'loc-N').
 */

export const CHAVE_LOCAL = 'rosner:gestao:local:v1'
const ESTOQUE_MINIMO_PADRAO = 5
const MAX_IMAGENS_LOCAL = 4
const LADO_MAX_IMAGEM = 900
const QUALIDADE_JPEG = 0.82
const TIMEOUT_CATALOGO_MS = 6000

/* ───────────── Estado persistido ───────────── */

/** Venda com metadados internos (não expostos): quanto de estoque ela baixou, por produto. */
interface VendaArmazenada extends Venda {
  baixas?: Record<string, number>
}

export interface EstadoLocal {
  versao: 1
  produtos: {
    alterados: Record<string, ProdutoGestao>
    removidos: string[]
    proximoId: number
    /**
     * Movimentação de estoque das vendas (diferença, ex.: -2), aplicada sobre a base ATUAL
     * (publicado/demonstrativo/alterado). Assim uma venda não "congela" a cópia do produto:
     * se o catálogo for republicado, nome/preço/imagens/estoque novos continuam valendo.
     */
    ajustesEstoque?: Record<string, number>
  }
  clientes: Cliente[]
  vendas: VendaArmazenada[]
  proximoClienteId: number
  proximaVendaId: number
  configuracoes: {
    /** null = segue a configuração do catálogo publicado */
    mostrarDemonstrativos: boolean | null
    estoqueMinimo: number
  }
  /** Subcategorias adicionadas neste navegador (somadas às padrão) */
  classificacoes?: Classificacao[]
}

const estadoInicial = (): EstadoLocal => ({
  versao: 1,
  produtos: { alterados: {}, removidos: [], proximoId: 1, ajustesEstoque: {} },
  clientes: [],
  vendas: [],
  proximoClienteId: 1,
  proximaVendaId: 1,
  configuracoes: { mostrarDemonstrativos: null, estoqueMinimo: ESTOQUE_MINIMO_PADRAO },
  classificacoes: [],
})

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const ehTexto = (v: unknown): v is string => typeof v === 'string'
const ehNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const listaTexto = (v: unknown): string[] => (Array.isArray(v) ? v.filter(ehTexto) : [])

function produtoArmazenadoValido(v: unknown): ProdutoGestao | null {
  if (!ehObjeto(v) || !ehTexto(v.id) || !ehTexto(v.nome) || !ehNumero(v.preco) || !ehNumero(v.estoque)) return null
  const imagens = listaTexto(v.imagens)
  const arquivos = listaTexto(v.arquivosImagem)
  return {
    ...(v as unknown as ProdutoGestao),
    imagens,
    arquivosImagem: arquivos.length === imagens.length ? arquivos : [...imagens],
    tamanhos: listaTexto(v.tamanhos),
    cores: listaTexto(v.cores),
    precoPromo: ehNumero(v.precoPromo) ? v.precoPromo : null,
    editavel: true,
  }
}

const numeroDoId = (id: string, prefixo: string): number => {
  const n = Number(id.startsWith(prefixo) ? id.slice(prefixo.length) : NaN)
  return Number.isInteger(n) ? n : 0
}

/** Lê o estado local. JSON corrompido/forma inválida → descarta e recomeça (nunca lança). */
export function lerEstadoLocal(): EstadoLocal {
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(CHAVE_LOCAL)
  } catch {
    return estadoInicial()
  }
  if (!raw) return estadoInicial()
  try {
    const d = JSON.parse(raw) as unknown
    if (!ehObjeto(d) || d.versao !== 1 || !ehObjeto(d.produtos)) throw new Error('forma inválida')
    const p = d.produtos
    const alterados: Record<string, ProdutoGestao> = {}
    if (ehObjeto(p.alterados)) {
      for (const [id, item] of Object.entries(p.alterados)) {
        const ok = produtoArmazenadoValido(item)
        if (ok && ok.id === id) alterados[id] = ok
      }
    }
    const clientes = (Array.isArray(d.clientes) ? d.clientes : []).filter(
      (c): c is Cliente => ehObjeto(c) && ehTexto(c.id) && ehTexto(c.nome),
    )
    const vendas = (Array.isArray(d.vendas) ? d.vendas : []).filter(
      (v): v is VendaArmazenada =>
        ehObjeto(v) && ehTexto(v.id) && ehTexto(v.data) && Array.isArray(v.itens) && ehNumero(v.total),
    )
    const cfg = ehObjeto(d.configuracoes) ? d.configuracoes : {}
    const minimo = Number(cfg.estoqueMinimo)
    const classificacoes = (Array.isArray(d.classificacoes) ? d.classificacoes : [])
      .filter((c): c is Record<string, unknown> => ehObjeto(c) && ehTexto(c.categoria))
      .map((c) => ({ categoria: c.categoria as string, subcategorias: listaTexto(c.subcategorias) }))

    const ajustesEstoque: Record<string, number> = {}
    if (ehObjeto(p.ajustesEstoque)) {
      for (const [id, n] of Object.entries(p.ajustesEstoque)) {
        if (ehNumero(n) && Number.isInteger(n) && n !== 0) ajustesEstoque[id] = n
      }
    }

    const maxLoc = Math.max(0, ...Object.keys(alterados).map((id) => numeroDoId(id, 'loc-')))
    const maxCli = Math.max(0, ...clientes.map((c) => numeroDoId(c.id, 'loc-cli-')))
    const maxVenda = Math.max(0, ...vendas.map((v) => numeroDoId(v.id, 'loc-v-')))
    return {
      versao: 1,
      produtos: {
        alterados,
        removidos: listaTexto(p.removidos),
        proximoId: Math.max(ehNumero(p.proximoId) ? p.proximoId : 1, maxLoc + 1),
        ajustesEstoque,
      },
      clientes,
      vendas,
      proximoClienteId: Math.max(ehNumero(d.proximoClienteId) ? d.proximoClienteId : 1, maxCli + 1),
      proximaVendaId: Math.max(ehNumero(d.proximaVendaId) ? d.proximaVendaId : 1, maxVenda + 1),
      configuracoes: {
        mostrarDemonstrativos: typeof cfg.mostrarDemonstrativos === 'boolean' ? cfg.mostrarDemonstrativos : null,
        estoqueMinimo: Number.isInteger(minimo) && minimo >= 0 ? minimo : ESTOQUE_MINIMO_PADRAO,
      },
      classificacoes,
    }
  } catch {
    console.warn('[ROSNER] Dados locais da gestão estavam corrompidos e foram descartados.')
    try {
      window.localStorage.removeItem(CHAVE_LOCAL)
    } catch {
      /* noop */
    }
    return estadoInicial()
  }
}

function ehErroDeCota(e: unknown): boolean {
  if (!(e instanceof DOMException)) return false
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014
}

function gravarEstado(estado: EstadoLocal): void {
  try {
    window.localStorage.setItem(CHAVE_LOCAL, JSON.stringify(estado))
  } catch (e) {
    if (ehErroDeCota(e)) {
      throw new ErroGestao(
        'Espaço do navegador esgotado. Remova algumas imagens ou apague os dados locais em Configurações.',
        507,
      )
    }
    throw new ErroGestao('Não foi possível salvar neste navegador (armazenamento bloqueado ou indisponível).', 0)
  }
}

/** Lê, aplica a alteração e grava de uma vez (o estado em disco nunca fica pela metade). */
function mutar<T>(fn: (estado: EstadoLocal) => T): T {
  const estado = lerEstadoLocal()
  const resultado = fn(estado)
  gravarEstado(estado)
  return resultado
}

/* ───────────── Catálogo publicado (catalogo.json) ───────────── */

let publicadoMemo: { em: number; dados: CatalogoPublico } | null = null
const VALIDADE_PUBLICADO_MS = 60_000

/** Busca o catalogo.json publicado com o site. Lança em falha de rede/HTTP. */
export async function buscarCatalogoPublicado(forcar = false): Promise<CatalogoPublico> {
  if (!forcar && publicadoMemo && Date.now() - publicadoMemo.em < VALIDADE_PUBLICADO_MS) {
    return publicadoMemo.dados
  }
  const controle = new AbortController()
  const timer = window.setTimeout(() => controle.abort(), TIMEOUT_CATALOGO_MS)
  try {
    const resposta = await fetch(asset('catalogo/catalogo.json'), { cache: 'no-cache', signal: controle.signal })
    if (!resposta.ok) throw new Error(`catalogo.json respondeu ${resposta.status}`)
    const dados = normalizarCatalogoPublico(await resposta.json())
    publicadoMemo = { em: Date.now(), dados }
    return dados
  } finally {
    window.clearTimeout(timer)
  }
}

/** Catálogo publicado; em falha de rede usa o último válido desta sessão (memo vencido) ou null. */
const publicadoOuNulo = (): Promise<CatalogoPublico | null> =>
  buscarCatalogoPublicado().catch((e: unknown) => {
    console.warn('[ROSNER] Catálogo publicado indisponível:', e)
    return publicadoMemo?.dados ?? null
  })

export const urlImagemPublicada = (arquivo: string): string =>
  asset(`catalogo/img/${encodeURIComponent(arquivo)}`)

/** Resolve "mostrar demonstrativos": escolha local > configuração publicada > sim. */
export function mostrarDemonstrativosLocal(publicado: CatalogoPublico | null, estado: EstadoLocal): boolean {
  return estado.configuracoes.mostrarDemonstrativos ?? publicado?.configuracoes.mostrarDemonstrativos ?? true
}

/**
 * Função PURA (também usada pelo loader da vitrine): produtos efetivos do modo local.
 * Inclui inativos (a vitrine filtra `ativo`). Sem ids duplicados. Tudo editável.
 */
export function produtosEfetivosLocais(publicado: CatalogoPublico | null, estado: EstadoLocal): ProdutoGestao[] {
  const removidos = new Set(estado.produtos.removidos)
  const alterados = estado.produtos.alterados
  const ajustes = estado.produtos.ajustesEstoque ?? {}
  const vistos = new Set<string>()
  const lista: ProdutoGestao[] = []

  const incluir = (base: ProdutoGestao) => {
    if (vistos.has(base.id) || removidos.has(base.id)) return
    vistos.add(base.id)
    const alterado = alterados[base.id]
    const efetivo: ProdutoGestao = alterado
      ? { ...alterado, id: base.id, origem: base.origem, editavel: true }
      : { ...base, editavel: true }
    const ajuste = ajustes[base.id]
    if (ajuste) efetivo.estoque = Math.max(0, efetivo.estoque + ajuste)
    lista.push(efetivo)
  }

  for (const p of publicado?.produtos ?? []) incluir(produtoCrmParaGestao(p, urlImagemPublicada, 'publicado'))

  const locais = Object.values(alterados)
    .filter((p) => p.id.startsWith('loc-'))
    .sort((a, b) => numeroDoId(a.id, 'loc-') - numeroDoId(b.id, 'loc-'))
  for (const p of locais) incluir({ ...p, origem: 'local' })

  if (mostrarDemonstrativosLocal(publicado, estado)) {
    for (const p of PRODUCTS) incluir(demoParaGestao(p))
  }
  return lista
}

/* ───────────── Classificações ───────────── */

const CLASSIFICACOES_PADRAO: Classificacao[] = [
  { categoria: 'Roupas', subcategorias: ['Camisetas', 'Polos', 'Camisas', 'Moletons', 'Jaquetas', 'Jeans', 'Vestidos', 'Tênis'] },
  { categoria: 'Bonés', subcategorias: ['Bonés', 'Gorros'] },
  { categoria: 'Óculos', subcategorias: ['Juliet', 'Esportivos', 'Acetato'] },
  { categoria: 'Relógios', subcategorias: ['Analógicos', 'Esportivos', 'Luxo'] },
  { categoria: 'Perfumes', subcategorias: ['Masculinos', 'Femininos', 'Unissex'] },
  { categoria: 'Acessórios', subcategorias: ['Colares', 'Pulseiras', 'Carteiras', 'Cintos', 'Bolsas'] },
]

const igual = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'accent' }) === 0

function classificacoesEfetivas(publicado: CatalogoPublico | null, estado: EstadoLocal): Classificacao[] {
  const lista: Classificacao[] = CLASSIFICACOES_PADRAO.map((c) => ({ ...c, subcategorias: [...c.subcategorias] }))
  const somar = (categoria: string, sub: string) => {
    if (!categoria.trim()) return
    let cat = lista.find((c) => igual(c.categoria, categoria))
    if (!cat) {
      cat = { categoria: categoria.trim(), subcategorias: [] }
      lista.push(cat)
    }
    const s = sub.trim()
    if (s && !cat.subcategorias.some((x) => igual(x, s))) cat.subcategorias.push(s)
  }
  for (const p of PRODUCTS) somar(demoParaGestao(p).categoria, p.subcategory)
  for (const p of publicado?.produtos ?? []) somar(p.categoria, p.subcategoria)
  for (const c of estado.classificacoes ?? []) for (const s of c.subcategorias) somar(c.categoria, s)
  for (const p of Object.values(estado.produtos.alterados)) somar(p.categoria, p.subcategoria)
  return lista
}

/* ───────────── Validação (espelha a do servidor do CRM) ───────────── */

/** Igual ao `limparTexto` do CRM: sem '|', sem quebras de linha, espaços colapsados, tamanho máximo. */
function limpar(valor: unknown, max: number): string {
  return String(valor ?? '')
    .replace(/\|/g, '/')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, max)
}

const r2 = (n: number) => Math.round(n * 100) / 100

function limparLista(v: unknown): string[] {
  const vistos = new Set<string>()
  const lista: string[] = []
  for (const item of Array.isArray(v) ? v : []) {
    const s = limpar(item, 30).replace(/;/g, ' ').trim()
    const chave = s.toLowerCase()
    if (s && !vistos.has(chave)) {
      vistos.add(chave)
      lista.push(s)
    }
  }
  return lista.slice(0, 30)
}

function validarProduto(input: ProdutoInput, classificacoes: Classificacao[]): ProdutoInput {
  const nome = limpar(input.nome, 120)
  if (!nome) throw new ErroGestao('Informe o nome do produto.', 400)

  const cat = classificacoes.find((c) => igual(c.categoria, limpar(input.categoria, 40)))
  if (!cat) throw new ErroGestao('Categoria inválida.', 400)
  let subcategoria = ''
  if (cat.subcategorias.length) {
    const pedida = limpar(input.subcategoria, 40)
    subcategoria = cat.subcategorias.find((s) => igual(s, pedida)) ?? ''
    if (!subcategoria) throw new ErroGestao('Escolha a subcategoria.', 400)
  }

  const preco = Number(input.preco)
  if (!Number.isFinite(preco) || preco < 0 || preco > 99999999) throw new ErroGestao('Preço inválido.', 400)
  const estoque = Number(input.estoque)
  if (!Number.isInteger(estoque) || estoque < 0 || estoque > 9999999) {
    throw new ErroGestao('Estoque inválido (use número inteiro).', 400)
  }
  const promo = input.precoPromo == null ? null : Number(input.precoPromo)
  if (promo !== null && !Number.isFinite(promo)) throw new ErroGestao('Preço promocional inválido.', 400)
  const precoPromo = promo !== null && promo > 0 && promo < preco ? r2(promo) : null

  return {
    nome,
    categoria: cat.categoria,
    subcategoria,
    preco: r2(preco),
    precoPromo,
    estoque,
    marca: limpar(input.marca, 60) || 'ROSNER',
    descricao: limpar(input.descricao, 1000),
    ativo: input.ativo !== false,
    destaque: !!input.destaque,
    novidade: !!input.novidade,
    seloUltimas: !!input.seloUltimas,
    genero: GENEROS.includes(input.genero) ? input.genero : 'masculino',
    tamanhos: limparLista(input.tamanhos),
    cores: limparLista(input.cores),
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validarCliente(input: ClienteInput, clientes: Cliente[], idAtual?: string): ClienteInput {
  const nome = limpar(input.nome, 120)
  if (!nome) throw new ErroGestao('Informe o nome do cliente.', 400)
  const email = limpar(input.email, 120).toLowerCase()
  if (email && !EMAIL_RE.test(email)) throw new ErroGestao('E-mail inválido.', 400)
  if (email && clientes.some((c) => c.id !== idAtual && c.email.toLowerCase() === email)) {
    throw new ErroGestao('Já existe um cliente com este e-mail.', 409)
  }
  const uf = limpar(input.uf, 2).toUpperCase()
  if (uf && !/^[A-Z]{2}$/.test(uf)) throw new ErroGestao('UF inválida (use 2 letras, ex.: SP).', 400)
  return {
    nome,
    email,
    telefone: limpar(input.telefone, 30),
    cidade: limpar(input.cidade, 60),
    uf,
    observacao: limpar(input.observacao, 300),
  }
}

/* ───────────── Imagens (redimensionadas no navegador) ───────────── */

async function redimensionarImagem(arquivo: Blob): Promise<string> {
  const invalida = () => new ErroGestao('O arquivo não é uma imagem válida (use JPG, PNG, WEBP ou GIF).', 415)
  if (arquivo.type && !arquivo.type.startsWith('image/')) throw invalida()
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const el = new Image()
      el.onload = () => ok(el)
      el.onerror = () => falha(invalida())
      el.src = url
    })
    const w0 = img.naturalWidth
    const h0 = img.naturalHeight
    if (!w0 || !h0) throw invalida()
    const escala = Math.min(1, LADO_MAX_IMAGEM / Math.max(w0, h0))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w0 * escala))
    canvas.height = Math.max(1, Math.round(h0 * escala))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ErroGestao('Este navegador não conseguiu processar a imagem.', 0)
    ctx.fillStyle = '#ffffff' // JPEG não tem transparência
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', QUALIDADE_JPEG)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/* ───────────── Dados de exemplo ───────────── */

function sorteador(semente: number) {
  let s = semente >>> 0 || 1
  const aleatorio = () => {
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const ponderado = <T,>(itens: Array<[T, number]>): T => {
    const total = itens.reduce((s2, [, p]) => s2 + p, 0)
    let r = aleatorio() * total
    for (const [v, p] of itens) {
      r -= p
      if (r <= 0) return v
    }
    return itens[itens.length - 1][0]
  }
  const um = <T,>(lista: T[]): T => lista[Math.floor(aleatorio() * lista.length)]
  return { aleatorio, ponderado, um }
}

const CIDADES_EXEMPLO: Array<[string, string]> = [
  ['São Paulo', 'SP'],
  ['Campinas', 'SP'],
  ['Rio de Janeiro', 'RJ'],
  ['Belo Horizonte', 'MG'],
  ['Curitiba', 'PR'],
  ['Santos', 'SP'],
  ['Guarulhos', 'SP'],
  ['Niterói', 'RJ'],
]

/* ───────────── Fonte ───────────── */

const ordenarVendas = (a: Venda, b: Venda) =>
  b.data.localeCompare(a.data) ||
  b.criadoEm.localeCompare(a.criadoEm) ||
  numeroDoId(b.id, 'loc-v-') - numeroDoId(a.id, 'loc-v-')

function paraVenda(v: VendaArmazenada): Venda {
  const { baixas: _baixas, ...venda } = v
  void _baixas
  return { ...venda, itens: venda.itens.map((i) => ({ ...i })) }
}

export function criarLocalSource(): GestaoDataSource {
  async function produtosAtuais(): Promise<{ publicado: CatalogoPublico | null; lista: ProdutoGestao[] }> {
    const publicado = await publicadoOuNulo()
    return { publicado, lista: produtosEfetivosLocais(publicado, lerEstadoLocal()) }
  }

  /**
   * Grava a versão alterada (edição manual) de um produto efetivo (publicado, demonstrativo ou
   * local). O produto efetivo já traz o ajuste de estoque das vendas embutido no `estoque`, então
   * o ajuste é zerado aqui para não ser somado duas vezes.
   */
  function gravarProduto(estado: EstadoLocal, produto: ProdutoGestao): ProdutoGestao {
    const salvo: ProdutoGestao = { ...produto, editavel: true, atualizadoEm: agoraLocalISO() }
    estado.produtos.alterados[salvo.id] = salvo
    estado.produtos.removidos = estado.produtos.removidos.filter((id) => id !== salvo.id)
    if (estado.produtos.ajustesEstoque) delete estado.produtos.ajustesEstoque[salvo.id]
    return salvo
  }

  /** Soma `delta` ao ajuste de estoque do produto (vendas/cancelamentos; não cria cópia do produto). */
  function ajustarEstoque(estado: EstadoLocal, id: string, delta: number): void {
    const ajustes = (estado.produtos.ajustesEstoque ??= {})
    const novo = (ajustes[id] ?? 0) + delta
    if (novo) ajustes[id] = novo
    else delete ajustes[id]
  }

  /** Executa `fn` sobre o produto efetivo `id` (estado lido no mesmo passo da gravação). */
  async function comProduto(id: string, fn: (p: ProdutoGestao, estado: EstadoLocal) => ProdutoGestao) {
    const publicado = await publicadoOuNulo()
    return mutar((estado) => {
      const atual = produtosEfetivosLocais(publicado, estado).find((p) => p.id === id)
      if (!atual) throw new ErroGestao('Produto não encontrado.', 404)
      return gravarProduto(estado, fn(atual, estado))
    })
  }

  async function configuracoes(): Promise<Configuracoes> {
    const publicado = await publicadoOuNulo()
    const estado = lerEstadoLocal()
    return {
      mostrarDemonstrativos: mostrarDemonstrativosLocal(publicado, estado),
      estoqueMinimo: estado.configuracoes.estoqueMinimo,
      ultimaPublicacao: publicado?.geradoEm ?? null,
    }
  }

  return {
    modo: 'local',

    async status() {
      const publicado = await publicadoOuNulo()
      return {
        modo: 'local',
        conectado: true,
        titulo: 'Modo demonstração',
        descricao:
          'Dados salvos apenas neste navegador. Nada é enviado a servidores; limpar os dados do navegador apaga tudo.',
        podePublicar: false,
        ultimaPublicacao: publicado?.geradoEm ?? null,
      }
    },

    async listarClassificacoes() {
      const publicado = await publicadoOuNulo()
      return classificacoesEfetivas(publicado, lerEstadoLocal())
    },

    async adicionarSubcategoria(categoria, subcategoria) {
      const publicado = await publicadoOuNulo()
      return mutar((estado) => {
        const lista = classificacoesEfetivas(publicado, estado)
        const cat = lista.find((c) => igual(c.categoria, limpar(categoria, 40)))
        if (!cat) throw new ErroGestao('Categoria inválida.', 400)
        const nome = limpar(String(subcategoria ?? '').replace(/[,:]/g, ' '), 40)
        if (!nome) throw new ErroGestao('Informe o nome da subcategoria.', 400)
        if (cat.subcategorias.some((s) => igual(s, nome))) throw new ErroGestao('Essa subcategoria já existe.', 409)
        const extras = (estado.classificacoes ??= [])
        let registro = extras.find((c) => igual(c.categoria, cat.categoria))
        if (!registro) {
          registro = { categoria: cat.categoria, subcategorias: [] }
          extras.push(registro)
        }
        registro.subcategorias.push(nome)
        cat.subcategorias.push(nome)
        return lista
      })
    },

    async listarProdutos() {
      return (await produtosAtuais()).lista
    },

    async criarProduto(input) {
      const publicado = await publicadoOuNulo()
      return mutar((estado) => {
        const dados = validarProduto(input, classificacoesEfetivas(publicado, estado))
        const n = estado.produtos.proximoId
        estado.produtos.proximoId = n + 1
        const id = `loc-${n}`
        const agora = agoraLocalISO()
        const produto: ProdutoGestao = {
          id,
          ...dados,
          seloUltimas: !!dados.seloUltimas,
          slug: `${slugify(dados.nome) || 'produto'}-${id}`,
          imagens: [],
          arquivosImagem: [],
          cadastradoEm: agora,
          atualizadoEm: agora,
          origem: 'local',
          editavel: true,
        }
        estado.produtos.alterados[id] = produto
        return produto
      })
    },

    async atualizarProduto(id, input) {
      const publicado = await publicadoOuNulo()
      return mutar((estado) => {
        const atual = produtosEfetivosLocais(publicado, estado).find((p) => p.id === id)
        if (!atual) throw new ErroGestao('Produto não encontrado.', 404)
        const base: ProdutoInput = {
          nome: atual.nome,
          categoria: atual.categoria,
          subcategoria: atual.subcategoria,
          preco: atual.preco,
          precoPromo: atual.precoPromo,
          estoque: atual.estoque,
          marca: atual.marca,
          descricao: atual.descricao,
          ativo: atual.ativo,
          destaque: atual.destaque,
          novidade: atual.novidade,
          seloUltimas: atual.seloUltimas,
          genero: atual.genero,
          tamanhos: atual.tamanhos,
          cores: atual.cores,
        }
        const definidos = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined))
        const dados = validarProduto({ ...base, ...definidos }, classificacoesEfetivas(publicado, estado))
        return gravarProduto(estado, { ...atual, ...dados })
      })
    },

    async excluirProduto(id) {
      const publicado = await publicadoOuNulo()
      mutar((estado) => {
        const existe = produtosEfetivosLocais(publicado, estado).some((p) => p.id === id)
        if (!existe) throw new ErroGestao('Produto não encontrado.', 404)
        delete estado.produtos.alterados[id]
        if (estado.produtos.ajustesEstoque) delete estado.produtos.ajustesEstoque[id]
        if (!id.startsWith('loc-') && !estado.produtos.removidos.includes(id)) {
          estado.produtos.removidos.push(id)
        }
      })
    },

    async enviarImagem(id, arquivo) {
      // valida antes de processar a imagem (mais rápido para o usuário)
      const atual = (await produtosAtuais()).lista.find((p) => p.id === id)
      if (!atual) throw new ErroGestao('Produto não encontrado.', 404)
      if (atual.imagens.length >= MAX_IMAGENS_LOCAL) {
        throw new ErroGestao(`Limite de ${MAX_IMAGENS_LOCAL} imagens por produto no modo demonstração.`, 400)
      }
      const dataUrl = await redimensionarImagem(arquivo)
      const chave = `loc-img-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
      return comProduto(id, (p) => {
        if (p.imagens.length >= MAX_IMAGENS_LOCAL) {
          throw new ErroGestao(`Limite de ${MAX_IMAGENS_LOCAL} imagens por produto no modo demonstração.`, 400)
        }
        return { ...p, imagens: [...p.imagens, dataUrl], arquivosImagem: [...p.arquivosImagem, chave] }
      })
    },

    async removerImagem(id, arquivo) {
      return comProduto(id, (p) => {
        const pos = p.arquivosImagem.indexOf(arquivo)
        if (pos < 0) throw new ErroGestao('Imagem não encontrada neste produto.', 404)
        return {
          ...p,
          imagens: p.imagens.filter((_, i) => i !== pos),
          arquivosImagem: p.arquivosImagem.filter((_, i) => i !== pos),
        }
      })
    },

    async listarClientes() {
      return lerEstadoLocal()
        .clientes.map((c) => ({ ...c }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    },

    async criarCliente(input) {
      return mutar((estado) => {
        const dados = validarCliente(input, estado.clientes)
        const n = estado.proximoClienteId
        estado.proximoClienteId = n + 1
        const agora = agoraLocalISO()
        const cliente: Cliente = { id: `loc-cli-${n}`, ...dados, cadastradoEm: agora, atualizadoEm: agora }
        estado.clientes.push(cliente)
        return { ...cliente }
      })
    },

    async atualizarCliente(id, input) {
      return mutar((estado) => {
        const pos = estado.clientes.findIndex((c) => c.id === id)
        if (pos < 0) throw new ErroGestao('Cliente não encontrado.', 404)
        const dados = validarCliente(input, estado.clientes, id)
        const cliente: Cliente = { ...estado.clientes[pos], ...dados, atualizadoEm: agoraLocalISO() }
        estado.clientes[pos] = cliente
        // mantém o nome copiado nas vendas coerente com o cadastro atual
        for (const v of estado.vendas) if (v.clienteId === id) v.clienteNome = cliente.nome
        return { ...cliente }
      })
    },

    async excluirCliente(id) {
      mutar((estado) => {
        if (!estado.clientes.some((c) => c.id === id)) throw new ErroGestao('Cliente não encontrado.', 404)
        if (estado.vendas.some((v) => v.clienteId === id)) {
          throw new ErroGestao('Cliente possui vendas registradas.', 409)
        }
        estado.clientes = estado.clientes.filter((c) => c.id !== id)
      })
    },

    async listarVendas() {
      return lerEstadoLocal().vendas.map(paraVenda).sort(ordenarVendas)
    },

    async registrarVenda(input) {
      const publicado = await publicadoOuNulo()
      return mutar((estado) => {
        const pedidoSite = limpar(input.pedidoSite, 40)
        if (pedidoSite) {
          const existente = estado.vendas.find((v) => v.pedidoSite === pedidoSite)
          if (existente) return paraVenda(existente) // idempotente: não duplica nem baixa estoque
        }

        const data = /^\d{4}-\d{2}-\d{2}$/.test(input.data ?? '') ? input.data : hojeISO()
        if (!CANAIS.includes(input.canal)) throw new ErroGestao('Canal de venda inválido.', 400)
        if (!PAGAMENTOS.includes(input.pagamento)) throw new ErroGestao('Forma de pagamento inválida.', 400)
        // crediário (só Gestão): data programada de recebimento obrigatória
        let recebimentoPrevisto: string | null = null
        if (input.pagamento === 'crediario') {
          if (input.canal === 'site') throw new ErroGestao('Forma de pagamento inválida.', 400)
          recebimentoPrevisto = /^\d{4}-\d{2}-\d{2}$/.test(input.recebimentoPrevisto ?? '') ? input.recebimentoPrevisto! : null
          if (!recebimentoPrevisto) throw new ErroGestao('Crediário: informe a data programada de recebimento.', 400)
          if (recebimentoPrevisto < data) {
            throw new ErroGestao('Crediário: a data de recebimento não pode ser anterior à data da venda.', 400)
          }
        }
        if (!Array.isArray(input.itens) || input.itens.length < 1) {
          throw new ErroGestao('Adicione pelo menos um item à venda.', 400)
        }
        if (input.itens.length > 100) throw new ErroGestao('Máximo de 100 itens por venda.', 400)
        // sem o catalogo.json não dá para validar/baixar o estoque dos produtos publicados (crm-N):
        // recusa em vez de gravar como item avulso
        if (!publicado && input.itens.some((i) => /^crm-\d+$/.test(String(i.produtoId)))) {
          throw new ErroGestao('Catálogo publicado indisponível no momento; tente novamente.', 503)
        }

        const produtos = new Map(produtosEfetivosLocais(publicado, estado).map((p) => [p.id, p]))
        const baixas: Record<string, number> = {}
        const itens: VendaItem[] = input.itens.map((i) => {
          const quantidade = Number(i.quantidade)
          if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 9999) {
            throw new ErroGestao('Quantidade inválida (use número inteiro de 1 a 9999).', 400)
          }
          const produto = produtos.get(i.produtoId)
          const nome = produto?.nome ?? limpar(i.produtoNome, 120)
          if (!nome) throw new ErroGestao('Produto não encontrado.', 400)
          const precoVigente = produto ? (produto.precoPromo ?? produto.preco) : NaN
          const precoInformado = i.precoUnitario === undefined ? precoVigente : Number(i.precoUnitario)
          if (!Number.isFinite(precoInformado) || precoInformado < 0) {
            throw new ErroGestao(`Preço unitário inválido para ${nome}.`, 400)
          }
          const precoUnitario = r2(precoInformado)
          // Pedido da vitrine com produto demonstrativo: item avulso, sem mexer no estoque fictício
          // (mesma regra do CRM para ids 'rsn-*'; a vitrine de demonstração não muda para o visitante).
          const avulso = input.canal === 'site' && produto?.origem === 'demonstrativo'
          if (produto && !avulso) baixas[produto.id] = (baixas[produto.id] ?? 0) + quantidade
          return {
            produtoId: produto?.id ?? limpar(i.produtoId, 40),
            produtoNome: nome,
            categoria: produto?.categoria ?? limpar(i.categoria, 40),
            quantidade,
            precoUnitario,
            total: r2(precoUnitario * quantidade),
            tamanho: limpar(i.tamanho, 30),
            cor: limpar(i.cor, 30),
          }
        })

        // valida TODO o estoque antes de alterar qualquer coisa
        for (const [id, qtd] of Object.entries(baixas)) {
          const p = produtos.get(id)!
          if (p.estoque < qtd) {
            throw new ErroGestao(`Estoque insuficiente para ${p.nome} (disponível: ${p.estoque}).`, 409)
          }
        }

        const subtotal = r2(itens.reduce((s, i) => s + i.total, 0))
        const desconto = r2(Math.max(0, Number(input.desconto) || 0))
        const frete = r2(Math.max(0, Number(input.frete) || 0))
        if (desconto > subtotal) throw new ErroGestao('O desconto não pode ser maior que o subtotal.', 400)
        const total = r2(subtotal - desconto + frete)

        // cliente: existente, reaproveitado por e-mail ou criado agora
        let clienteId: string | null = null
        let clienteNome = ''
        const agora = agoraLocalISO()
        if (input.clienteId) {
          const c = estado.clientes.find((x) => x.id === input.clienteId)
          if (!c) throw new ErroGestao('Cliente não encontrado.', 400)
          clienteId = c.id
          clienteNome = c.nome
        } else if (input.cliente && limpar(input.cliente.nome, 120)) {
          const email = limpar(input.cliente.email, 120).toLowerCase()
          const existente = email ? estado.clientes.find((c) => c.email.toLowerCase() === email) : undefined
          if (existente) {
            clienteId = existente.id
            clienteNome = existente.nome
          } else {
            const dados = validarCliente(input.cliente, estado.clientes)
            const n = estado.proximoClienteId
            estado.proximoClienteId = n + 1
            const novo: Cliente = { id: `loc-cli-${n}`, ...dados, cadastradoEm: agora, atualizadoEm: agora }
            estado.clientes.push(novo)
            clienteId = novo.id
            clienteNome = novo.nome
          }
        }

        for (const [id, qtd] of Object.entries(baixas)) ajustarEstoque(estado, id, -qtd)

        const n = estado.proximaVendaId
        estado.proximaVendaId = n + 1
        const venda: VendaArmazenada = {
          id: `loc-v-${n}`,
          data,
          clienteId,
          clienteNome,
          canal: input.canal,
          pagamento: input.pagamento,
          status: 'concluida',
          subtotal,
          desconto,
          frete,
          total,
          pedidoSite,
          observacao: limpar(input.observacao, 300),
          criadoEm: agora,
          atualizadoEm: agora,
          itens,
          baixas,
          recebimentoPrevisto,
          recebido: input.pagamento !== 'crediario',
        }
        estado.vendas.push(venda)
        return paraVenda(venda)
      })
    },

    async cancelarVenda(id) {
      return mutar((estado) => {
        const venda = estado.vendas.find((v) => v.id === id)
        if (!venda) throw new ErroGestao('Venda não encontrada.', 404)
        if (venda.status === 'cancelada') throw new ErroGestao('Esta venda já está cancelada.', 409)
        // devolve exatamente o que esta venda baixou (dados de exemplo não baixaram nada), como
        // diferença sobre o estoque atual: não depende do catalogo.json nem congela o produto
        for (const [pid, qtd] of Object.entries(venda.baixas ?? {})) {
          if (Number.isInteger(qtd) && qtd > 0) ajustarEstoque(estado, pid, qtd)
        }
        venda.baixas = {}
        venda.status = 'cancelada'
        venda.atualizadoEm = agoraLocalISO()
        return paraVenda(venda)
      })
    },

    obterConfiguracoes: configuracoes,

    async salvarConfiguracoes(c) {
      mutar((estado) => {
        if (c.mostrarDemonstrativos !== undefined) {
          estado.configuracoes.mostrarDemonstrativos = !!c.mostrarDemonstrativos
        }
        if (c.estoqueMinimo !== undefined) {
          const n = Number(c.estoqueMinimo)
          if (!Number.isInteger(n) || n < 0 || n > 9999) {
            throw new ErroGestao('Estoque mínimo inválido (use número inteiro de 0 a 9999).', 400)
          }
          estado.configuracoes.estoqueMinimo = n
        }
      })
      return configuracoes()
    },

    async gerarDadosExemplo() {
      const { lista } = await produtosAtuais()
      const ativos = lista.filter((p) => p.ativo)
      const catalogo = ativos.length ? ativos : PRODUCTS.map(demoParaGestao)
      const { aleatorio, ponderado, um } = sorteador(Date.now())

      return mutar((estado) => {
        const agora = agoraLocalISO()
        // clientes fictícios óbvios (reaproveita se já existirem)
        let clientesNovos = 0
        const clientesExemplo: Cliente[] = CIDADES_EXEMPLO.map(([cidade, uf], i) => {
          const num = String(i + 1).padStart(2, '0')
          const email = `cliente${num}@exemplo.com`
          const existente = estado.clientes.find((c) => c.email.toLowerCase() === email)
          if (existente) return existente
          const n = estado.proximoClienteId
          estado.proximoClienteId = n + 1
          clientesNovos += 1
          const novo: Cliente = {
            id: `loc-cli-${n}`,
            nome: `Cliente Exemplo ${num}`,
            email,
            telefone: `(11) 90000-00${num}`,
            cidade,
            uf,
            observacao: 'Dado de exemplo',
            cadastradoEm: agora,
            atualizadoEm: agora,
          }
          estado.clientes.push(novo)
          return novo
        })

        // produtos mais baratos saem com mais frequência (realista para a loja)
        const pesoProduto = catalogo.map((p) => [p, 1 / Math.sqrt(Math.max(30, p.precoPromo ?? p.preco))] as [ProdutoGestao, number])
        const hoje = new Date()
        const rascunhos: Array<Omit<VendaArmazenada, 'id'>> = []
        const TOTAL = 120
        for (let k = 0; k < TOTAL; k++) {
          // mais vendas nos dias recentes (tendência de crescimento)
          const diasAtras = Math.floor(180 * Math.pow(aleatorio(), 1.25))
          const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - diasAtras)
          dia.setHours(9 + Math.floor(aleatorio() * 12), Math.floor(aleatorio() * 60), Math.floor(aleatorio() * 60))
          // vendas de "hoje" nunca ficam no futuro
          if (dia.getTime() > hoje.getTime()) dia.setTime(hoje.getTime() - Math.floor(aleatorio() * 3600_000))
          const canal = ponderado<Canal>([
            ['loja_fisica', 35], ['site', 20], ['whatsapp', 25], ['instagram', 15], ['outro', 5],
          ])
          const pagamento = ponderado<Pagamento>([
            ['pix', 35], ['credito', 35], ['debito', 15], ['dinheiro', 10], ['boleto', 3], ['outro', 2],
          ])
          const qtdItens = ponderado<number>([[1, 65], [2, 25], [3, 10]])
          const itens: VendaItem[] = []
          for (let j = 0; j < qtdItens; j++) {
            const p = ponderado(pesoProduto)
            if (itens.some((i) => i.produtoId === p.id)) continue
            const quantidade = aleatorio() < 0.85 ? 1 : 2
            const precoUnitario = r2(p.precoPromo ?? p.preco)
            itens.push({
              produtoId: p.id,
              produtoNome: p.nome,
              categoria: p.categoria,
              quantidade,
              precoUnitario,
              total: r2(precoUnitario * quantidade),
              tamanho: p.tamanhos.length ? um(p.tamanhos) : '',
              cor: p.cores.length ? um(p.cores) : '',
            })
          }
          const subtotal = r2(itens.reduce((s, i) => s + i.total, 0))
          const desconto = aleatorio() < 0.2 ? r2(subtotal * (0.05 + aleatorio() * 0.05)) : 0
          const frete =
            canal === 'site'
              ? subtotal >= 599 ? 0 : 29.9
              : canal === 'whatsapp' || canal === 'instagram'
                ? aleatorio() < 0.5 ? 19.9 : 0
                : 0
          const cliente = aleatorio() < 0.82 ? um(clientesExemplo) : null
          const criadoEm = agoraLocalISO(dia)
          rascunhos.push({
            data: hojeISO(dia),
            clienteId: cliente?.id ?? null,
            clienteNome: cliente?.nome ?? '',
            canal,
            pagamento,
            status: aleatorio() < 0.04 ? 'cancelada' : 'concluida',
            subtotal,
            desconto,
            frete,
            total: r2(subtotal - desconto + frete),
            pedidoSite: '',
            observacao: 'Dado de exemplo',
            criadoEm,
            atualizadoEm: criadoEm,
            itens,
            baixas: {}, // dados de exemplo NÃO mexem no estoque
          })
        }
        rascunhos.sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
        for (const r of rascunhos) {
          const n = estado.proximaVendaId
          estado.proximaVendaId = n + 1
          estado.vendas.push({ id: `loc-v-${n}`, ...r })
        }
        return { vendas: rascunhos.length, clientes: clientesNovos }
      })
    },

    async limparDadosLocais() {
      try {
        window.localStorage.removeItem(CHAVE_LOCAL)
      } catch {
        throw new ErroGestao('Não foi possível apagar os dados deste navegador.', 0)
      }
    },
  }
}
