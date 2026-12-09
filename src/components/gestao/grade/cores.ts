/**
 * Cores padrão da paleta da Gestão (moda masculina) + conversões de cor usadas pelo seletor
 * personalizado. Os nomes são os que aparecem para o cliente na loja.
 */

export interface CorNomeada {
  nome: string
  /** '#RRGGBB' */
  hex: string
}

/** Grade de cores padrão, em linhas (como a paleta do Excel). */
export const CORES_PADRAO: CorNomeada[][] = [
  [
    { nome: 'Preto', hex: '#111111' },
    { nome: 'Grafite', hex: '#3A3A3C' },
    { nome: 'Chumbo', hex: '#55595E' },
    { nome: 'Cinza', hex: '#8E8E93' },
    { nome: 'Cinza mescla', hex: '#B9BABC' },
    { nome: 'Gelo', hex: '#E4E5E1' },
    { nome: 'Off-white', hex: '#F3EFE6' },
    { nome: 'Branco', hex: '#FFFFFF' },
  ],
  [
    { nome: 'Azul marinho', hex: '#1B2A4A' },
    { nome: 'Jeans escuro', hex: '#2B3F5C' },
    { nome: 'Azul royal', hex: '#2A52BE' },
    { nome: 'Jeans', hex: '#4A6FA5' },
    { nome: 'Azul', hex: '#2F80C9' },
    { nome: 'Azul claro', hex: '#8EC5E8' },
    { nome: 'Azul petróleo', hex: '#1F5662' },
    { nome: 'Verde-água', hex: '#7FD1C1' },
  ],
  [
    { nome: 'Verde musgo', hex: '#3F4A2B' },
    { nome: 'Verde militar', hex: '#4B5320' },
    { nome: 'Verde', hex: '#2E7D32' },
    { nome: 'Verde bandeira', hex: '#1F6B3A' },
    { nome: 'Verde-limão', hex: '#9CCC3C' },
    { nome: 'Caqui', hex: '#B9A47A' },
    { nome: 'Bege', hex: '#D9C7A7' },
    { nome: 'Areia', hex: '#E5D8BD' },
  ],
  [
    { nome: 'Vinho', hex: '#4E1424' },
    { nome: 'Bordô', hex: '#7A1F2B' },
    { nome: 'Vermelho', hex: '#C62828' },
    { nome: 'Coral', hex: '#FF7F6B' },
    { nome: 'Terracota', hex: '#B5532F' },
    { nome: 'Laranja', hex: '#EF6C00' },
    { nome: 'Mostarda', hex: '#D4A017' },
    { nome: 'Amarelo', hex: '#F9D648' },
  ],
  [
    { nome: 'Café', hex: '#3E2A20' },
    { nome: 'Marrom', hex: '#5B3A29' },
    { nome: 'Caramelo', hex: '#A8672F' },
    { nome: 'Rosa', hex: '#E987A8' },
    { nome: 'Rosa claro', hex: '#F7CFDC' },
    { nome: 'Roxo', hex: '#5E35B1' },
    { nome: 'Lilás', hex: '#B39DDB' },
    { nome: 'Dourado', hex: '#C6A15B' },
  ],
]

export const TODAS_CORES_PADRAO: CorNomeada[] = CORES_PADRAO.flat()

/* ───────────── Conversões ───────────── */

export interface Rgb {
  r: number
  g: number
  b: number
}
/** h 0–360, s 0–100, l 0–100 */
export interface Hsl {
  h: number
  s: number
  l: number
}

const limitar = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export function hexValido(hex: string): boolean {
  return /^#[0-9A-F]{6}$/i.test(hex.trim())
}

/** '#abc', 'abc', '#AABBCC' → '#AABBCC' (ou null). */
export function normalizarHex(txt: string): string | null {
  let s = txt.trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('')
  return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toUpperCase()}` : null
}

export function hexParaRgb(hex: string): Rgb {
  const h = normalizarHex(hex) ?? '#000000'
  return { r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) }
}

export function rgbParaHex({ r, g, b }: Rgb): string {
  const p = (n: number) => Math.round(limitar(n, 0, 255)).toString(16).padStart(2, '0')
  return `#${p(r)}${p(g)}${p(b)}`.toUpperCase()
}

export function rgbParaHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
  }
  return { h, s: s * 100, l: l * 100 }
}

export function hslParaRgb({ h, s, l }: Hsl): Rgb {
  const sn = limitar(s, 0, 100) / 100
  const ln = limitar(l, 0, 100) / 100
  const k = (n: number) => (n + h / 30) % 12
  const a = sn * Math.min(ln, 1 - ln)
  const f = (n: number) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255 }
}

/** Luminância relativa (0 = preto, 1 = branco) — para escolher texto/borda legível sobre a cor. */
export function luminancia(hex: string): number {
  const { r, g, b } = hexParaRgb(hex)
  const c = (v: number) => {
    const n = v / 255
    return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b)
}

/** Cor padrão mais parecida (distância no espaço RGB ponderado) — sugere o nome da cor criada. */
export function corPadraoMaisProxima(hex: string): CorNomeada {
  const a = hexParaRgb(hex)
  let melhor = TODAS_CORES_PADRAO[0]
  let menor = Infinity
  for (const c of TODAS_CORES_PADRAO) {
    const b = hexParaRgb(c.hex)
    const rm = (a.r + b.r) / 2
    const d = Math.sqrt(
      (2 + rm / 256) * (a.r - b.r) ** 2 + 4 * (a.g - b.g) ** 2 + (2 + (255 - rm) / 256) * (a.b - b.b) ** 2,
    )
    if (d < menor) {
      menor = d
      melhor = c
    }
  }
  return melhor
}

/** Cor padrão pelo nome (sem diferenciar maiúsculas/acentos). */
export function corPadraoPorNome(nome: string): CorNomeada | undefined {
  const chave = semAcento(nome)
  return TODAS_CORES_PADRAO.find((c) => semAcento(c.nome) === chave)
}

function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
}
