import adidas from '@/assets/marcas/adidas.svg'
import lacoste from '@/assets/marcas/lacoste.svg'
import nike from '@/assets/marcas/nike.svg'
import quiksilver from '@/assets/marcas/quiksilver.svg'
import ralphLauren from '@/assets/marcas/ralph-lauren.svg'
import tommy from '@/assets/marcas/tommy-hilfiger.svg'
import zara from '@/assets/marcas/zara.svg'

/**
 * Marcas do painel animado da home. Os logos são SVGs locais (sem carregar nada de
 * terceiros), exibidos em uma cor só pelo CSS (máscara), para combinar com o fundo escuro.
 *
 * Origem dos arquivos (src/assets/marcas):
 * - nike, adidas, zara: Simple Icons (CC0) — https://simpleicons.org
 * - lacoste, tommy-hilfiger, ralph-lauren, quiksilver: Wikimedia Commons (domínio público
 *   por serem logotipos só de texto/formas simples). As marcas pertencem aos seus donos.
 *
 * `logo` ausente = nome em tipografia (marca sem arquivo de logo livre, ex.: Aramis).
 * `altura` é relativa (1 = altura padrão): logos quadrados precisam de mais altura que
 * logotipos só de letras para ter o mesmo "peso" visual.
 */
export interface MarcaTicker {
  nome: string
  logo?: string
  /** largura ÷ altura do desenho — reserva o espaço certo antes do SVG carregar */
  proporcao: number
  altura?: number
  /** só para marcas sem arquivo de logo: nome em serifa (estilo do logotipo original) */
  serif?: boolean
}

export const TICKER_BRANDS: MarcaTicker[] = [
  { nome: 'Nike', logo: nike, proporcao: 1, altura: 1.9 },
  { nome: 'Adidas', logo: adidas, proporcao: 1, altura: 2 },
  { nome: 'Lacoste', logo: lacoste, proporcao: 474.54 / 84.11, altura: 1.25 },
  { nome: 'Zara', logo: zara, proporcao: 1, altura: 2.7 },
  { nome: 'Quiksilver', logo: quiksilver, proporcao: 185.83 / 25.35, altura: 1 },
  { nome: 'Tommy Hilfiger', logo: tommy, proporcao: 566.9 / 31.5, altura: 0.8 },
  { nome: 'Ralph Lauren', logo: ralphLauren, proporcao: 349.6 / 25.2, altura: 0.75 },
  { nome: 'Aramis', proporcao: 0, serif: true },
]
