import { motion, useReducedMotionConfig, useScroll, useTransform } from 'framer-motion'
import { ArrowUpRight, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useCatalogo } from '@/catalog/store'
import { HERO, type HeroHotspot } from '@/config/campaign'
import { SITE } from '@/config/site'
import { cx, currentPrice, formatBRL } from '@/utils/format'
import { useIntroReady } from '@/utils/intro'
import { getProductById } from '@/utils/products'
import Button from '@/components/ui/Button'
import { EASE_OUT } from '@/components/ui/Reveal'
import SmartImage from '@/components/ui/SmartImage'

const line = {
  hidden: { y: '112%' },
  show: (i: number) => ({ y: 0, transition: { duration: 1.05, delay: 0.25 + i * 0.13, ease: EASE_OUT } }),
}

const fade = {
  hidden: { opacity: 0, y: 22 },
  show: (delay: number) => ({ opacity: 1, y: 0, transition: { duration: 0.9, delay, ease: EASE_OUT } }),
}

/** Marcas parceiras do catálogo (a linha própria ROSNER não conta), com 2 dígitos. */
const brandCount = (brands: string[]): string =>
  String(brands.filter((b) => b.toLowerCase() !== SITE.name.toLowerCase()).length).padStart(2, '0')

/**
 * Ponto "Look similar" sobre a foto da campanha.
 * - hover/foco abrem o cartão; o clique FIXA (nunca fecha um cartão recém-aberto por hover/foco);
 * - com o cartão fixado, um novo clique no ponto fecha; clique fora também fecha;
 * - Esc fecha (WCAG 1.4.13) e devolve o foco ao ponto se ele estava dentro do hotspot.
 */
function Hotspot({ x, y, productId, label, side, below, index }: HeroHotspot & { index: number }) {
  // o Hero re-renderiza quando o catálogo muda; produto removido → o ponto some (return null abaixo)
  const product = getProductById(productId)
  const rootRef = useRef<HTMLDivElement>(null)
  const dotRef = useRef<HTMLButtonElement>(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pinned, setPinned] = useState(false)
  /** fechado explicitamente (Esc / clique) — vale até o ponteiro ou o foco entrarem de novo */
  const [dismissed, setDismissed] = useState(false)
  const open = !dismissed && (pinned || hovered || focused)

  // Esc fecha mesmo quando o cartão foi aberto só por hover (o foco pode estar fora dele)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      setPinned(false)
      setDismissed(true)
      if (rootRef.current?.contains(document.activeElement)) dotRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  // Clique/toque fora fecha o cartão fixado
  useEffect(() => {
    if (!pinned) return
    const onDown = (e: PointerEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return
      setPinned(false)
      setDismissed(true)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [pinned])

  if (!product) return null
  const cardSide = side ?? (x > 50 ? 'left' : 'right')
  return (
    <motion.div
      ref={rootRef}
      className={cx(
        'hotspot',
        open && 'is-open',
        open && pinned && 'is-pinned',
        cardSide === 'left' && 'hotspot--left',
        below && 'hotspot--below',
      )}
      style={{ left: `${x}%`, top: `${y}%` }}
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 1.9 + index * 0.18, type: 'spring', stiffness: 320, damping: 18 }}
      onMouseEnter={() => {
        setHovered(true)
        setDismissed(false)
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={(e) => {
        // só conta como "entrada" quando o foco vem de fora (ponto ↔ cartão não reabre após Esc)
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        // a janela voltando a ter foco (relatedTarget nulo) não é uma nova entrada no ponto
        if (focused) return
        setFocused(true)
        setDismissed(false)
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
      }}
    >
      <button
        ref={dotRef}
        type="button"
        className="hotspot__dot"
        aria-label={`${label} — peça similar: ${product.name}`}
        aria-expanded={open}
        onClick={() => {
          if (open && pinned) {
            setPinned(false)
            setDismissed(true)
          } else {
            setPinned(true)
            setDismissed(false)
          }
        }}
      >
        <Plus size={12} strokeWidth={2.4} aria-hidden />
      </button>
      <Link to={`/produto/${product.slug}`} className="hotspot__card" tabIndex={open ? 0 : -1}>
        <span className="hotspot__thumb">
          <SmartImage src={product.image} alt="" maxWidth={240} sizes="64px" />
        </span>
        <span className="hotspot__text">
          <span className="hotspot__tag">Look similar · {label}</span>
          <span className="hotspot__name">{product.name}</span>
          <span className="hotspot__price">{formatBRL(currentPrice(product))}</span>
        </span>
        <ArrowUpRight size={16} className="hotspot__arrow" aria-hidden />
      </Link>
    </motion.div>
  )
}

export default function Hero() {
  const ref = useRef<HTMLElement>(null)
  const reduce = useReducedMotionConfig()
  const ready = useIntroReady()
  // Sem splash nesta sessão (intro já pronta na montagem): a foto aparece direto, sem a
  // entrada clipPath/scale — melhor LCP para quem volta à home. Com splash, mantém a revelação.
  const [introAtMount] = useState(ready)
  const skipEntrance = reduce || introAtMount
  const [loaded, setLoaded] = useState(false)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })

  // Parallax discreto: a foto desce mais devagar que o texto e o texto some suavemente.
  const figureY = useTransform(scrollYProgress, [0, 1], ['0%', reduce ? '0%' : '9%'])
  const textY = useTransform(scrollYProgress, [0, 1], ['0%', reduce ? '0%' : '-12%'])
  const textOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0.08])

  const state = ready ? 'show' : 'hidden'

  // Números do catálogo atual (re-renderiza quando ele muda)
  const catalogo = useCatalogo()
  const BRAND_COUNT = useMemo(() => brandCount(Array.from(new Set(catalogo.map((p) => p.brand)))), [catalogo])

  return (
    <section className="hero" ref={ref} aria-labelledby="hero-title">
      {/* Grafismo de fundo */}
      <div className="hero__bgword" aria-hidden>
        ALL BLACK
      </div>
      <div className="hero__glow" aria-hidden />

      {/* Foto da campanha */}
      <motion.div className="hero__figure-wrap" style={{ y: figureY }}>
        <motion.figure
          className={cx('hero__figure', loaded && 'is-loaded')}
          style={{ '--lqip': `url("${HERO.lqip}")` } as CSSProperties}
          initial={skipEntrance ? false : { clipPath: 'inset(100% 0% 0% 0%)' }}
          animate={ready ? { clipPath: 'inset(0% 0% 0% 0%)' } : undefined}
          transition={{ duration: 1.35, ease: [0.76, 0, 0.24, 1] }}
        >
          <motion.picture
            className="hero__picture"
            initial={skipEntrance ? false : { scale: 1.14 }}
            animate={ready ? { scale: 1 } : undefined}
            transition={{ duration: 2.2, ease: EASE_OUT }}
          >
            <source type="image/avif" srcSet={HERO.avif} sizes={HERO.sizes} />
            <source type="image/webp" srcSet={HERO.webp} sizes={HERO.sizes} />
            <img
              className="hero__img"
              src={HERO.fallback}
              width={HERO.width}
              height={HERO.height}
              alt={HERO.alt}
              loading="eager"
              fetchPriority="high"
              onLoad={() => setLoaded(true)}
              ref={(el) => {
                if (el?.complete && el.naturalWidth > 0) setLoaded(true)
              }}
            />
          </motion.picture>
          <span className="hero__figure-shade" aria-hidden />
        </motion.figure>
        <span className="hero__frame" aria-hidden />
        <div className="hero__caption" aria-hidden>
          <span>Campanha {SITE.year}</span>
          <span className="hero__caption-line" />
          <span>All Black</span>
        </div>
      </motion.div>

      <div className="hero__shade" aria-hidden />

      {/* Texto */}
      <motion.div className="hero__content container-wide" style={{ y: textY, opacity: textOpacity }}>
        <motion.span className="eyebrow hero__eyebrow" variants={fade} custom={0.1} initial="hidden" animate={state}>
          <span className="eyebrow__line" aria-hidden />
          Nova coleção · All Black {SITE.year}
        </motion.span>

        <h1 className="hero__title" id="hero-title">
          <span className="hero__line">
            <motion.span className="hero__line-inner" variants={line} custom={0} initial="hidden" animate={state}>
              SEU ESTILO.
            </motion.span>
          </span>
          <span className="hero__line">
            <motion.span
              className="hero__line-inner hero__line-inner--gold"
              variants={line}
              custom={1}
              initial="hidden"
              animate={state}
            >
              SUAS REGRAS.
            </motion.span>
          </span>
        </h1>

        <motion.p className="hero__sub" variants={fade} custom={0.85} initial="hidden" animate={state}>
          Mais que produtos. <em>Uma identidade.</em>
        </motion.p>

        <motion.div className="hero__cta" variants={fade} custom={1.05} initial="hidden" animate={state}>
          <Button to="/loja" variant="gold" size="lg" arrow>
            EXPLORAR COLEÇÃO
          </Button>
          <Button to="/loja?novidades=1&ordem=newest" variant="outline" size="lg">
            VER NOVIDADES
          </Button>
        </motion.div>

        <motion.ul className="hero__facts" variants={fade} custom={1.25} initial="hidden" animate={state}>
          <li>
            <strong>{BRAND_COUNT}</strong>
            <span>marcas icônicas</span>
          </li>
          <li>
            <strong>06</strong>
            <span>universos de estilo</span>
          </li>
          <li>
            <strong>{catalogo.length}</strong>
            <span>peças selecionadas</span>
          </li>
        </motion.ul>
      </motion.div>

      {/*
        "Look similar": camada com a MESMA geometria e o mesmo parallax da foto, mas depois do
        texto no DOM (ordem de foco) e acima dele (z-index) — senão o conteúdo intercepta o ponteiro.
      */}
      {ready && (
        <motion.div className="hero__hotspots" style={{ y: figureY }}>
          {HERO.hotspots.map((h, i) => (
            <Hotspot key={h.id} {...h} index={i} />
          ))}
        </motion.div>
      )}

      <div className="hero__side" aria-hidden>
        <span>{SITE.slogan}</span>
      </div>
      <div className="hero__scroll" aria-hidden>
        <span className="hero__scroll-line" />
        <span>Role</span>
      </div>
    </section>
  )
}
