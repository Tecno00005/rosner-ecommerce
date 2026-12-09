import { getCatalogo, getVersaoCatalogo } from '@/catalog/store'
import { CATEGORY_IDS, CATEGORY_MAP } from '@/data/categories'
import type { CategoryId, Product, SortOption } from '@/types'
import { currentPrice, isOnSale, normalizeText } from './format'

/* ───────────── Índices do catálogo ───────────── */

interface Indices {
  versao: number
  lista: Product[]
  byId: Map<string, Product>
  bySlug: Map<string, Product>
  haystacks: Map<string, string>
  brands?: string[]
  priceBounds?: { min: number; max: number }
}

const haystack = (p: Product): string =>
  normalizeText(
    `${p.name} ${p.brand} ${CATEGORY_MAP[p.category]?.name ?? ''} ${p.subcategory} ${p.gender}`,
  )

let indices: Indices | null = null

/**
 * Índices recalculados sob demanda: só quando a versão do catálogo (ou a própria lista) muda —
 * nunca a cada chamada. Marcas e faixa de preço são calculadas na primeira leitura.
 */
function getIndices(): Indices {
  const versao = getVersaoCatalogo()
  const lista = getCatalogo()
  if (indices && indices.versao === versao && indices.lista === lista) return indices
  indices = {
    versao,
    lista,
    byId: new Map(lista.map((p) => [p.id, p])),
    bySlug: new Map(lista.map((p) => [p.slug, p])),
    haystacks: new Map(lista.map((p) => [p.id, haystack(p)])),
  }
  return indices
}

/* ───────────── Acesso ───────────── */

export const getProductById = (id: string): Product | undefined => getIndices().byId.get(id)
export const getProductBySlug = (slug: string): Product | undefined => getIndices().bySlug.get(slug)

/**
 * Curadorias da home (Selection, New Drop, Mais desejados) refletem o posicionamento
 * masculino da ROSNER: peças femininas continuam no catálogo, busca e filtros da /loja,
 * mas não entram nas vitrines editoriais.
 */
export const isHomeCurated = (p: Product): boolean => p.gender !== 'feminino'

export const getSelection = (): Product[] =>
  getCatalogo().filter((p) => p.selection && isHomeCurated(p))

export const getNewArrivals = (limit = 12): Product[] =>
  [...getCatalogo()]
    .filter((p) => p.isNew && isHomeCurated(p))
    .sort((a, b) => b.releasedAt.localeCompare(a.releasedAt))
    .slice(0, limit)

/** "Os mais desejados" da home: fora da Selection, abaixo de R$ 3.000, por popularidade. */
export const getMostWanted = (limit = 8): Product[] =>
  [...getCatalogo()]
    .filter((p) => !p.selection && p.price < 3000 && isHomeCurated(p))
    .sort((a, b) => b.reviews * b.rating - a.reviews * a.rating)
    .slice(0, limit)

export function getRelated(product: Product, limit = 4): Product[] {
  return getCatalogo()
    .filter((p) => p.id !== product.id)
    .map((p) => ({
      p,
      score:
        (p.category === product.category ? 4 : 0) +
        (p.brand === product.brand ? 2 : 0) +
        (p.gender === product.gender ? 1 : 0),
    }))
    .sort((a, b) => b.score - a.score || b.p.rating - a.p.rating)
    .slice(0, limit)
    .map((x) => x.p)
}

/* ───────────── Filtros ───────────── */

export interface ShopFilters {
  q: string
  categories: CategoryId[]
  brands: string[]
  min: number | null
  max: number | null
  sort: SortOption
  onlySale: boolean
  onlyNew: boolean
}

export const DEFAULT_FILTERS: ShopFilters = {
  q: '',
  categories: [],
  brands: [],
  min: null,
  max: null,
  sort: 'relevance',
  onlySale: false,
  onlyNew: false,
}

/** Marcas presentes no catálogo atual, em ordem alfabética (pt-BR). */
export function getAllBrands(): string[] {
  const idx = getIndices()
  if (!idx.brands) {
    idx.brands = Array.from(new Set(idx.lista.map((p) => p.brand))).sort((a, b) =>
      a.localeCompare(b, 'pt-BR'),
    )
  }
  return idx.brands
}

/** Limites do controle de preço (arredondados), calculados sobre o catálogo atual. */
export function getPriceBounds(): { min: number; max: number } {
  const idx = getIndices()
  if (!idx.priceBounds) {
    const prices = idx.lista.map(currentPrice).filter((n) => Number.isFinite(n) && n > 0)
    // escala logarítmica do slider: mínimo > 0 e máximo > mínimo, mesmo com catálogo atípico
    const min = prices.length ? Math.max(10, Math.floor(Math.min(...prices) / 10) * 10) : 10
    const maxBruto = prices.length ? Math.ceil(Math.max(...prices) / 500) * 500 : 500
    idx.priceBounds = { min, max: maxBruto > min ? maxBruto : Math.ceil((min + 1) / 500) * 500 }
  }
  return idx.priceBounds
}

export function matchesQuery(p: Product, q: string): boolean {
  const tokens = normalizeText(q).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  const hay = getIndices().haystacks.get(p.id) ?? haystack(p)
  return tokens.every((t) => hay.includes(t))
}

export function filterProducts(products: Product[], f: ShopFilters): Product[] {
  return products.filter((p) => {
    if (f.q && !matchesQuery(p, f.q)) return false
    if (f.categories.length && !f.categories.includes(p.category)) return false
    if (f.brands.length && !f.brands.includes(p.brand)) return false
    const price = currentPrice(p)
    if (f.min !== null && price < f.min) return false
    if (f.max !== null && price > f.max) return false
    if (f.onlySale && !isOnSale(p)) return false
    if (f.onlyNew && !p.isNew) return false
    return true
  })
}

const relevanceScore = (p: Product): number =>
  (p.selection ? 3 : 0) + (p.isNew ? 2 : 0) + (isOnSale(p) ? 1 : 0) + p.rating / 5

export function sortProducts(products: Product[], sort: SortOption): Product[] {
  const list = [...products]
  switch (sort) {
    case 'price-asc':
      return list.sort((a, b) => currentPrice(a) - currentPrice(b))
    case 'price-desc':
      return list.sort((a, b) => currentPrice(b) - currentPrice(a))
    case 'newest':
      return list.sort((a, b) => b.releasedAt.localeCompare(a.releasedAt))
    default:
      return list.sort((a, b) => relevanceScore(b) - relevanceScore(a) || a.id.localeCompare(b.id))
  }
}

export const countActiveFilters = (f: ShopFilters): number =>
  (f.q ? 1 : 0) +
  f.categories.length +
  f.brands.length +
  (f.min !== null || f.max !== null ? 1 : 0) +
  (f.onlySale ? 1 : 0) +
  (f.onlyNew ? 1 : 0)

/* ───────────── URL <-> filtros ───────────── */

const VALID_SORTS: SortOption[] = ['relevance', 'price-asc', 'price-desc', 'newest']

export function parseFilters(sp: URLSearchParams): ShopFilters {
  const list = (key: string) =>
    (sp.get(key) ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  const num = (key: string) => {
    const raw = sp.get(key)
    if (raw === null || raw === '') return null
    const n = Number(raw)
    return Number.isFinite(n) ? n : null
  }
  const sort = sp.get('ordem') as SortOption | null
  const brands = getAllBrands()
  return {
    q: sp.get('q') ?? '',
    categories: list('categoria').filter((c): c is CategoryId =>
      (CATEGORY_IDS as string[]).includes(c),
    ),
    brands: list('marca').filter((b) => brands.includes(b)),
    min: num('min'),
    max: num('max'),
    sort: sort && VALID_SORTS.includes(sort) ? sort : 'relevance',
    onlySale: sp.get('promo') === '1',
    onlyNew: sp.get('novidades') === '1',
  }
}

export function serializeFilters(f: ShopFilters): URLSearchParams {
  const sp = new URLSearchParams()
  if (f.q.trim()) sp.set('q', f.q)
  if (f.categories.length) sp.set('categoria', f.categories.join(','))
  if (f.brands.length) sp.set('marca', f.brands.join(','))
  if (f.min !== null) sp.set('min', String(f.min))
  if (f.max !== null) sp.set('max', String(f.max))
  if (f.sort !== 'relevance') sp.set('ordem', f.sort)
  if (f.onlySale) sp.set('promo', '1')
  if (f.onlyNew) sp.set('novidades', '1')
  return sp
}

/* ───────────── Pedido ───────────── */

export function generateOrderNumber(): string {
  const n = Math.floor(100000 + Math.random() * 900000)
  return `RSN-${new Date().getFullYear()}-${n}`
}

/**
 * Estoque de uma combinação cor × tamanho. Produto sem grade (sem `variants`): estoque do produto.
 * Com grade e combinação inexistente: 0. Tamanho único é gravado como '' ou 'ÚNICO'.
 */
export function variantStock(product: Product, size?: string, color?: string): number {
  if (!product.variants?.length) return product.stock
  const v = product.variants.find((x) => x.color === (color ?? '') && x.size === (size ?? ''))
  return v ? v.stock : 0
}

/** Estoque disponível de cada tamanho para uma cor (grade). */
export const sizeStockForColor = (product: Product, color?: string): Map<string, number> =>
  new Map((product.variants ?? []).filter((v) => v.color === color).map((v) => [v.size, v.stock]))

/** Foto de capa da cor escolhida (grade com fotos por cor); senão a capa do produto. */
export const imageForColor = (product: Product, color?: string): string =>
  product.colors?.find((c) => c.name === color)?.gallery?.[0] ?? product.image
