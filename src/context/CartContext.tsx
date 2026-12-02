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
import { SITE } from '@/config/site'
import type { CartItem, CartLine, Product } from '@/types'
import { currentPrice } from '@/utils/format'
import { getProductById } from '@/utils/products'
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
  | { type: 'clear' }

const stockOf = (productId: string): number => getProductById(productId)?.stock ?? 0

function reducer(state: CartItem[], action: Action): CartItem[] {
  switch (action.type) {
    case 'add': {
      const existing = state.find((i) => i.key === action.item.key)
      const max = stockOf(action.item.productId)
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
            ? { ...i, quantity: Math.min(Math.max(action.quantity, 0), stockOf(i.productId)) }
            : i,
        )
        .filter((i) => i.quantity > 0)
    }
    case 'hydrate':
      return action.items
    case 'clear':
      return []
  }
}

/** Valida o que veio do localStorage (dados antigos, adulterados ou de produtos removidos). */
function sanitize(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return []
  const out = new Map<string, CartItem>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const it = entry as Partial<CartItem>
    const product = typeof it.productId === 'string' ? getProductById(it.productId) : undefined
    if (!product) continue
    const size = typeof it.size === 'string' ? it.size : undefined
    const color = typeof it.color === 'string' ? it.color : undefined
    const quantity = Math.min(Math.max(1, Math.floor(Number(it.quantity) || 1)), product.stock)
    const key = makeCartKey(product.id, size, color)
    const prev = out.get(key)
    out.set(key, {
      key,
      productId: product.id,
      size,
      color,
      quantity: Math.min((prev?.quantity ?? 0) + quantity, product.stock),
    })
  }
  return Array.from(out.values())
}

const loadCart = (): CartItem[] => sanitize(readJSON<unknown>(SITE.storage.cart, []))

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(reducer, undefined, loadCart)
  const { show } = useToast()
  const { openCart } = useUI()
  const itemsRef = useRef(items)

  useEffect(() => {
    itemsRef.current = items
    writeJSON(SITE.storage.cart, items)
  }, [items])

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
      const size = options.size ?? product.sizes?.[0]
      const color = options.color ?? product.colors?.[0]?.name
      const quantity = Math.max(1, Math.floor(options.quantity ?? 1))
      const key = makeCartKey(product.id, size, color)
      const current = itemsRef.current.find((i) => i.key === key)?.quantity ?? 0

      if (current >= product.stock) {
        show({
          tone: 'info',
          title: 'Limite do estoque demonstrativo',
          message: `Você já tem todas as ${product.stock} unidades fictícias desta peça na sacola.`,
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
      return { ok: true, capped: current + quantity > product.stock }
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
    const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0)
    const savings = lines.reduce((sum, l) => sum + l.lineSavings, 0)
    const count = lines.reduce((sum, l) => sum + l.quantity, 0)
    return { items, lines, count, subtotal, savings, total: subtotal }
  }, [items])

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
