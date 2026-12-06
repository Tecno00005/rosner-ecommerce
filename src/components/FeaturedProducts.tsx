import { motion } from 'framer-motion'
import { ArrowUpRight } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useVersaoCatalogo } from '@/catalog/store'
import { CATEGORY_MAP } from '@/data/categories'
import type { Product } from '@/types'
import { cx, pad } from '@/utils/format'
import { getSelection } from '@/utils/products'
import PriceTag from '@/components/ui/PriceTag'
import { EASE_OUT } from '@/components/ui/Reveal'
import SectionHeading from '@/components/ui/SectionHeading'
import SmartImage from '@/components/ui/SmartImage'

/** Ordem do mosaico: o primeiro item é o grande. */
const LEAD_ID = 'rsn-026'

function SelectionCard({ product, index, lead }: { product: Product; index: number; lead?: boolean }) {
  return (
    <motion.article
      className={cx('sel-card', lead && 'sel-card--lead')}
      initial={{ opacity: 0, y: 36 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -60px 0px' }}
      transition={{ duration: 0.85, delay: (index % 3) * 0.1, ease: EASE_OUT }}
    >
      <Link to={`/produto/${product.slug}`} className="sel-card__link" aria-label={`Ver ${product.name}`}>
        <SmartImage
          src={product.image}
          alt={product.name}
          className="sel-card__media"
          imgClassName="sel-card__img"
          maxWidth={lead ? 1400 : 900}
          sizes={lead ? '(max-width: 900px) 100vw, 50vw' : '(max-width: 900px) 50vw, 25vw'}
          position={product.focus}
          label={product.brand}
        />
        <span className="sel-card__shade" aria-hidden />
        <span className="sel-card__ring" aria-hidden />
        <span className="sel-card__no">Nº {pad(index + 1)}</span>
        <span className="badge badge--exclusive sel-card__ex">Exclusive</span>
        <span className="sel-card__body">
          <span className="sel-card__brand">
            {product.brand} · {CATEGORY_MAP[product.category].name}
          </span>
          <h3 className="sel-card__name">{product.name}</h3>
          <PriceTag product={product} size={lead ? 'lg' : 'md'} />
          <span className="sel-card__cta">
            Ver peça <ArrowUpRight size={15} aria-hidden />
          </span>
        </span>
      </Link>
    </motion.article>
  )
}

/** "THE ROSNER SELECTION" — curadoria com cards editoriais maiores. */
export default function FeaturedProducts() {
  const versao = useVersaoCatalogo()
  const { lead, rest } = useMemo(() => {
    void versao // re-deriva quando o catálogo muda
    const all = getSelection()
    const first = all.find((p) => p.id === LEAD_ID) ?? all[0]
    return { lead: first, rest: first ? all.filter((p) => p.id !== first.id).slice(0, 4) : [] }
  }, [versao])

  // Catálogo sem peças de curadoria: a seção não aparece (em vez de quebrar a home).
  if (!lead) return null

  return (
    <section className="section selection" aria-labelledby="selection-title">
      <div className="container-wide">
        <SectionHeading
          eyebrow="Curadoria exclusiva"
          title={
            <span id="selection-title">
              THE ROSNER <em>SELECTION</em>
            </span>
          }
          subtitle="Peças escolhidas a dedo pela nossa curadoria: raridade, desenho e presença."
          action={{ label: 'Ver coleção completa', to: '/loja' }}
        />

        <div className="sel-grid">
          <SelectionCard product={lead} index={0} lead />
          {rest.map((p, i) => (
            <SelectionCard key={p.id} product={p} index={i + 1} />
          ))}
        </div>
      </div>
    </section>
  )
}
