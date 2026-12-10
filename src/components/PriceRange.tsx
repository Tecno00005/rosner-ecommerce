import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVersaoCatalogo } from '@/catalog/store'
import { getPriceBounds } from '@/utils/products'

interface PriceRangeProps {
  min: number | null
  max: number | null
  onChange: (min: number | null, max: number | null) => void
}

const STEPS = 1000

/**
 * Escala logarítmica sobre os limites de preço do catálogo atual: preços de R$ 130 a R$ 98.500
 * continuam fáceis de ajustar. Recriada só quando o catálogo muda.
 */
function createScale(PRICE_BOUNDS: { min: number; max: number }) {
  const LN_MIN = Math.log(PRICE_BOUNDS.min)
  const LN_MAX = Math.log(PRICE_BOUNDS.max)

  const roundPrice = (v: number): number => {
    const step = v < 500 ? 10 : v < 2000 ? 50 : v < 10000 ? 100 : 500
    return Math.min(PRICE_BOUNDS.max, Math.max(PRICE_BOUNDS.min, Math.round(v / step) * step))
  }

  const posToPrice = (pos: number): number =>
    roundPrice(Math.exp(LN_MIN + ((LN_MAX - LN_MIN) * pos) / STEPS))

  const priceToPos = (price: number): number =>
    Math.round(
      ((Math.log(Math.max(price, PRICE_BOUNDS.min)) - LN_MIN) / (LN_MAX - LN_MIN)) * STEPS,
    )

  return { PRICE_BOUNDS, roundPrice, posToPrice, priceToPos }
}

type Scale = ReturnType<typeof createScale>

const fmt = (n: number): string =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(n)

const BANDS: Array<{ label: string; min: number | null; max: number | null }> = [
  { label: 'Até R$ 300', min: null, max: 300 },
  { label: 'R$ 300 a 1.000', min: 300, max: 1000 },
  { label: 'R$ 1.000 a 5.000', min: 1000, max: 5000 },
  { label: 'Acima de R$ 5.000', min: 5000, max: null },
]

/** Pausa (teclado / leitor de tela) até gravar a faixa na URL. */
const COMMIT_DELAY = 250
const GAP = 12

type Draft = { lo: number; hi: number }

export default function PriceRange({ min, max, onChange }: PriceRangeProps) {
  const versao = useVersaoCatalogo()
  const scale = useMemo<Scale>(() => {
    void versao // limites acompanham o catálogo atual
    return createScale(getPriceBounds())
  }, [versao])
  const { PRICE_BOUNDS, roundPrice, posToPrice, priceToPos } = scale
  const scaleRef = useRef(scale)
  scaleRef.current = scale

  /*
   * Rascunho local enquanto o usuário arrasta: rótulos e trilho atualizam ao vivo, mas a URL
   * (e a grade animada) só muda no fim do gesto. Gravar a cada "tick" sacudia a grade e, no
   * Safari, estourava o limite de history.replaceState (SecurityError por 30 s).
   */
  const [draft, setDraft] = useState<Draft | null>(null)
  const pendingRef = useRef<Draft | null>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const draggingRef = useRef(false)
  const endDragRef = useRef<(() => void) | null>(null)
  const sliderRef = useRef<HTMLDivElement>(null)
  const latest = useRef({ min, max, onChange })
  latest.current = { min, max, onChange }

  const lo = draft ? draft.lo : min === null ? 0 : priceToPos(min)
  const hi = draft ? draft.hi : max === null ? STEPS : priceToPos(max)

  const flush = useCallback(() => {
    window.clearTimeout(timerRef.current)
    timerRef.current = undefined
    const next = pendingRef.current
    if (!next) return
    pendingRef.current = null
    const { posToPrice } = scaleRef.current
    const nextMin = next.lo <= 0 ? null : posToPrice(next.lo)
    const nextMax = next.hi >= STEPS ? null : posToPrice(next.hi)
    const cur = latest.current
    if (nextMin === cur.min && nextMax === cur.max) {
      // A URL não muda: descarta o rascunho e volta a refletir os valores atuais.
      setDraft(null)
      return
    }
    cur.onChange(nextMin, nextMax)
  }, [])

  // A URL mudou (gravação própria ou externa, ex.: "Limpar filtros"): o rascunho deixa de valer.
  useEffect(() => {
    window.clearTimeout(timerRef.current)
    timerRef.current = undefined
    pendingRef.current = null
    setDraft(null)
  }, [min, max])

  // Evento nativo "change": dispara ao soltar o controle (o onChange do React é o "input").
  useEffect(() => {
    const el = sliderRef.current
    if (!el) return
    el.addEventListener('change', flush)
    return () => el.removeEventListener('change', flush)
  }, [flush])

  // Desmontagem: cancela gravação pendente e listeners de arraste (nada é gravado ao sair).
  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current)
      endDragRef.current?.()
    },
    [],
  )

  const startDrag = () => {
    if (draggingRef.current) return
    draggingRef.current = true
    const end = () => {
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
      draggingRef.current = false
      endDragRef.current = null
    }
    const onEnd = () => {
      end()
      flush()
    }
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
    endDragRef.current = end
  }

  const move = (next: Draft) => {
    setDraft(next)
    pendingRef.current = next
    window.clearTimeout(timerRef.current)
    // Arrastando: espera soltar. Teclado / leitor de tela: grava após uma pausa curta.
    if (!draggingRef.current) timerRef.current = window.setTimeout(flush, COMMIT_DELAY)
  }

  /*
   * Teclado: um passo da escala (≈0,66%) quase sempre arredonda para o mesmo preço e o controle
   * "voltava". Aqui cada tecla vai para o PRÓXIMO preço arredondado (±10/50/100/500 conforme a
   * faixa); Page Up/Down andam 5 passos; Home/End vão às pontas.
   */
  const onKeyStep = (which: 'lo' | 'hi') => (e: React.KeyboardEvent<HTMLInputElement>) => {
    const dir =
      e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'PageUp'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'PageDown'
          ? -1
          : 0
    const edge = e.key === 'Home' ? 0 : e.key === 'End' ? STEPS : null
    if (!dir && edge === null) return
    e.preventDefault()
    const cur = which === 'lo' ? lo : hi
    let pos: number
    if (edge !== null) {
      pos = edge
    } else {
      const price = posToPrice(cur)
      const unit = price < 500 ? 10 : price < 2000 ? 50 : price < 10000 ? 100 : 500
      const mult = e.key === 'PageUp' || e.key === 'PageDown' ? 5 : 1
      const target = roundPrice(price + dir * unit * mult)
      pos = target >= PRICE_BOUNDS.max ? STEPS : target <= PRICE_BOUNDS.min ? 0 : priceToPos(target)
      if (dir > 0 && pos <= cur) pos = Math.min(STEPS, cur + 1)
      if (dir < 0 && pos >= cur) pos = Math.max(0, cur - 1)
    }
    if (which === 'lo') move({ lo: Math.max(0, Math.min(pos, hi - GAP)), hi })
    else move({ lo, hi: Math.min(STEPS, Math.max(pos, lo + GAP)) })
  }

  // Sem rascunho, os rótulos mostram exatamente os valores da URL (como antes).
  const lowLabel = draft
    ? draft.lo <= 0
      ? PRICE_BOUNDS.min
      : posToPrice(draft.lo)
    : (min ?? PRICE_BOUNDS.min)
  const openEnded = draft ? draft.hi >= STEPS : max === null
  const highLabel = draft
    ? openEnded
      ? PRICE_BOUNDS.max
      : posToPrice(draft.hi)
    : (max ?? PRICE_BOUNDS.max)

  return (
    <div className="prange">
      <div className="prange__values">
        <span>{fmt(lowLabel)}</span>
        <span className="prange__dash" aria-hidden />
        <span>
          {fmt(highLabel)}
          {openEnded ? '+' : ''}
        </span>
      </div>

      <div
        ref={sliderRef}
        className="prange__slider"
        onPointerDown={startDrag}
        onTouchStart={startDrag}
        style={{ '--lo': `${(lo / STEPS) * 100}%`, '--hi': `${(hi / STEPS) * 100}%` } as React.CSSProperties}
      >
        <span className="prange__track" aria-hidden />
        <span className="prange__fill" aria-hidden />
        <input
          type="range"
          min={0}
          max={STEPS}
          step={1}
          value={lo}
          onChange={(e) => move({ lo: Math.min(Number(e.target.value), hi - GAP), hi })}
          onKeyDown={onKeyStep('lo')}
          onKeyUp={flush}
          onBlur={flush}
          aria-label="Preço mínimo"
          aria-valuetext={fmt(lowLabel)}
        />
        <input
          type="range"
          min={0}
          max={STEPS}
          step={1}
          value={hi}
          onChange={(e) => move({ lo, hi: Math.max(Number(e.target.value), lo + GAP) })}
          onKeyDown={onKeyStep('hi')}
          onKeyUp={flush}
          onBlur={flush}
          aria-label="Preço máximo"
          aria-valuetext={fmt(highLabel)}
        />
      </div>

      <div className="prange__bands">
        {BANDS.map((b) => {
          const active = b.min === min && b.max === max
          return (
            <button
              type="button"
              key={b.label}
              className={`chip${active ? ' is-active' : ''}`}
              aria-pressed={active}
              onClick={() => (active ? onChange(null, null) : onChange(b.min, b.max))}
            >
              {b.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
