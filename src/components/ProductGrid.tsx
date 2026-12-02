import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import type { ReactNode } from 'react'
import type { Product } from '@/types'
import { cx } from '@/utils/format'
import { EASE_OUT } from '@/components/ui/Reveal'
import ProductCard from './ProductCard'

export function ProductSkeleton() {
  return (
    <div className="pcard pcard--skeleton" aria-hidden>
      <div className="pcard__media skeleton" />
      <div className="pcard__info">
        <span className="skeleton skeleton--line skeleton--w40" />
        <span className="skeleton skeleton--line skeleton--w90" />
        <span className="skeleton skeleton--line skeleton--w60" />
      </div>
    </div>
  )
}

interface ProductGridProps {
  products: Product[]
  loading?: boolean
  skeletonCount?: number
  empty?: ReactNode
  className?: string
  columns?: 3 | 4
  /**
   * Vitrine filtrável: os cards reposicionam-se suavemente quando os filtros mudam
   * (layout animation). Nas seções da home, os cards entram ao rolar (scroll reveal).
   */
  animateLayout?: boolean
  /**
   * Quantos primeiros cards carregam com prioridade (eager + fetchpriority alta).
   * Só use em grades acima da dobra (ex.: topo da vitrine); padrão 0 = tudo lazy.
   */
  priorityCount?: number
}

/** Grade de produtos com skeleton de carregamento, estado vazio e entrada em cascata. */
export default function ProductGrid({
  products,
  loading,
  skeletonCount = 8,
  empty,
  className,
  columns = 4,
  animateLayout,
  priorityCount = 0,
}: ProductGridProps) {
  if (loading) {
    return (
      <div className={cx('pgrid', `pgrid--${columns}`, className)} aria-busy="true" aria-label="Carregando produtos">
        {Array.from({ length: skeletonCount }).map((_, i) => (
          <ProductSkeleton key={i} />
        ))}
      </div>
    )
  }

  if (products.length === 0) return <>{empty}</>

  if (animateLayout) {
    return (
      <LayoutGroup>
        <motion.div layout className={cx('pgrid', `pgrid--${columns}`, className)}>
          <AnimatePresence mode="popLayout" initial={false}>
            {products.map((p, i) => (
              <motion.div
                key={p.id}
                layout="position"
                className="pgrid__cell"
                initial={{ opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}
                transition={{ duration: 0.5, delay: Math.min(i, 8) * 0.035, ease: EASE_OUT, layout: { duration: 0.45, ease: EASE_OUT } }}
              >
                <ProductCard product={p} priority={i < priorityCount} />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      </LayoutGroup>
    )
  }

  return (
    <div className={cx('pgrid', `pgrid--${columns}`, className)}>
      {products.map((p, i) => (
        <motion.div
          key={p.id}
          className="pgrid__cell"
          initial={{ opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '0px 0px -40px 0px' }}
          transition={{ duration: 0.7, delay: (i % columns) * 0.07, ease: EASE_OUT }}
        >
          <ProductCard product={p} priority={i < priorityCount} />
        </motion.div>
      ))}
    </div>
  )
}
