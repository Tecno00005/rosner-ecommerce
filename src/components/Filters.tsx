import { RotateCcw, Search, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useCatalogo } from '@/catalog/store'
import { CATEGORIES } from '@/data/categories'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import type { CategoryId } from '@/types'
import { cx } from '@/utils/format'
import { getAllBrands, type ShopFilters } from '@/utils/products'
import PriceRange from './PriceRange'

interface FiltersProps {
  filters: ShopFilters
  onChange: (patch: Partial<ShopFilters>) => void
  onClear: () => void
  activeCount: number
  resultCount: number
  variant?: 'sidebar' | 'drawer'
  onClose?: () => void
}

/** Contagens por categoria e por marca do catálogo atual (recalculadas só quando ele muda). */
function useCatalogCounts() {
  const catalogo = useCatalogo()
  return useMemo(() => {
    const categories: Record<string, number> = {}
    const brands: Record<string, number> = {}
    for (const p of catalogo) {
      categories[p.category] = (categories[p.category] ?? 0) + 1
      brands[p.brand] = (brands[p.brand] ?? 0) + 1
    }
    // getAllBrands() acompanha a mesma versão do catálogo (índice preguiçoso)
    return { categories, brands, allBrands: getAllBrands() }
  }, [catalogo])
}

function toggleIn<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

export default function Filters({
  filters,
  onChange,
  onClear,
  activeCount,
  resultCount,
  variant = 'sidebar',
  onClose,
}: FiltersProps) {
  const uid = useId()
  const { categories: CATEGORY_COUNTS, brands: BRAND_COUNTS, allBrands } = useCatalogCounts()

  /* Campo de busca: digitação local + sincronização com a URL (debounce). */
  const [localQ, setLocalQ] = useState(filters.q)
  const debouncedQ = useDebouncedValue(localQ, 260)
  const lastPushed = useRef(filters.q)
  const changeRef = useRef(onChange)
  changeRef.current = onChange

  useEffect(() => {
    if (filters.q !== lastPushed.current) {
      lastPushed.current = filters.q
      setLocalQ(filters.q)
    }
  }, [filters.q])

  useEffect(() => {
    if (debouncedQ !== lastPushed.current) {
      lastPushed.current = debouncedQ
      changeRef.current({ q: debouncedQ })
    }
  }, [debouncedQ])

  return (
    <div className={cx('filters', `filters--${variant}`)}>
      <div className="filters__head">
        <h2 className="filters__title">
          Filtros {activeCount > 0 && <span className="filters__count">{activeCount}</span>}
        </h2>
        {variant === 'drawer' && onClose && (
          <button type="button" className="hdr__icon" onClick={onClose} aria-label="Fechar filtros">
            <X size={22} aria-hidden />
          </button>
        )}
      </div>

      <div className="filters__body">
        <section className="fgroup">
          <label className="fgroup__title" htmlFor={`${uid}-q`}>
            Buscar
          </label>
          <div className="finput">
            <Search size={16} aria-hidden />
            <input
              id={`${uid}-q`}
              type="search"
              placeholder="Nome ou marca…"
              value={localQ}
              onChange={(e) => setLocalQ(e.target.value)}
              autoComplete="off"
            />
            {localQ && (
              <button type="button" aria-label="Limpar busca" onClick={() => setLocalQ('')}>
                <X size={14} aria-hidden />
              </button>
            )}
          </div>
        </section>

        <section className="fgroup">
          <h3 className="fgroup__title">Categoria</h3>
          <ul className="fchecks">
            {CATEGORIES.map((c) => {
              const on = filters.categories.includes(c.id as CategoryId)
              return (
                <li key={c.id}>
                  <label className={cx('fcheck', on && 'is-on')}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => onChange({ categories: toggleIn(filters.categories, c.id) })}
                    />
                    <span className="fcheck__box" aria-hidden />
                    <span className="fcheck__label">{c.name}</span>
                    <span className="fcheck__n">{CATEGORY_COUNTS[c.id] ?? 0}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="fgroup">
          <h3 className="fgroup__title">Marca</h3>
          <ul className="fchecks fchecks--scroll">
            {allBrands.map((b) => {
              const on = filters.brands.includes(b)
              return (
                <li key={b}>
                  <label className={cx('fcheck', on && 'is-on')}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => onChange({ brands: toggleIn(filters.brands, b) })}
                    />
                    <span className="fcheck__box" aria-hidden />
                    <span className="fcheck__label">{b}</span>
                    <span className="fcheck__n">{BRAND_COUNTS[b] ?? 0}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="fgroup">
          <h3 className="fgroup__title">Faixa de preço</h3>
          <PriceRange
            min={filters.min}
            max={filters.max}
            onChange={(min, max) => onChange({ min, max })}
          />
        </section>

        <section className="fgroup">
          <h3 className="fgroup__title">Destaques</h3>
          <div className="fswitches">
            <label className="fswitch">
              <input
                type="checkbox"
                checked={filters.onlySale}
                onChange={(e) => onChange({ onlySale: e.target.checked })}
              />
              <span className="fswitch__ui" aria-hidden />
              <span>Somente promoções</span>
            </label>
            <label className="fswitch">
              <input
                type="checkbox"
                checked={filters.onlyNew}
                onChange={(e) => onChange({ onlyNew: e.target.checked })}
              />
              <span className="fswitch__ui" aria-hidden />
              <span>Somente novidades</span>
            </label>
          </div>
        </section>
      </div>

      <div className="filters__foot">
        <button type="button" className="btn btn--ghost btn--md btn--full" onClick={onClear} disabled={activeCount === 0}>
          <span className="btn__icon">
            <RotateCcw size={15} aria-hidden />
          </span>
          <span className="btn__label">LIMPAR FILTROS</span>
        </button>
        {variant === 'drawer' && (
          <button type="button" className="btn btn--gold btn--md btn--full" onClick={onClose}>
            <span className="btn__label">
              VER {resultCount} PRODUTO{resultCount === 1 ? '' : 'S'}
            </span>
          </button>
        )}
      </div>
    </div>
  )
}
