import { HERO } from '@/config/campaign'
import { SITE } from '@/config/site'
import Button from '@/components/ui/Button'
import Reveal from '@/components/ui/Reveal'

/**
 * Largura real da foto (sections.css): < 900px ocupa o container (100vw − 2 × 4vw ≈ 92vw);
 * ≥ 900px é a coluna 5fr de "5fr 6fr" menos o gap → (W − gap) × 5/11 ≈ 38,2vw (W = 92vw);
 * a partir de 1592px o container trava em 1480px e o gap em 120px → (1480 − 120) × 5/11 ≈ 618px.
 */
const PHOTO_SIZES = '(max-width: 899px) 92vw, (max-width: 1591px) 39vw, 620px'

/** Faixa editorial: detalhe da campanha (correntes, metais, moletom) + manifesto da marca. */
export default function Manifesto() {
  return (
    <section className="manifesto" aria-label="Manifesto ROSNER">
      <div className="container-wide manifesto__grid">
        <Reveal className="manifesto__visual" x={-30} y={0}>
          <picture className="manifesto__photo">
            <source type="image/avif" srcSet={HERO.avif} sizes={PHOTO_SIZES} />
            <source type="image/webp" srcSet={HERO.webp} sizes={PHOTO_SIZES} />
            <img
              src={HERO.fallback}
              width={HERO.width}
              height={HERO.height}
              alt="Detalhe da campanha ROSNER: correntes douradas e moletom preto"
              loading="lazy"
              decoding="async"
            />
          </picture>
          <span className="manifesto__corner manifesto__corner--tl" aria-hidden />
          <span className="manifesto__corner manifesto__corner--br" aria-hidden />
          <span className="manifesto__stamp" aria-hidden>
            <b>{SITE.year}</b>
            <i>All Black</i>
          </span>
        </Reveal>

        <Reveal className="manifesto__text" x={30} y={0} delay={0.1}>
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            Manifesto
          </span>
          <h2 className="manifesto__title">
            Não seguimos tendências. <em>Criamos presença.</em>
          </h2>
          <p className="manifesto__lead">
            A ROSNER nasceu da rua e veste quem tem atitude: preto absoluto, peças oversized, correntes e
            metais que brilham na medida certa. Estilo é decisão — e a sua começa aqui.
          </p>
          <p className="manifesto__body">
            Do tênis que domina a cidade ao relógio que atravessa gerações, do perfume que deixa rastro ao
            detalhe dourado que assina o look: reunimos as marcas mais desejadas com curadoria própria.
          </p>
          <div className="manifesto__cta">
            <Button to="/loja" variant="outline" size="lg" arrow>
              CONHECER A COLEÇÃO
            </Button>
            <span className="manifesto__sign">{SITE.slogan}</span>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
