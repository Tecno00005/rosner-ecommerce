/**
 * Fotografias demonstrativas (Unsplash). Todas as URLs foram validadas (HTTP 200)
 * e conferidas visualmente. Se alguma falhar em runtime, o componente SmartImage
 * exibe um fallback elegante com o monograma ROSNER.
 */
import { asset } from '@/utils/asset'

const BASE = 'https://images.unsplash.com/photo-'
const photo = (id: string) => `${BASE}${id}`

/** Acrescenta parâmetros de dimensionamento do CDN de imagens. */
export function sized(url: string, width: number, quality = 78): string {
  if (!url.startsWith(BASE)) return url
  return `${url}?auto=format&fit=crop&w=${width}&q=${quality}`
}

export const IMG = {
  // Editorial

  // Capas de categoria. Bonés, Óculos, Relógios, Perfumes e Acessórios: fotos enviadas pela
  // ROSNER (public/categorias/, WebP 864 × 1152; há também a versão de 480px). Roupas ainda é do Unsplash.
  coverRoupas: photo('1570570133995-a37b2df86f91'),
  coverBones: asset('categorias/bones-864.webp'),
  coverOculos: asset('categorias/oculos-864.webp'),
  coverRelogios: asset('categorias/relogios-864.webp'),
  coverPerfumes: asset('categorias/perfumes-864.webp'),
  coverAcessorios: asset('categorias/acessorios-864.webp'),

  // V2 — fotos verificadas por auditoria visual (marca da foto = marca do produto)
  nikeHoodieBlack: photo('1570570133995-a37b2df86f91'),
  nikeHoodieBlack2: photo('1570570133998-9a71f391632b'),
  adidasTrackTop: photo('1769971435965-34f388c01a42'),
  adidasTrackTopFront: photo('1598974112994-7845129a5865'),
  levisDark: photo('1780561617181-7c13db18cf66'),
  levisPatches: photo('1779816046822-3c08839e8e69'),
  levisShirt: photo('1715532485865-9e2f720c4107'),
  lacosteCroc: photo('1707578579055-1e327f62c047'),
  beanieBlack: photo('1613724036933-9162fd6a836d'),
  oakleySutro: photo('1658499489144-8d001cd63f96'),
  sportWrapBlack: photo('1708799366365-a24608103bed'),
  sportWrapBlack2: photo('1708799366362-f3533dd266c2'),
  chromeWrap: photo('1756468859840-6bc2dceebe3e'),
  squareOlive: photo('1653038282189-803202722a05'),
  fossilChrono: photo('1557531365-e8b22d93dbd0'),
  seikoAuto: photo('1612817159623-0399784fd0ce'),
  goldCurb: photo('1721807550979-6e662d370e92'),
  goldChainMacro: photo('1771734065116-61e16b353ded'),
  goldChainEditorial: photo('1613498510372-8901cad084a2'),
  pBlackWood: photo('1672848812581-f6e71ffa6839'),
  pBlackRender: photo('1647507653704-bde7f2d6dbf0'),
  pAmberRect: photo('1638295916768-459f6cf440bc'),
  pOrangeBlack: photo('1617661338085-d1ec6a89a6d8'),
  pNavy: photo('1553699357-fdefb876c402'),
  pPinkLight: photo('1608721279136-cd41b752fa41'),

  // Roupas e calçados
  sneakerAirMax: photo('1600185365483-26d7a4cc7519'),
  sneakerJordan: photo('1552346154-21d32810aba3'),
  teeWhite: photo('1521572163474-6864f9cf17ab'),
  teeWall: photo('1581655353564-df123a1eb820'),
  teeGraphic: photo('1503341504253-dff4815485f1'),
  polos: photo('1586363104862-3a5e2ab60d99'),
  dress: photo('1496747611176-843222e1e57c'),

  // Adidas
  adSamba: photo('1718220130188-428c7dc27fd2'),

  // Bonés
  capGrey: photo('1521369909029-2afed882baee'),
  capBlue: photo('1534215754734-18e55d13e346'),
  capBlank: photo('1691256676359-20e5c6d4bc92'),
  capNY: photo('1720534490358-bc2ad29d51d5'),
  capWhiteMan: photo('1622445275576-721325763afe'),

  // Óculos
  sgRose: photo('1508296695146-257a814070b4'),
  sgWoman: photo('1556015048-4d3aa10df74c'),

  // Relógios
  gsBlack: photo('1576420469891-b303889e81bf'),
  gsBlack2: photo('1576420469977-7275a9dc1ccc'),
  gsOrange: photo('1543956872-37cfc5474a71'),
  gsSquare: photo('1605583972719-30bd2ca0705a'),
  gsSquare2: photo('1630452561211-f2914f5a2f68'),
  wSteel: photo('1587836374828-4dbafa94cf0e'),
  wBlue: photo('1523170335258-f5ed11844a49'),
  wDive: photo('1594534475808-b18fc33b045e'),
  wDial: photo('1611243705491-71487c2ed137'),

  // Perfumes (somente fotos sem marcas visíveis)
  pAmberHand: photo('1588405748880-12d1d2a59f75'),
  pGold: photo('1622618991746-fe6004db3a47'),
  pBlack: photo('1784924247174-e8e52265a013'),

  // Acessórios
  aNeck: photo('1620656798579-1984d9e87df7'),
  aBracelet: photo('1573408301185-9146fe634ad0'),
  aGoldNeck: photo('1611085583191-a3b181a88401'),
  aWallet: photo('1627123424574-724758594e93'),
  aBelt: photo('1624222247344-550fb60583dc'),
  aBag: photo('1548036328-c9fa89d128fa'),
} as const
