import adidasSvg from '@/assets/marcas/adidas.svg?raw'
import lacosteSvg from '@/assets/marcas/lacoste.svg?raw'
import nikeSvg from '@/assets/marcas/nike.svg?raw'
import quiksilverSvg from '@/assets/marcas/quiksilver.svg?raw'
import ralphLaurenSvg from '@/assets/marcas/ralph-lauren.svg?raw'
import tommySvg from '@/assets/marcas/tommy-hilfiger.svg?raw'
import zaraSvg from '@/assets/marcas/zara.svg?raw'

/**
 * Marcas do painel animado da home. Os logos são SVGs locais (sem carregar nada de
 * terceiros), desenhados INLINE no HTML (<symbol> + <use>) com fill: currentColor, em uma
 * cor só para combinar com o fundo escuro.
 *
 * Por que inline e não máscara CSS (mask-image): com máscara, o SVG é tratado como imagem
 * de fundo (o navegador pode rasterizá-lo como bitmap e reamostrar); inline, as curvas são
 * desenhadas direto na resolução da tela, como texto, em qualquer navegador.
 * A outra causa do borrão (medida no Chrome) era a trilha parar/andar em meio pixel:
 * ver o comentário de nitidez em components/home/NewsTicker.tsx.
 *
 * Os arquivos em src/assets/marcas foram limpos (só a geometria: sem cores, estilos,
 * metadados do Illustrator/Inkscape). O mapa de cores some de propósito: tudo vira currentColor.
 *
 * Origem dos arquivos:
 * - nike, adidas, zara: Simple Icons (CC0), https://simpleicons.org
 * - lacoste, tommy-hilfiger, ralph-lauren, quiksilver: Wikimedia Commons (domínio público
 *   por serem logotipos só de texto/formas simples). As marcas pertencem aos seus donos.
 *   Na Tommy Hilfiger, os 4 blocos da bandeira ganharam um vão fino entre si (em vez de
 *   encostados), para a bandeira continuar legível em uma cor só sem emendas irregulares.
 *
 * `logo` ausente = nome em tipografia (marca sem arquivo de logo livre, ex.: Aramis).
 * `altura` é relativa (1 = altura padrão): logos quadrados precisam de mais altura que
 * logotipos só de letras para ter o mesmo "peso" visual.
 */
export interface LogoSvg {
  /** viewBox original do arquivo */
  viewBox: string
  /** conteúdo interno do <svg> (só geometria, sem cores) */
  body: string
  /** largura ÷ altura do desenho (do viewBox): reserva o espaço certo no layout */
  proporcao: number
  /** atributo fill-rule do <svg> raiz, quando o desenho depende dele */
  fillRule?: 'evenodd' | 'nonzero'
}

export interface MarcaTicker {
  nome: string
  logo?: LogoSvg
  altura?: number
  /** só para marcas sem arquivo de logo: nome em serifa (estilo do logotipo original) */
  serif?: boolean
}

/** Extrai viewBox, fill-rule e conteúdo de um SVG limpo (importado com ?raw). */
function svg(raw: string): LogoSvg {
  const open = raw.match(/<svg\b[^>]*>/)
  const viewBox = open?.[0].match(/viewBox="([^"]+)"/)?.[1]
  const close = raw.lastIndexOf('</svg>')
  if (!open || !viewBox || close < 0) throw new Error('SVG de marca inválido')
  const [, , w, h] = viewBox.split(/[\s,]+/).map(Number)
  const fillRule = open[0].match(/fill-rule="(evenodd|nonzero)"/)?.[1] as LogoSvg['fillRule']
  return {
    viewBox,
    body: raw.slice((open.index ?? 0) + open[0].length, close),
    proporcao: w / h,
    fillRule,
  }
}

export const TICKER_BRANDS: MarcaTicker[] = [
  { nome: 'Nike', logo: svg(nikeSvg), altura: 1.9 },
  { nome: 'Adidas', logo: svg(adidasSvg), altura: 2 },
  { nome: 'Lacoste', logo: svg(lacosteSvg), altura: 1.25 },
  { nome: 'Zara', logo: svg(zaraSvg), altura: 2.7 },
  { nome: 'Quiksilver', logo: svg(quiksilverSvg), altura: 1 },
  { nome: 'Tommy Hilfiger', logo: svg(tommySvg), altura: 0.8 },
  { nome: 'Ralph Lauren', logo: svg(ralphLaurenSvg), altura: 0.75 },
  { nome: 'Aramis', serif: true },
]
