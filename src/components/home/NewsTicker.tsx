import { useReducedMotionConfig } from 'framer-motion'
import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type Ref } from 'react'
import { TICKER_BRANDS } from '@/data/brands'

/** Cada grupo repete as marcas 3×: largura maior que qualquer viewport (até ultrawide). */
const REPEAT = 3
/** Velocidade constante em px/s, independente do tamanho da tela. */
const SPEED = 42

function TickerGroup({ hidden, groupRef }: { hidden?: boolean; groupRef?: Ref<HTMLUListElement> }) {
  return (
    <ul className="ticker__group" aria-hidden={hidden || undefined} ref={groupRef}>
      {Array.from({ length: REPEAT }).flatMap((_, r) =>
        TICKER_BRANDS.map((brand) => (
          // repetições são só visuais: o leitor de tela anuncia cada marca uma vez
          <li className="ticker__item" key={`${r}-${brand.nome}`} aria-hidden={r > 0 || undefined}>
            {brand.logo ? (
              <span
                className="ticker__logo"
                role="img"
                aria-label={brand.nome}
                style={
                  {
                    '--logo': `url("${brand.logo}")`,
                    '--logo-ar': brand.proporcao,
                    '--logo-h': brand.altura ?? 1,
                  } as CSSProperties
                }
              />
            ) : (
              <span className={`ticker__brand${brand.serif ? ' ticker__brand--serif' : ''}`}>{brand.nome}</span>
            )}
            <span className="ticker__sep" aria-hidden />
          </li>
        )),
      )}
    </ul>
  )
}

/**
 * Painel de marcas em loop infinito (estilo painel da bolsa). A trilha tem dois grupos
 * idênticos e se desloca exatamente a largura de um grupo — sem salto ao reiniciar.
 */
export default function NewsTicker() {
  // "Reduzir movimento": começa parado; o botão de pausa/play permite iniciar.
  const reduce = useReducedMotionConfig()
  const [paused, setPaused] = useState(() => reduce === true)
  const groupRef = useRef<HTMLUListElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const group = groupRef.current
    const track = trackRef.current
    if (!group || !track) return
    const apply = () => {
      const width = group.getBoundingClientRect().width
      if (width <= 0) return
      const seconds = Number((width / SPEED).toFixed(2))
      // Preserva a fase: trocar a duração com a animação rodando faria a trilha "pular".
      const anim =
        typeof track.getAnimations === 'function'
          ? track.getAnimations().find((a) => (a as CSSAnimation).animationName === 'ticker-scroll')
          : undefined
      const oldMs = Number(anim?.effect?.getComputedTiming().duration)
      const time = anim?.currentTime
      track.style.setProperty('--ticker-duration', `${seconds}s`)
      if (anim && typeof time === 'number' && oldMs > 0) {
        const progress = (time % oldMs) / oldMs
        anim.currentTime = progress * seconds * 1000
      }
    }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(group)
    return () => ro.disconnect()
  }, [])

  return (
    <section className={`ticker${paused ? ' is-paused' : ''}`} aria-label="Marcas disponíveis na ROSNER">
      <div className="ticker__label" aria-hidden>
        <span className="ticker__dot" />
        <span>Marcas</span>
      </div>
      <div className="ticker__viewport">
        <div className="ticker__track" ref={trackRef}>
          <TickerGroup groupRef={groupRef} />
          <TickerGroup hidden />
        </div>
      </div>
      {/* rótulo fixo + aria-pressed: "Pausar painel de marcas, pressionado" = está pausado */}
      <button
        type="button"
        className="ticker__toggle"
        onClick={() => setPaused((p) => !p)}
        aria-pressed={paused}
        aria-label="Pausar painel de marcas"
      >
        {paused ? <Play size={13} aria-hidden /> : <Pause size={13} aria-hidden />}
      </button>
    </section>
  )
}
