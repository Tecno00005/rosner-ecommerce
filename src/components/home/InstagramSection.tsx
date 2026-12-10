import { ArrowUpRight } from 'lucide-react'
import { POSTER } from '@/config/campaign'
import { SITE } from '@/config/site'
import { asset } from '@/utils/asset'
import Reveal from '@/components/ui/Reveal'
import { InstagramIcon } from '@/components/ui/SocialIcons'

/**
 * Presença da ROSNER no Instagram. Não há integração com a API: as fotos são posts reais do
 * perfil da loja (public/instagram/) e todos os links abrem o perfil oficial em nova aba.
 */
const TILES = [
  { file: 'conjunto-zara', w: 600, h: 793, alt: 'Conjunto Zara branco: camisa polo e bermuda canelada', pos: '50% 45%' },
  { file: 'correntes', w: 600, h: 870, alt: 'Correntes, pulseiras e brincos no expositor da loja', pos: '50% 30%' },
  { file: 'conjunto-azul', w: 556, h: 680, alt: 'Conjunto branco com estampa azul: camiseta e bermuda', pos: '50% 50%' },
  { file: 'kit-preto', w: 556, h: 680, alt: 'Kit preto com boné, camiseta e bermuda', pos: '50% 40%' },
  { file: 'look-jeans', w: 560, h: 746, alt: 'Look com calça jeans clara, camiseta preta, perfume e relógio', pos: '50% 40%' },
  { file: 'conjunto-texturizado', w: 556, h: 680, alt: 'Conjunto branco texturizado: camiseta e bermuda', pos: '50% 50%' },
]

/*
 * `sizes` medidos no CSS (sections.css): < 1000px o mosaico ocupa o container (≈ 92vw) em
 * 3 colunas (gap 8px) → foto ≈ 30vw, destaque (2 colunas) ≈ 62vw. ≥ 1000px o mosaico é a
 * coluna 7fr de "5fr 7fr" em 4 colunas (gap 10px) → foto ≈ 12vw, destaque ≈ 25vw; a partir
 * de 1592px o container trava em 1480px → foto ≈ 194px, destaque ≈ 399px.
 */
const POSTER_TILE_SIZES = '(max-width: 999px) 62vw, (max-width: 1591px) 25vw, 400px'

const linkProps = {
  href: SITE.social.instagramUrl,
  target: '_blank',
  rel: 'noopener noreferrer',
} as const

export default function InstagramSection() {
  return (
    <section className="section insta" aria-labelledby="insta-title">
      <div className="container-wide insta__grid">
        <Reveal className="insta__intro">
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            Instagram oficial
          </span>
          <h2 className="display-title" id="insta-title">
            Follow the <em>Rosner.</em>
          </h2>
          <p className="insta__sub">Looks montados com as peças da loja e as novidades assim que chegam.</p>

          <a {...linkProps} className="insta__profile" aria-label={`Perfil ${SITE.social.instagram} no Instagram (abre em nova aba)`}>
            <img className="insta__avatar" src={asset('brand/rosner-badge-256.webp')} width={256} height={256} alt="" loading="lazy" />
            <span className="insta__handle">
              <strong>{SITE.social.instagram}</strong>
              <span>ROSNER · Moda Masculina</span>
            </span>
          </a>

          <a {...linkProps} className="btn btn--gold btn--lg insta__cta">
            <span className="btn__icon">
              <InstagramIcon size={18} />
            </span>
            <span className="btn__label">SEGUIR NO INSTAGRAM</span>
            <ArrowUpRight className="btn__arrow" size={17} aria-hidden />
          </a>
        </Reveal>

        <Reveal className="insta__mosaic" delay={0.1}>
          <a {...linkProps} className="insta__tile insta__tile--hero" aria-label="Pôster ROSNER MOTION no Instagram (abre em nova aba)">
            <picture className="insta__campaign">
              <source type="image/webp" srcSet={POSTER.webp} sizes={POSTER_TILE_SIZES} />
              <img src={POSTER.fallback} width={POSTER.width} height={POSTER.height} alt={POSTER.alt} loading="lazy" decoding="async" />
            </picture>
            <span className="insta__hover" aria-hidden>
              <InstagramIcon size={28} />
            </span>
          </a>
          {TILES.map((t) => (
            <a key={t.alt} {...linkProps} className="insta__tile" aria-label={`${t.alt}: ver no Instagram (abre em nova aba)`}>
              <img
                className="insta__img insta__photo"
                src={asset(`instagram/${t.file}.webp`)}
                width={t.w}
                height={t.h}
                alt={t.alt}
                style={{ objectPosition: t.pos }}
                loading="lazy"
                decoding="async"
              />
              <span className="insta__hover" aria-hidden>
                <InstagramIcon size={24} />
              </span>
            </a>
          ))}
        </Reveal>
      </div>
    </section>
  )
}
