import { POSTER } from '@/config/campaign'
import Button from '@/components/ui/Button'
import Reveal from '@/components/ui/Reveal'

/**
 * Largura real do pôster (campaign.css): < 900px ocupa o container até 520px;
 * ≥ 900px é a coluna 5fr de "5fr 6fr" (≈ 39vw), limitada a 560px.
 */
const POSTER_SIZES = '(max-width: 899px) min(92vw, 520px), min(39vw, 560px)'

/** Seção editorial com o pôster "MOTION" da ROSNER e um atalho para a loja. */
export default function CampaignPoster() {
  return (
    <section className="section campaign-poster" aria-labelledby="campaign-poster-title">
      <div className="container-wide campaign-poster__grid">
        <Reveal className="campaign-poster__visual" y={36}>
          <picture className="campaign-poster__frame">
            <source type="image/webp" srcSet={POSTER.webp} sizes={POSTER_SIZES} />
            <img
              src={POSTER.fallback}
              width={POSTER.width}
              height={POSTER.height}
              alt={POSTER.alt}
              loading="lazy"
              decoding="async"
            />
          </picture>
        </Reveal>

        <Reveal className="campaign-poster__text" delay={0.1}>
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            Editorial ROSNER
          </span>
          <h2 className="display-title" id="campaign-poster-title">
            Em <em>movimento.</em>
          </h2>
          <p className="campaign-poster__lead">
            Moletom com zíper, jeans e tênis. Roupa para usar o dia inteiro.
          </p>
          <div className="campaign-poster__cta">
            <Button to="/loja" variant="gold" size="lg" arrow>
              VER A LOJA
            </Button>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
