import { ArrowRight } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useCatalogo } from '@/catalog/store'
import { CATEGORIES } from '@/data/categories'
import { pad } from '@/utils/format'
import Reveal from '@/components/ui/Reveal'
import SectionHeading from '@/components/ui/SectionHeading'
import SmartImage from '@/components/ui/SmartImage'

/** Cards de categoria — também funcionam como filtros: levam à vitrine já filtrada. */
export default function Categories() {
  const catalogo = useCatalogo()
  const COUNTS = useMemo(
    () =>
      catalogo.reduce<Record<string, number>>((acc, p) => {
        acc[p.category] = (acc[p.category] ?? 0) + 1
        return acc
      }, {}),
    [catalogo],
  )
  return (
    <section className="section categories" aria-labelledby="categorias-title">
      <div className="container-wide">
        <SectionHeading
          eyebrow="Compre por categoria"
          title={
            <span id="categorias-title">
              Escolha o seu <em>universo</em>
            </span>
          }
          subtitle="Seis mundos, uma só identidade. Toque em uma categoria para filtrar a vitrine."
          action={{ label: 'Ver tudo', to: '/loja' }}
        />

        <Reveal className="cat-grid" delay={0.1}>
          {CATEGORIES.map((c, i) => (
            <Link
              key={c.id}
              to={`/loja?categoria=${c.id}`}
              className="cat-card"
              aria-label={`Explorar ${c.name}`}
            >
              <SmartImage
                src={c.image}
                alt=""
                className="cat-card__media"
                imgClassName="cat-card__img"
                position={c.focus}
                maxWidth={900}
                sizes="(max-width: 700px) 50vw, (max-width: 1100px) 33vw, 30vw"
                label={c.name}
              />
              <span className="cat-card__shade" aria-hidden />
              <span className="cat-card__ring" aria-hidden />
              <span className="cat-card__num">{pad(i + 1)}</span>
              <span className="cat-card__body">
                <span className="cat-card__count">{pad(COUNTS[c.id] ?? 0)} peças</span>
                <h3 className="cat-card__name">{c.name}</h3>
                <span className="cat-card__tagline">{c.tagline}</span>
                <span className="cat-card__cta">
                  Explorar <ArrowRight size={15} aria-hidden />
                </span>
              </span>
            </Link>
          ))}
        </Reveal>
      </div>
    </section>
  )
}
