import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Search, X } from 'lucide-react'
import { useCatalogo } from '@/catalog/store'
import { POPULAR_SEARCHES } from '@/config/site'
import { CATEGORY_MAP } from '@/data/categories'
import { cx, currentPrice, formatBRL } from '@/utils/format'
import { matchesQuery } from '@/utils/products'
import SmartImage from '@/components/ui/SmartImage'

interface SearchBoxProps {
  variant: 'inline' | 'overlay'
  autoFocus?: boolean
  onDone?: () => void
}

export default function SearchBox({ variant, autoFocus, onDone }: SearchBoxProps) {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  const catalogo = useCatalogo()
  const query = value.trim()
  const results = useMemo(
    () => (query.length >= 2 ? catalogo.filter((p) => matchesQuery(p, query)) : []),
    [catalogo, query],
  )
  const suggestions = results.slice(0, variant === 'overlay' ? 6 : 5)
  const showPanel = (variant === 'overlay' || focused) && query.length >= 2
  const showPopular = variant === 'overlay' && query.length < 2

  const goToResults = (q: string) => {
    const term = q.trim()
    navigate(term ? `/loja?q=${encodeURIComponent(term)}` : '/loja')
    setValue('')
    setFocused(false)
    inputRef.current?.blur()
    onDone?.()
  }

  const goToProduct = (slug: string) => {
    navigate(`/produto/${slug}`)
    setValue('')
    setFocused(false)
    inputRef.current?.blur()
    onDone?.()
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (active >= 0 && suggestions[active]) goToProduct(suggestions[active].slug)
    else goToResults(value)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length) {
      e.preventDefault()
      setActive((i) => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp' && suggestions.length) {
      e.preventDefault()
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1))
    } else if (e.key === 'Escape') {
      setFocused(false)
      inputRef.current?.blur()
    }
  }

  return (
    <form
      ref={rootRef}
      className={cx('sbox', `sbox--${variant}`, focused && 'is-focused')}
      role="search"
      onSubmit={onSubmit}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) setFocused(false)
      }}
    >
      <label className="sbox__field">
        <Search size={variant === 'overlay' ? 22 : 16} className="sbox__icon" aria-hidden />
        <span className="sr-only">Pesquisar produtos ou marcas</span>
        <input
          ref={inputRef}
          type="search"
          className="sbox__input"
          placeholder={variant === 'overlay' ? 'Busque por produto ou marca…' : 'Pesquisar…'}
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setActive(-1)
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck={false}
        />
        {value && (
          <button
            type="button"
            className="sbox__clear"
            aria-label="Limpar pesquisa"
            onClick={() => {
              setValue('')
              inputRef.current?.focus()
            }}
          >
            <X size={14} aria-hidden />
          </button>
        )}
      </label>

      {showPanel && (
        <div className="sbox__panel" role="listbox" aria-label="Sugestões de produtos">
          {suggestions.length === 0 ? (
            <p className="sbox__empty">
              Nenhum resultado para <strong>“{query}”</strong>. Tente outra marca ou categoria.
            </p>
          ) : (
            <>
              <ul className="sbox__list">
                {suggestions.map((p, i) => (
                  <li key={p.id} role="option" aria-selected={i === active}>
                    <button
                      type="button"
                      className={cx('sbox__item', i === active && 'is-active')}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => goToProduct(p.slug)}
                    >
                      <SmartImage src={p.image} alt="" className="sbox__thumb" maxWidth={160} sizes="56px" />
                      <span className="sbox__meta">
                        <span className="sbox__brand">
                          {p.brand} · {CATEGORY_MAP[p.category].name}
                        </span>
                        <span className="sbox__name">{p.name}</span>
                      </span>
                      <span className="sbox__price">{formatBRL(currentPrice(p))}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="sbox__all" onClick={() => goToResults(query)}>
                Ver os {results.length} resultado{results.length === 1 ? '' : 's'}
                <ArrowRight size={15} aria-hidden />
              </button>
            </>
          )}
        </div>
      )}

      {showPopular && (
        <div className="sbox__popular">
          <span className="sbox__popular-label">Buscas populares</span>
          <div className="sbox__chips">
            {POPULAR_SEARCHES.map((term) => (
              <button type="button" key={term} className="chip" onClick={() => goToResults(term)}>
                {term}
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  )
}
