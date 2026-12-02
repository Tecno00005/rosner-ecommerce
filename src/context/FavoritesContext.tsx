import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { SITE } from '@/config/site'
import type { Product } from '@/types'
import { getProductById } from '@/utils/products'
import { readJSON, writeJSON } from '@/utils/storage'
import { useToast } from './ToastContext'

interface FavoritesContextValue {
  ids: string[]
  count: number
  isFavorite: (id: string) => boolean
  toggle: (product: Product) => void
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null)

function load(): string[] {
  const raw = readJSON<unknown>(SITE.storage.favorites, [])
  if (!Array.isArray(raw)) return []
  return Array.from(
    new Set(raw.filter((id): id is string => typeof id === 'string' && !!getProductById(id))),
  )
}

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(load)
  const { show } = useToast()

  useEffect(() => {
    writeJSON(SITE.storage.favorites, ids)
  }, [ids])

  const toggle = useCallback(
    (product: Product) => {
      const exists = ids.includes(product.id)
      setIds(exists ? ids.filter((id) => id !== product.id) : [...ids, product.id])
      show({
        tone: exists ? 'info' : 'success',
        title: exists ? 'Removido dos favoritos' : 'Salvo nos favoritos',
        message: product.name,
        image: product.image,
        action: exists ? undefined : { label: 'Ver favoritos', to: '/favoritos' },
        duration: 3200,
      })
    },
    [ids, show],
  )

  const value = useMemo<FavoritesContextValue>(
    () => ({
      ids,
      count: ids.length,
      isFavorite: (id: string) => ids.includes(id),
      toggle,
    }),
    [ids, toggle],
  )

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>
}

export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext)
  if (!ctx) throw new Error('useFavorites deve ser usado dentro de <FavoritesProvider>')
  return ctx
}
