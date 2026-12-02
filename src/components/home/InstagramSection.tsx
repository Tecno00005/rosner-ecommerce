import { ArrowUpRight } from 'lucide-react'
import { HERO } from '@/config/campaign'
import { SITE } from '@/config/site'
import { IMG } from '@/data/images'
import { asset } from '@/utils/asset'
import Reveal from '@/components/ui/Reveal'
import SmartImage from '@/components/ui/SmartImage'
import { InstagramIcon } from '@/components/ui/SocialIcons'

/**
 * Presença da ROSNER no Instagram. Não há integração com a API: as fotos são do próprio
 * catálogo/campanha e todos os links abrem o perfil oficial em nova aba.
 */
const TILES = [
  { src: IMG.goldChainEditorial, alt: 'Corrente dourada sobre look preto', pos: '50% 40%' },
  { src: IMG.gsBlack, alt: 'Relógio G-Shock preto em fundo escuro', pos: '50% 50%' },
  { src: IMG.goldChainMacro, alt: 'Corrente dourada sobre fundo preto', pos: '50% 50%' },
  { src: IMG.nikeHoodieBlack2, alt: 'Moletom preto com capuz em muro grafitado', pos: '50% 25%' },
  { src: IMG.pBlackWood, alt: 'Frasco de perfume preto com tampa de madeira', pos: '50% 50%' },
  { src: IMG.sneakerJordan, alt: 'Tênis de cano baixo preto, branco e vermelho', pos: '50% 55%' },
]

/*
 * `sizes` medidos no CSS (sections.css): < 1000px o mosaico ocupa o container (≈ 92vw) em
 * 3 colunas (gap 8px) → foto ≈ 30vw, destaque (2 colunas) ≈ 62vw. ≥ 1000px o mosaico é a
 * coluna 7fr de "5fr 7fr" em 4 colunas (gap 10px) → foto ≈ 12vw, destaque ≈ 25vw; a partir
 * de 1592px o container trava em 1480px → foto ≈ 194px, destaque ≈ 399px.
 */
const TILE_SIZES = '(max-width: 999px) 31vw, (max-width: 1591px) 12vw, 200px'
const HERO_TILE_SIZES = '(max-width: 999px) 62vw, (max-width: 1591px) 25vw, 400px'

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
          <p className="insta__sub">Entre no nosso universo. Descubra as novidades e acompanhe nosso estilo.</p>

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
          <a {...linkProps} className="insta__tile insta__tile--hero" aria-label="Campanha All Black no Instagram (abre em nova aba)">
            <picture className="insta__campaign">
              <source type="image/avif" srcSet={HERO.avif} sizes={HERO_TILE_SIZES} />
              <source type="image/webp" srcSet={HERO.webp} sizes={HERO_TILE_SIZES} />
              <img src={HERO.fallback} width={HERO.width} height={HERO.height} alt="Campanha All Black ROSNER" loading="lazy" decoding="async" />
            </picture>
            <span className="insta__hover" aria-hidden>
              <InstagramIcon size={28} />
            </span>
          </a>
          {TILES.map((t) => (
            <a key={t.alt} {...linkProps} className="insta__tile" aria-label={`${t.alt} — ver no Instagram (abre em nova aba)`}>
              <SmartImage
                src={t.src}
                alt={t.alt}
                imgClassName="insta__img"
                position={t.pos}
                maxWidth={600}
                sizes={TILE_SIZES}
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
