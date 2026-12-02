import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  countActiveFilters,
  DEFAULT_FILTERS,
  parseFilters,
  serializeFilters,
  type ShopFilters,
} from '@/utils/products'

/**
 * Estado dos filtros da vitrine, guardado na URL (?categoria=...&q=...).
 * Assim a navegação (header, cards de categoria, links) e o botão "voltar" funcionam
 * sem recarregar a página.
 */
export function useShopFilters() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => parseFilters(params), [params])

  const update = useCallback(
    (patch: Partial<ShopFilters>) => {
      setParams((prev) => serializeFilters({ ...parseFilters(prev), ...patch }), { replace: true })
    },
    [setParams],
  )

  const clear = useCallback(() => {
    setParams(
      (prev) => serializeFilters({ ...DEFAULT_FILTERS, sort: parseFilters(prev).sort }),
      { replace: true },
    )
  }, [setParams])

  return { filters, update, clear, activeCount: countActiveFilters(filters) }
}
