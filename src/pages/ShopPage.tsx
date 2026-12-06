import { AnimatePresence, motion, useIsPresent } from 'framer-motion'
import { SearchX, SlidersHorizontal, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useCatalogo } from '@/catalog/store'
import { CATEGORY_MAP } from '@/data/categories'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useEscape } from '@/hooks/useEscape'
import { useShopFilters } from '@/hooks/useShopFilters'
import type { SortOption } from '@/types'
import { filterProducts, sortProducts } from '@/utils/products'
import { pad } from '@/utils/format'
import Filters from '@/components/Filters'
import ProductGrid from '@/components/ProductGrid'
import Button from '@/components/ui/Button'
import { EASE_OUT } from '@/components/ui/Reveal'

const PAGE_SIZE = 12

const SORTS: Array<{ value: SortOption; label: string }> = [
  { value: 'relevance', label: 'Relevância' },
  { value: 'price-asc', label: 'Menor preço' },
  { value: 'price-desc', label: 'Maior preço' },
  { value: 'newest', label: 'Novidades' },
]

const brl0 = (n: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(n)

export default function ShopPage() {
  const { filters, update, clear, activeCount } = useShopFilters()
  // Durante a saída da rota (AnimatePresence mode="wait"), a página segue montada ~220 ms com a
  // URL antiga congelada: um setSearchParams atrasado (busca com debounce, slider de preço)
  // substituiria a nova entrada do histórico e cancelaria a navegação. Fora de cena, não grava.
  const isPresent = useIsPresent()
  const presentRef = useRef(isPresent)
  presentRef.current = isPresent
  const updateIfPresent = useCallback<typeof update>(
    (patch) => {
      if (presentRef.current) update(patch)
    },
    [update],
  )
  const [loading, setLoading] = useState(true)
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [drawer, setDrawer] = useState(false)

  const catalogo = useCatalogo()
  const results = useMemo(
    () => sortProducts(filterProducts(catalogo, filters), filters.sort),
    [catalogo, filters],
  )

  const single = filters.categories.length === 1 ? CATEGORY_MAP[filters.categories[0]] : null
  const title = single ? single.name : filters.q ? `“${filters.q}”` : 'A Coleção'
  useDocumentTitle(single ? single.name : filters.q ? `Busca: ${filters.q}` : 'Coleção')

  // Skeleton de carregamento inicial da vitrine.
  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 380)
    return () => window.clearTimeout(t)
  }, [])

  // Volta para a primeira página de resultados a cada mudança de filtro.
  const filterKey = JSON.stringify(filters)
  useEffect(() => setVisible(PAGE_SIZE), [filterKey])

  // Trava a rolagem enquanto o painel de filtros (mobile) está aberto.
  useEffect(() => {
    document.documentElement.classList.toggle('is-locked', drawer)
    return () => document.documentElement.classList.remove('is-locked')
  }, [drawer])
  useEscape(drawer, () => setDrawer(false))

  const chips: Array<{ key: string; label: string; remove: () => void }> = []
  if (filters.q)
    chips.push({ key: 'q', label: `Busca: ${filters.q}`, remove: () => update({ q: '' }) })
  filters.categories.forEach((c) =>
    chips.push({
      key: `c-${c}`,
      label: CATEGORY_MAP[c].name,
      remove: () => update({ categories: filters.categories.filter((x) => x !== c) }),
    }),
  )
  filters.brands.forEach((b) =>
    chips.push({
      key: `b-${b}`,
      label: b,
      remove: () => update({ brands: filters.brands.filter((x) => x !== b) }),
    }),
  )
  if (filters.min !== null || filters.max !== null) {
    const label =
      filters.min !== null && filters.max !== null
        ? `${brl0(filters.min)} – ${brl0(filters.max)}`
        : filters.min !== null
          ? `Acima de ${brl0(filters.min)}`
          : `Até ${brl0(filters.max as number)}`
    chips.push({ key: 'price', label, remove: () => update({ min: null, max: null }) })
  }
  if (filters.onlySale)
    chips.push({ key: 'sale', label: 'Promoções', remove: () => update({ onlySale: false }) })
  if (filters.onlyNew)
    chips.push({ key: 'new', label: 'Novidades', remove: () => update({ onlyNew: false }) })

  const shown = results.slice(0, visible)

  const filtersProps = {
    filters,
    onChange: updateIfPresent,
    onClear: clear,
    activeCount,
    resultCount: results.length,
  }

  return (
    <div className="page shop">
      <header className="shop__hero">
        <div className="container-wide">
          <nav className="crumbs" aria-label="Você está em">
            <Link to="/">Início</Link>
            <span aria-hidden>/</span>
            <span aria-current="page">{single ? single.name : 'Coleção'}</span>
          </nav>
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            {single ? single.tagline : 'Coleção completa'}
          </span>
          <h1 className="shop__title">{title}</h1>
          <p className="shop__lead">
            {single
              ? single.description
              : 'Streetwear, óculos, relógios, perfumes e acessórios das marcas mais desejadas do mundo.'}
          </p>
        </div>
      </header>

      <div className="container-wide shop__layout">
        <aside className="shop__sidebar" aria-label="Filtros">
          <Filters {...filtersProps} variant="sidebar" />
        </aside>

        <div className="shop__main">
          <div className="shop__toolbar">
            <button type="button" className="shop__filter-btn" onClick={() => setDrawer(true)}>
              <SlidersHorizontal size={16} aria-hidden /> Filtros
              {activeCount > 0 && <span className="filters__count">{activeCount}</span>}
            </button>

            <p className="shop__count" aria-live="polite">
              <strong>{pad(results.length)}</strong> {results.length === 1 ? 'peça' : 'peças'}
            </p>

            <label className="shop__sort">
              <span>Ordenar por</span>
              <select
                value={filters.sort}
                onChange={(e) => update({ sort: e.target.value as SortOption })}
                aria-label="Ordenar produtos"
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {chips.length > 0 && (
            <div className="shop__chips" aria-label="Filtros ativos">
              {chips.map((c) => (
                <button type="button" className="chip chip--removable" key={c.key} onClick={c.remove}>
                  {c.label}
                  <X size={13} aria-hidden />
                  <span className="sr-only">remover filtro</span>
                </button>
              ))}
              <button type="button" className="link-clear" onClick={clear}>
                Limpar tudo
              </button>
            </div>
          )}

          <ProductGrid
            products={shown}
            loading={loading}
            skeletonCount={8}
            columns={3}
            animateLayout
            priorityCount={3}
            empty={
              <div className="empty-state empty-state--inline">
                <span className="empty-state__icon">
                  <SearchX size={34} strokeWidth={1.2} aria-hidden />
                </span>
                <h2 className="empty-state__title">Nenhuma peça encontrada</h2>
                <p className="empty-state__text">
                  Ajuste os filtros ou tente outra busca — a coleção é cheia de surpresas.
                </p>
                <Button variant="gold" onClick={clear}>
                  LIMPAR FILTROS
                </Button>
              </div>
            }
          />

          {!loading && results.length > visible && (
            <div className="shop__more">
              <p>
                Mostrando {shown.length} de {results.length}
              </p>
              <Button variant="outline" size="lg" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                CARREGAR MAIS
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Portal no <body>: o .route ganha transform/opacity nas transições e re-ancoraria o fixed. */}
      {createPortal(
        <AnimatePresence>
          {drawer && isPresent && (
            <>
              <motion.div
                key="backdrop"
                className="backdrop"
                onClick={() => setDrawer(false)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
              />
              <motion.aside
                key="panel"
                className="fdrawer"
                role="dialog"
                aria-modal="true"
                aria-label="Filtros"
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.45, ease: EASE_OUT }}
              >
                <Filters {...filtersProps} variant="drawer" onClose={() => setDrawer(false)} />
              </motion.aside>
            </>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}
