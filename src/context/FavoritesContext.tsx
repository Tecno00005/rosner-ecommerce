import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getCatalogoPronto, useCatalogoPronto, useVersaoCatalogo } from '@/catalog/store'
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

/**
 * Ids válidos e sem repetição. Enquanto o catálogo final não carregou (`strict` = false), ids
 * desconhecidos são mantidos: podem ser produtos cadastrados que ainda vão chegar do loader.
 */
function sanitizeIds(raw: unknown, strict: boolean): string[] {
  if (!Array.isArray(raw)) return []
  return Array.from(
    new Set(
      raw.filter(
        (id): id is string => typeof id === 'string' && !!id && (!strict || !!getProductById(id)),
      ),
    ),
  )
}

const load = (): string[] =>
  sanitizeIds(readJSON<unknown>(SITE.storage.favorites, []), getCatalogoPronto())

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(load)
  const { show } = useToast()
  const versao = useVersaoCatalogo()
  const pronto = useCatalogoPronto()

  useEffect(() => {
    writeJSON(SITE.storage.favorites, ids)
  }, [ids])

  // Catálogo final carregado (ou alterado): descarta favoritos de produtos que não existem mais.
  // Devolve o mesmo array quando nada muda — sem re-render nem loop (idempotente no StrictMode).
  useEffect(() => {
    if (!pronto) return
    setIds((prev) => {
      const next = sanitizeIds(prev, true)
      return next.length === prev.length ? prev : next
    })
  }, [pronto, versao])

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

  const value = useMemo<FavoritesContextValue>(() => {
    void versao // contador acompanha o catálogo atual
    return {
      ids,
      // só conta peças conhecidas (ids pendentes do carregamento não inflam o contador)
      count: ids.filter((id) => !!getProductById(id)).length,
      isFavorite: (id: string) => ids.includes(id),
      toggle,
    }
  }, [ids, toggle, versao])

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>
}

export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext)
  if (!ctx) throw new Error('useFavorites deve ser usado dentro de <FavoritesProvider>')
  return ctx
}
