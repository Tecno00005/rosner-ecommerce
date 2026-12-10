import heroLqip from '@/assets/hero-lqip.txt?raw'
import { asset } from '@/utils/asset'

/**
 * Foto principal da home (enviada pela ROSNER): paisagem 1672 × 941, modelo à direita e
 * fundo escuro à esquerda (onde fica o texto). Arquivos em public/campaign/: AVIF + WebP
 * em 4 larguras, sem ampliar além do original.
 */
export const HERO_WIDTHS = [640, 1024, 1440, 1672] as const

/**
 * Ponto "Look similar" sobre a foto: posição em % da área do Hero (x da esquerda, y do topo)
 * → produto. A foto é full-bleed (object-fit: cover ancorado à direita), então confira o
 * ponto em mais de uma largura de tela antes de publicar.
 */
export interface HeroHotspot {
  id: string
  x: number
  y: number
  productId: string
  label: string
  /** Lado em que o cartão abre. Padrão: para dentro da foto (x > 50 → 'left'). */
  side?: 'left' | 'right'
  /** Abre o cartão ABAIXO do ponto, para pontos perto do topo (longe do header fixo). */
  below?: boolean
}

/**
 * Peças da loja semelhantes às da foto. Vazio: os produtos de demonstração que existiam
 * aqui não estão na loja real. Com a lista vazia, a camada de pontos nem é renderizada.
 */
const HERO_HOTSPOTS: readonly HeroHotspot[] = []

export const HERO = {
  width: 1672,
  height: 941,
  alt: 'Modelo ROSNER de camiseta preta oversized ajustando óculos escuros',
  avif: HERO_WIDTHS.map((w) => `${asset(`campaign/hero-${w}.avif`)} ${w}w`).join(', '),
  webp: HERO_WIDTHS.map((w) => `${asset(`campaign/hero-${w}.webp`)} ${w}w`).join(', '),
  fallback: asset('campaign/hero-1440.webp'),
  /**
   * A foto cobre o Hero (cover): a largura desenhada é a maior entre a largura da tela e a
   * altura da caixa × 1672/941 (≈ 178vh). No desktop a caixa tem no máximo 62,5vw de altura
   * (ver hero.css), então a largura fica em até ≈ 111vw. Mantenha igual ao `imagesizes` do
   * preload em index.html, senão o navegador pode baixar dois arquivos diferentes.
   */
  sizes: '(min-width: 900px) and (min-aspect-ratio: 5/4) max(100vw, min(178vh, 111vw)), max(100vw, 178vh)',
  /** placeholder borrado (24×14) exibido enquanto a foto carrega */
  lqip: heroLqip.trim(),
  /** "Look similar": pontos sobre a foto → produtos semelhantes da loja */
  hotspots: HERO_HOTSPOTS,
} as const

/** Foto retrato da campanha anterior (1333 × 2000), usada no Manifesto. */
const MANIFESTO_WIDTHS = [480, 768, 1080] as const
export const MANIFESTO_PHOTO = {
  width: 1333,
  height: 2000,
  avif: MANIFESTO_WIDTHS.map((w) => `${asset(`campaign/manifesto-${w}.avif`)} ${w}w`).join(', '),
  webp: MANIFESTO_WIDTHS.map((w) => `${asset(`campaign/manifesto-${w}.webp`)} ${w}w`).join(', '),
  fallback: asset('campaign/manifesto-768.webp'),
} as const

/** Pôster "MOTION" (retrato 1089 × 1452): seção editorial da home e destaque do Instagram. */
const POSTER_WIDTHS = [480, 768, 1089] as const
export const POSTER = {
  width: 1089,
  height: 1452,
  alt: 'Pôster ROSNER MOTION: modelo de moletom Nike cinza com zíper e calça jeans, em fundo escuro',
  webp: POSTER_WIDTHS.map((w) => `${asset(`campaign/motion-${w}.webp`)} ${w}w`).join(', '),
  fallback: asset('campaign/motion-768.webp'),
} as const
