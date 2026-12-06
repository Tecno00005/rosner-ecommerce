import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useVersaoCatalogo } from '@/catalog/store'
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
  // parseFilters valida as marcas contra o catálogo atual: refaz quando ele muda
  const versao = useVersaoCatalogo()
  const filters = useMemo(() => {
    void versao
    return parseFilters(params)
  }, [params, versao])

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
