import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Canal, Pagamento } from '@/gestao/data/types'

/**
 * Base dos gráficos da Gestão (SVG próprio, sem dependências).
 *
 * Paleta categórica (identidade das séries) — tema escuro ROSNER, validada com o método da
 * skill dataviz (scripts/validate_palette.js, modo dark, superfícies #050505 / #0b0b0b / #141414):
 * faixa de luminosidade OKLCH 0,48–0,70, croma ≥ 0,10, contraste ≥ 3:1, e — na ordem abaixo,
 * inclusive o par último↔primeiro do anel do donut — ΔE CVD (protan/deutan) ≥ 11,7 e ΔE normal ≥ 19,4.
 *   1 ouro     #c0953f  (o dourado da marca #c6a15b ajustado à faixa: L 0,73→0,69, C 0,099→0,115)
 *   2 azul     #338ced
 *   3 verde-água #00a888
 *   4 violeta  #9887ef
 *   5 magenta  #e24d8b
 *   "Outro(s)" #66615a  (neutro quente, croma baixo de propósito = desenfatizado; contraste ≥ 3:1;
 *                        ΔE CVD 8,4 contra magenta e ≥ 20 contra ouro, seus vizinhos no anel)
 * Rótulos e valores usam as tintas de texto, nunca a cor da série; o donut sempre tem legenda
 * com valor e % (identidade nunca só pela cor) e 2 px de vão entre fatias.
 * As cores ficam em variáveis CSS (gestao-dashboard.css); aqui só as referências.
 * A cor segue a ENTIDADE (canal/pagamento), nunca a posição no ranking.
 */
export const COR_SERIE = [
  'var(--gst-serie-1)',
  'var(--gst-serie-2)',
  'var(--gst-serie-3)',
  'var(--gst-serie-4)',
  'var(--gst-serie-5)',
] as const
export const COR_OUTROS = 'var(--gst-serie-outros)'

export const COR_CANAL: Record<Canal, string> = {
  site: COR_SERIE[0],
  loja_fisica: COR_SERIE[1],
  whatsapp: COR_SERIE[2],
  instagram: COR_SERIE[3],
  outro: COR_OUTROS,
}

export const COR_PAGAMENTO: Record<Pagamento, string> = {
  pix: COR_SERIE[0],
  credito: COR_SERIE[1],
  debito: COR_SERIE[2],
  dinheiro: COR_SERIE[3],
  boleto: COR_SERIE[4],
  crediario: 'var(--gst-serie-6)',
  outro: COR_OUTROS,
}

/** Largura atual de um elemento (ResizeObserver), para desenhar o SVG em pixels reais (texto nítido). */
export function useLargura<T extends HTMLElement>(inicial = 640): [RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [largura, setLargura] = useState(inicial)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => {
      const w = Math.round(el.getBoundingClientRect().width)
      if (w > 0) setLargura((atual) => (atual === w ? atual : w))
    }
    medir()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', medir)
      return () => window.removeEventListener('resize', medir)
    }
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, largura]
}

/**
 * Passo "redondo" (1, 2, 2,5, 5 × 10^n) para ~`alvo` divisões até `max`.
 * `inteiro`: métricas de contagem (nº de vendas) — só passos inteiros 1, 2, 5 × 10^n (mínimo 1),
 * para o eixo nunca mostrar rótulos repetidos/arredondados ("0, 1, 1, 2, 2").
 */
export function ticksLimpos(max: number, alvo = 4, inteiro = false): number[] {
  if (!(max > 0)) return [0, 1]
  const bruto = max / alvo
  const mag = 10 ** Math.floor(Math.log10(bruto))
  const norm = bruto / mag
  let passo = inteiro
    ? Math.max(1, (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag)
    : (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
  if (inteiro) passo = Math.round(passo)
  const topo = Math.ceil(max / passo - 1e-9) * passo
  const ticks: number[] = []
  for (let v = 0; v <= topo + passo / 2; v += passo) ticks.push(Math.round(v * 100) / 100)
  return ticks
}

const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const umaCasa = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

/**
 * Formatador do eixo em R$: valores por extenso abaixo de 10.000 ("R$ 2.000") e compactos a
 * partir daí ("R$ 15 mil", "R$ 1,2 mi") — um estilo só por eixo, decidido pelo maior tick.
 */
export function formatadorEixoBRL(maiorTick: number): (n: number) => string {
  if (maiorTick < 10_000) return (n) => `R$ ${inteiro.format(n)}`
  if (maiorTick < 1_000_000) return (n) => (n === 0 ? 'R$ 0' : `R$ ${umaCasa.format(n / 1000)} mil`)
  return (n) => (n === 0 ? 'R$ 0' : `R$ ${umaCasa.format(n / 1_000_000)} mi`)
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
/** R$ compacto para espaços curtos: "R$ 980", "R$ 185,4 mil", "R$ 1,2 mi". */
export function formatarBRLCompacto(n: number): string {
  const abs = Math.abs(n)
  if (abs < 10_000) return brl.format(n)
  if (abs < 1_000_000) return `R$ ${umaCasa.format(n / 1000)} mil`
  return `R$ ${umaCasa.format(n / 1_000_000)} mi`
}

export function formatadorEixoInteiro(maiorTick: number): (n: number) => string {
  if (maiorTick < 10_000) return (n) => inteiro.format(n)
  return (n) => (n === 0 ? '0' : `${umaCasa.format(n / 1000)} mil`)
}

const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
/** 0.4567 → "45,7%" */
export const formatarPct = (fracao: number): string => pct.format(Number.isFinite(fracao) ? fracao : 0)

/** Largura aproximada de um texto de 11–12 px (para reservar margem do eixo sem medir o DOM). */
export const larguraTexto = (s: string, px = 11): number => Math.ceil(s.length * px * 0.58)

export const limitar = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))
