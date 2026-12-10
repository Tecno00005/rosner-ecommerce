import { useReducedMotionConfig } from 'framer-motion'
import { Pause, Play } from 'lucide-react'
import { useEffect, useId, useRef, useState, type CSSProperties, type Ref } from 'react'
import { TICKER_BRANDS } from '@/data/brands'

/** Cada grupo repete as marcas 3×: largura maior que qualquer viewport (até ultrawide). */
const REPEAT = 3
/** Velocidade constante em px/s, independente do tamanho da tela. */
const SPEED = 42

/** id do <symbol> de cada marca (prefixo único por instância do painel) */
const symbolId = (prefix: string, i: number) => `${prefix}-marca-${i}`

/**
 * Desenhos das marcas, uma vez só: cada item do painel reaproveita com <use>. Assim os
 * logos são vetores de verdade no HTML (nítidos em qualquer densidade de tela) sem repetir
 * o SVG inteiro nas 6 cópias de cada marca.
 */
function LogoSprite({ prefix }: { prefix: string }) {
  return (
    <svg className="ticker__sprite" aria-hidden focusable="false">
      {TICKER_BRANDS.map((brand, i) =>
        brand.logo ? (
          <symbol
            key={brand.nome}
            id={symbolId(prefix, i)}
            viewBox={brand.logo.viewBox}
            fillRule={brand.logo.fillRule}
            // conteúdo vem dos arquivos locais em src/assets/marcas (só geometria, sem script)
            dangerouslySetInnerHTML={{ __html: brand.logo.body }}
          />
        ) : null,
      )}
    </svg>
  )
}

function TickerGroup({
  hidden,
  groupRef,
  prefix,
}: {
  hidden?: boolean
  groupRef?: Ref<HTMLUListElement>
  prefix: string
}) {
  return (
    <ul className="ticker__group" aria-hidden={hidden || undefined} ref={groupRef}>
      {Array.from({ length: REPEAT }).flatMap((_, r) =>
        TICKER_BRANDS.map((brand, i) => (
          // repetições são só visuais: o leitor de tela anuncia cada marca uma vez
          <li className="ticker__item" key={`${r}-${brand.nome}`} aria-hidden={r > 0 || undefined}>
            {brand.logo ? (
              <svg
                className="ticker__logo"
                role="img"
                aria-label={brand.nome}
                focusable="false"
                style={
                  {
                    '--logo-ar': brand.logo.proporcao,
                    '--logo-h': brand.altura ?? 1,
                  } as CSSProperties
                }
              >
                <use href={`#${symbolId(prefix, i)}`} />
              </svg>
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
  // useId pode trazer ":" ou "«»": só letras/números/_/- para o href="#..." do <use>
  const prefix = `tk${useId().replace(/[^\w-]/g, '')}`

  useEffect(() => {
    const group = groupRef.current
    const track = trackRef.current
    if (!group || !track) return
    /*
     * Nitidez: a trilha é uma camada da GPU desenhada uma vez e só deslocada. Se o
     * deslocamento cai entre dois pixels da tela (ex.: -700,5px), o navegador reamostra a
     * camada e logos e textos finos ficam borrados (medido no Chrome). Por isso:
     * 1. a largura do grupo é arredondada para cima até um número inteiro de pixels FÍSICOS
     *    (folga mínima via --ticker-pad, padding no fim de cada grupo);
     * 2. a animação anda em degraus de exatamente 1 pixel físico (steps(N)), então toda
     *    posição, inclusive a de pausa, cai em pixel inteiro.
     */
    const apply = () => {
      const dpr = window.devicePixelRatio || 1
      const oldPad = parseFloat(track.style.getPropertyValue('--ticker-pad')) || 0
      const natural = group.getBoundingClientRect().width - oldPad
      if (natural <= 0) return
      const devicePx = Math.ceil(natural * dpr - 0.01)
      const width = devicePx / dpr
      track.style.setProperty('--ticker-pad', `${Math.max(0, width - natural)}px`)
      track.style.setProperty('--ticker-easing', `steps(${devicePx}, end)`)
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
    // observa a caixa de conteúdo: o padding de arredondamento não realimenta o observer
    const ro = new ResizeObserver(apply)
    ro.observe(group)
    // zoom do navegador / troca de monitor mudam a densidade de pixels
    window.addEventListener('resize', apply)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', apply)
    }
  }, [])

  return (
    <section className={`ticker${paused ? ' is-paused' : ''}`} aria-label="Marcas disponíveis na ROSNER">
      <div className="ticker__label" aria-hidden>
        <span className="ticker__dot" />
        <span>Marcas</span>
      </div>
      <LogoSprite prefix={prefix} />
      <div className="ticker__viewport">
        <div className="ticker__track" ref={trackRef}>
          <TickerGroup groupRef={groupRef} prefix={prefix} />
          <TickerGroup hidden prefix={prefix} />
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
