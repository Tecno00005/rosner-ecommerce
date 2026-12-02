import heroLqip from '@/assets/hero-lqip.txt?raw'
import { asset } from '@/utils/asset'

/**
 * Campanha principal (foto oficial enviada pela ROSNER). Arquivos otimizados em
 * public/campaign/: AVIF + WebP em 4 larguras, gerados a partir do original 1333 × 2000.
 */
export const HERO_WIDTHS = [480, 768, 1080, 1333] as const

/** Ponto "Look similar" sobre a foto: posição em % da foto (x da esquerda, y do topo) → produto. */
export interface HeroHotspot {
  id: string
  x: number
  y: number
  productId: string
  label: string
  /** Lado em que o cartão abre. Padrão: para dentro da foto (x > 50 → 'left'). */
  side?: 'left' | 'right'
  /** Abre o cartão ABAIXO do ponto — para pontos perto do topo (longe do header fixo). */
  below?: boolean
}

/**
 * Peças da loja SEMELHANTES às da foto (não são os itens exatos da campanha — o texto do
 * cartão diz "Look similar"). Óculos: linha própria ROSNER; corrente: banho de ouro.
 */
const HERO_HOTSPOTS: readonly HeroHotspot[] = [
  { id: 'corrente', x: 27, y: 56, productId: 'rsn-035', label: 'Corrente' },
  // haste/lateral direita da armação; cartão abre para baixo e para dentro da foto
  { id: 'oculos', x: 72.5, y: 10, productId: 'rsn-021', label: 'Óculos', side: 'left', below: true },
]

export const HERO = {
  width: 1333,
  height: 2000,
  alt: 'Modelo ROSNER com moletom preto, correntes douradas e óculos escuros — campanha All Black',
  avif: HERO_WIDTHS.map((w) => `${asset(`campaign/hero-${w}.avif`)} ${w}w`).join(', '),
  webp: HERO_WIDTHS.map((w) => `${asset(`campaign/hero-${w}.webp`)} ${w}w`).join(', '),
  fallback: asset('campaign/hero-1080.webp'),
  /**
   * mobile: largura total; desktop: a foto ocupa ~64% da altura da viewport em largura
   * (limitada a 52vw em retrato — ver hero.css). Mantenha igual ao `imagesizes` do preload
   * em index.html, senão o navegador pode baixar dois arquivos diferentes.
   */
  sizes: '(max-width: 899px) 100vw, min(64vh, 52vw)',
  /** placeholder borrado (20×30) exibido enquanto a foto carrega */
  lqip: heroLqip.trim(),
  /** "Look similar": pontos sobre a foto → produtos semelhantes da loja */
  hotspots: HERO_HOTSPOTS,
} as const
