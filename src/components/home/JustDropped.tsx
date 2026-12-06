import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVersaoCatalogo } from '@/catalog/store'
import { formatDate, pad } from '@/utils/format'
import { getNewArrivals } from '@/utils/products'
import ProductCard from '@/components/ProductCard'
import Reveal from '@/components/ui/Reveal'
import SectionHeading from '@/components/ui/SectionHeading'

/** "JUST DROPPED" — carrossel de lançamentos com sensação de coleção limitada. */
export default function JustDropped() {
  const versao = useVersaoCatalogo()
  const items = useMemo(() => {
    void versao // re-deriva quando o catálogo muda
    return getNewArrivals(10)
  }, [versao])
  const railRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: false })

  const update = useCallback(() => {
    const el = railRef.current
    if (!el) return
    const start = el.scrollLeft < 8
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8
    // Só re-renderiza quando um dos limites muda (onScroll dispara a cada quadro).
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
  }, [])

  useEffect(() => {
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [update])

  // A quantidade de lançamentos pode mudar com o catálogo: recalcula os limites do carrossel.
  useEffect(() => {
    update()
  }, [items, update])

  const scrollBy = (dir: 1 | -1) => {
    const el = railRef.current
    if (!el) return
    el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.8), behavior: 'smooth' })
  }

  return (
    <section className="section drop" aria-labelledby="drop-title">
      <div className="container-wide">
        <SectionHeading
          eyebrow={
            <>
              <span className="live-dot" aria-hidden /> Lançamentos exclusivos
            </>
          }
          title={
            <span id="drop-title">
              NEW <em>DROP</em>
            </span>
          }
          subtitle="Acabou de chegar. Edições limitadas e unidades contadas — garanta a sua antes que o drop termine."
          action={{ label: 'Todas as novidades', to: '/loja?novidades=1&ordem=newest' }}
        />

        <Reveal className="drop__wrap" delay={0.1}>
          <div className="drop__controls">
            <button
              type="button"
              className="round-btn"
              onClick={() => scrollBy(-1)}
              disabled={edges.start}
              aria-label="Anterior"
            >
              <ChevronLeft size={20} aria-hidden />
            </button>
            <button
              type="button"
              className="round-btn"
              onClick={() => scrollBy(1)}
              disabled={edges.end}
              aria-label="Próximo"
            >
              <ChevronRight size={20} aria-hidden />
            </button>
          </div>

          <div className="drop__rail" ref={railRef} onScroll={update} tabIndex={0} aria-label="Lançamentos">
            {items.map((p, i) => (
              <div className="drop__item" key={p.id}>
                <div className="drop__meta">
                  <span className="drop__index">DROP {pad(i + 1)}</span>
                  <span className="drop__date">{formatDate(p.releasedAt).replace(' de ', ' ')}</span>
                </div>
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
