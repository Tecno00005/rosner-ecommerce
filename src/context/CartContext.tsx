import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react'
import {
  getCatalogoIndisponivel,
  getCatalogoPronto,
  useCatalogoIndisponivel,
  useCatalogoPronto,
  useVersaoCatalogo,
} from '@/catalog/store'
import { SITE } from '@/config/site'
import type { CartItem, CartLine, Product } from '@/types'
import { currentPrice } from '@/utils/format'
import { getProductById, variantStock } from '@/utils/products'
import { readJSON, writeJSON } from '@/utils/storage'
import { useToast } from './ToastContext'
import { useUI } from './UIContext'

export interface AddOptions {
  size?: string
  color?: string
  quantity?: number
}

export interface AddResult {
  ok: boolean
  capped: boolean
}

interface CartState {
  items: CartItem[]
  lines: CartLine[]
  count: number
  subtotal: number
  savings: number
  total: number
}

interface CartActions {
  addItem: (product: Product, options?: AddOptions) => AddResult
  removeItem: (key: string) => void
  setQuantity: (key: string, quantity: number) => void
  clear: () => void
}

type CartContextValue = CartState & CartActions

/*
 * Dois contextos: as AÇÕES têm identidade estável (os cards da vitrine só precisam delas e
 * não re-renderizam quando a sacola muda); o ESTADO é consumido por header, sacola e checkout.
 */
const CartStateContext = createContext<CartState | null>(null)
const CartActionsContext = createContext<CartActions | null>(null)

export const makeCartKey = (productId: string, size?: string, color?: string): string =>
  [productId, size ?? '', color ?? ''].join('|')

type Action =
  | { type: 'add'; item: CartItem }
  | { type: 'remove'; key: string }
  | { type: 'set'; key: string; quantity: number }
  | { type: 'hydrate'; items: CartItem[] }
  | { type: 'revalidate'; strict: boolean }
  | { type: 'clear' }

/**
 * Catálogo confirmado: carregou E a fonte respondeu. Se a leitura falhou (lista = cache ou vazia),
 * a sacola não descarta itens desconhecidos: eles voltam quando o catálogo carregar de novo.
 */
const catalogoConfirmado = (): boolean => getCatalogoPronto() && !getCatalogoIndisponivel()

/**
 * Estoque da peça. Produto desconhecido: 0 quando o catálogo foi confirmado; enquanto carrega,
 * sem limite (o item pode ser um produto cadastrado que ainda vai chegar — não é descartado).
 */
const stockOf = (productId: string, size?: string, color?: string): number => {
  const product = getProductById(productId)
  if (product) return variantStock(product, size, color)
  return catalogoConfirmado() ? 0 : Number.POSITIVE_INFINITY
}

const sameItems = (a: CartItem[], b: CartItem[]): boolean =>
  a.length === b.length &&
  a.every((x, i) => {
    const y = b[i]
    return x.key === y.key && x.productId === y.productId && x.size === y.size && x.color === y.color && x.quantity === y.quantity
  })

function reducer(state: CartItem[], action: Action): CartItem[] {
  switch (action.type) {
    case 'add': {
      const existing = state.find((i) => i.key === action.item.key)
      const max = stockOf(action.item.productId, action.item.size, action.item.color)
      if (existing) {
        return state.map((i) =>
          i.key === existing.key
            ? { ...i, quantity: Math.min(i.quantity + action.item.quantity, max) }
            : i,
        )
      }
      return [...state, { ...action.item, quantity: Math.min(action.item.quantity, max) }]
    }
    case 'remove':
      return state.filter((i) => i.key !== action.key)
    case 'set': {
      return state
        .map((i) =>
          i.key === action.key
            ? { ...i, quantity: Math.min(Math.max(action.quantity, 0), stockOf(i.productId, i.size, i.color)) }
            : i,
        )
        .filter((i) => i.quantity > 0)
    }
    case 'hydrate':
      return action.items
    case 'revalidate': {
      // mesmo array quando nada muda: o React descarta o re-render (sem loop)
      const next = sanitize(state, action.strict)
      return sameItems(state, next) ? state : next
    }
    case 'clear':
      return []
  }
}

/**
 * Valida o que veio do localStorage (dados antigos, adulterados ou de produtos removidos).
 * `strict` = catálogo final carregado: remove produtos inexistentes e limita ao estoque. Antes
 * disso, itens de produtos ainda desconhecidos são preservados (sem limite de estoque conhecido).
 */
function sanitize(raw: unknown, strict: boolean): CartItem[] {
  if (!Array.isArray(raw)) return []
  const out = new Map<string, CartItem>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const it = entry as Partial<CartItem>
    if (typeof it.productId !== 'string' || !it.productId) continue
    const product = getProductById(it.productId)
    if (!product && strict) continue
    const productId = product ? product.id : it.productId
    const size = typeof it.size === 'string' ? it.size : undefined
    const color = typeof it.color === 'string' ? it.color : undefined
    // com grade, o limite é o estoque daquela cor × tamanho (combinação que sumiu = sai da sacola)
    const stock = product ? variantStock(product, size, color) : Number.POSITIVE_INFINITY
    const quantity = Math.min(Math.max(1, Math.floor(Number(it.quantity) || 1)), stock)
    if (quantity <= 0) continue // estoque zerado: a peça sai da sacola
    const key = makeCartKey(productId, size, color)
    const prev = out.get(key)
    out.set(key, {
      key,
      productId,
      size,
      color,
      quantity: Math.min((prev?.quantity ?? 0) + quantity, stock),
    })
  }
  return Array.from(out.values())
}

const loadCart = (): CartItem[] =>
  sanitize(readJSON<unknown>(SITE.storage.cart, []), catalogoConfirmado())

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(reducer, undefined, loadCart)
  const { show } = useToast()
  const { openCart } = useUI()
  const itemsRef = useRef(items)
  const versao = useVersaoCatalogo()
  const pronto = useCatalogoPronto()
  const indisponivel = useCatalogoIndisponivel()

  useEffect(() => {
    itemsRef.current = items
    writeJSON(SITE.storage.cart, items)
  }, [items])

  // Catálogo trocou ou terminou de carregar: revalida a sacola (remove inexistentes e limita ao
  // estoque só quando o catálogo final está confirmado). Idempotente — seguro no StrictMode.
  useEffect(() => {
    dispatch({ type: 'revalidate', strict: pronto && !indisponivel })
  }, [pronto, indisponivel, versao])

  // Sincroniza o carrinho entre abas do navegador.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SITE.storage.cart) dispatch({ type: 'hydrate', items: loadCart() })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const addItem = useCallback(
    (product: Product, options: AddOptions = {}): AddResult => {
      const color = options.color ?? product.colors?.[0]?.name
      // com grade, o tamanho padrão é o primeiro disponível na cor escolhida
      const size =
        options.size ??
        (product.variants?.length
          ? product.variants.find((v) => v.color === color && v.stock > 0)?.size
          : product.sizes?.[0])
      const quantity = Math.max(1, Math.floor(options.quantity ?? 1))
      const key = makeCartKey(product.id, size, color)
      const current = itemsRef.current.find((i) => i.key === key)?.quantity ?? 0
      const stock = variantStock(product, size, color)
      const real = !!product.variants?.length

      if (current >= stock) {
        show({
          tone: 'info',
          title: stock <= 0 ? 'Indisponível' : 'Limite do estoque',
          message:
            stock <= 0
              ? `${[product.name, color, size].filter(Boolean).join(' · ')} está esgotado.`
              : stock === 1
                ? `A única unidade disponível${real ? ' nesta cor e tamanho' : ''} já está na sacola.`
                : `Você já tem na sacola as ${stock} unidades disponíveis${real ? ' nesta cor e tamanho' : ' desta peça'}.`,
          image: product.image,
        })
        return { ok: false, capped: true }
      }

      dispatch({ type: 'add', item: { key, productId: product.id, quantity, size, color } })
      show({
        tone: 'success',
        title: 'Adicionado à sacola',
        message: [product.name, size, color].filter(Boolean).join(' · '),
        image: product.image,
        action: { label: 'Ver sacola', onClick: openCart },
      })
      return { ok: true, capped: current + quantity > stock }
    },
    [show, openCart],
  )

  const removeItem = useCallback((key: string) => dispatch({ type: 'remove', key }), [])
  const setQuantity = useCallback(
    (key: string, quantity: number) => dispatch({ type: 'set', key, quantity }),
    [],
  )
  const clear = useCallback(() => dispatch({ type: 'clear' }), [])

  const actions = useMemo<CartActions>(
    () => ({ addItem, removeItem, setQuantity, clear }),
    [addItem, removeItem, setQuantity, clear],
  )

  const state = useMemo<CartState>(() => {
    const lines: CartLine[] = items.flatMap((item) => {
      const product = getProductById(item.productId)
      if (!product) return []
      const unitPrice = currentPrice(product)
      return [
        {
          ...item,
          product,
          unitPrice,
          lineTotal: unitPrice * item.quantity,
          lineSavings: (product.price - unitPrice) * item.quantity,
        },
      ]
    })
    // centavos arredondados: evita 598,9999... e frete cobrado em subtotal de R$ 599,00
    const subtotal = Math.round(lines.reduce((sum, l) => sum + l.lineTotal, 0) * 100) / 100
    const savings = Math.round(lines.reduce((sum, l) => sum + l.lineSavings, 0) * 100) / 100
    const count = lines.reduce((sum, l) => sum + l.quantity, 0)
    return { items, lines, count, subtotal, savings, total: subtotal }
  }, [items, versao]) // versao: preço/estoque/nome das linhas acompanham o catálogo atual

  return (
    <CartActionsContext.Provider value={actions}>
      <CartStateContext.Provider value={state}>{children}</CartStateContext.Provider>
    </CartActionsContext.Provider>
  )
}

export function useCartState(): CartState {
  const ctx = useContext(CartStateContext)
  if (!ctx) throw new Error('useCartState deve ser usado dentro de <CartProvider>')
  return ctx
}

export function useCartActions(): CartActions {
  const ctx = useContext(CartActionsContext)
  if (!ctx) throw new Error('useCartActions deve ser usado dentro de <CartProvider>')
  return ctx
}

/** Estado + ações (para componentes que precisam dos dois: sacola, checkout). */
export function useCart(): CartContextValue {
  return { ...useCartState(), ...useCartActions() }
}
