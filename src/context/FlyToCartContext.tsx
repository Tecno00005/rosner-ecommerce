import { AnimatePresence, motion, useReducedMotionConfig } from 'framer-motion'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { sized } from '@/data/images'

interface Flight {
  id: number
  src: string
  x: number
  y: number
  size: number
  dx: number
  dy: number
}

interface FlyContextValue {
  /** Anima a miniatura do produto voando de `origin` até o ícone da sacola. */
  flyToCart: (src: string, origin: Element | null) => void
}

/*
 * Dois contextos: a ação (estável) e o contador de "pousos". Assim os cards (memo)
 * não re-renderizam a cada produto adicionado — só o ícone da sacola no header.
 */
const FlyContext = createContext<FlyContextValue | null>(null)
/** Incrementa sempre que algo "pousa" na sacola (o header usa para o pulso do ícone). */
const BumpContext = createContext<number | null>(null)

const SIZE = 84

export function FlyToCartProvider({ children }: { children: ReactNode }) {
  const [flights, setFlights] = useState<Flight[]>([])
  const [bump, setBump] = useState(0)
  const nextId = useRef(1)
  const reduce = useReducedMotionConfig()

  const flyToCart = useCallback(
    (src: string, origin: Element | null) => {
      const target = document.querySelector('[data-cart-target]')
      if (reduce || !origin || !target) {
        setBump((b) => b + 1)
        return
      }
      const o = origin.getBoundingClientRect()
      const t = target.getBoundingClientRect()
      const size = Math.min(SIZE, o.width, o.height)
      const x = o.left + o.width / 2 - size / 2
      const y = o.top + o.height / 2 - size / 2
      setFlights((f) => [
        ...f,
        {
          id: nextId.current++,
          src,
          x,
          y,
          size,
          dx: t.left + t.width / 2 - (x + size / 2),
          dy: t.top + t.height / 2 - (y + size / 2),
        },
      ])
    },
    [reduce],
  )

  const land = useCallback((id: number) => {
    setFlights((f) => f.filter((x) => x.id !== id))
    setBump((b) => b + 1)
  }, [])

  const value = useMemo(() => ({ flyToCart }), [flyToCart])

  return (
    <FlyContext.Provider value={value}>
      <BumpContext.Provider value={bump}>{children}</BumpContext.Provider>
      <div className="fly-layer" aria-hidden>
        <AnimatePresence>
          {flights.map((f) => (
            <motion.img
              key={f.id}
              src={sized(f.src, 200, 60)}
              alt=""
              className="fly-item"
              style={{ left: f.x, top: f.y, width: f.size, height: f.size }}
              initial={{ x: 0, y: 0, scale: 1, opacity: 0 }}
              animate={{
                x: [0, f.dx * 0.45, f.dx],
                y: [0, Math.min(-60, f.dy * 0.2 - 90), f.dy],
                scale: [1, 0.85, 0.18],
                opacity: [0, 1, 0.6],
              }}
              transition={{ duration: 0.8, ease: [0.55, 0, 0.25, 1], times: [0, 0.45, 1] }}
              onAnimationComplete={() => land(f.id)}
            />
          ))}
        </AnimatePresence>
      </div>
    </FlyContext.Provider>
  )
}

export function useFlyToCart(): FlyContextValue {
  const ctx = useContext(FlyContext)
  if (!ctx) throw new Error('useFlyToCart deve ser usado dentro de <FlyToCartProvider>')
  return ctx
}

/** Contador de "pousos" na sacola (para o pulso do ícone no header). */
export function useCartBump(): number {
  const bump = useContext(BumpContext)
  if (bump === null) throw new Error('useCartBump deve ser usado dentro de <FlyToCartProvider>')
  return bump
}
