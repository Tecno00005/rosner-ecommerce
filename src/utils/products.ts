import { PRODUCTS } from '@/data/products'
import { CATEGORY_IDS, CATEGORY_MAP } from '@/data/categories'
import type { CategoryId, Product, SortOption } from '@/types'
import { currentPrice, isOnSale, normalizeText } from './format'

/* ───────────── Acesso ───────────── */

const BY_ID = new Map(PRODUCTS.map((p) => [p.id, p]))
const BY_SLUG = new Map(PRODUCTS.map((p) => [p.slug, p]))

export const getProductById = (id: string): Product | undefined => BY_ID.get(id)
export const getProductBySlug = (slug: string): Product | undefined => BY_SLUG.get(slug)

/**
 * Curadorias da home (Selection, New Drop, Mais desejados) refletem o posicionamento
 * masculino da ROSNER: peças femininas continuam no catálogo, busca e filtros da /loja,
 * mas não entram nas vitrines editoriais.
 */
export const isHomeCurated = (p: Product): boolean => p.gender !== 'feminino'

export const getSelection = (): Product[] => PRODUCTS.filter((p) => p.selection && isHomeCurated(p))

export const getNewArrivals = (limit = 12): Product[] =>
  [...PRODUCTS]
    .filter((p) => p.isNew && isHomeCurated(p))
    .sort((a, b) => b.releasedAt.localeCompare(a.releasedAt))
    .slice(0, limit)

/** "Os mais desejados" da home: fora da Selection, abaixo de R$ 3.000, por popularidade. */
export const getMostWanted = (limit = 8): Product[] =>
  [...PRODUCTS]
    .filter((p) => !p.selection && p.price < 3000 && isHomeCurated(p))
    .sort((a, b) => b.reviews * b.rating - a.reviews * a.rating)
    .slice(0, limit)

export function getRelated(product: Product, limit = 4): Product[] {
  return PRODUCTS.filter((p) => p.id !== product.id)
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

export const ALL_BRANDS: string[] = Array.from(new Set(PRODUCTS.map((p) => p.brand))).sort(
  (a, b) => a.localeCompare(b, 'pt-BR'),
)

const prices = PRODUCTS.map(currentPrice)
export const PRICE_BOUNDS = {
  min: Math.floor(Math.min(...prices) / 10) * 10,
  max: Math.ceil(Math.max(...prices) / 500) * 500,
}

const haystack = (p: Product): string =>
  normalizeText(
    `${p.name} ${p.brand} ${CATEGORY_MAP[p.category].name} ${p.subcategory} ${p.gender}`,
  )

const HAYSTACKS = new Map(PRODUCTS.map((p) => [p.id, haystack(p)]))

export function matchesQuery(p: Product, q: string): boolean {
  const tokens = normalizeText(q).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  const hay = HAYSTACKS.get(p.id) ?? haystack(p)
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
  return {
    q: sp.get('q') ?? '',
    categories: list('categoria').filter((c): c is CategoryId =>
      (CATEGORY_IDS as string[]).includes(c),
    ),
    brands: list('marca').filter((b) => ALL_BRANDS.includes(b)),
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
