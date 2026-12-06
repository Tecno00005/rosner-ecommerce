import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cx } from '@/utils/format'
import { formatadorEixoBRL, larguraTexto, limitar, ticksLimpos, useLargura } from './base'

export interface PontoLinha {
  /** Rótulo curto do eixo X ("05/12", "dez/26") */
  rotulo: string
  /** Rótulo completo (tooltip e tabela) */
  rotuloLongo?: string
  valor: number
}

interface LineAreaChartProps {
  pontos: PontoLinha[]
  /** Nome da série ("Faturamento") — título da tabela e do resumo */
  nomeSerie: string
  formatarValor: (n: number) => string
  /** Formatador do eixo Y a partir do maior tick (padrão: R$ compacto) */
  formatadorEixo?: (maiorTick: number) => (n: number) => string
  /** Altura da área de plotagem + eixo X, em px */
  altura?: number
  /** Resumo para leitores de tela (padrão: gerado a partir dos dados) */
  resumo?: string
  /** Métrica de contagem (ex.: nº de vendas): eixo Y só com valores inteiros */
  apenasInteiros?: boolean
  className?: string
}

const MARGEM = { topo: 22, direita: 14, base: 28 }

/**
 * Série temporal: linha de 2 px + área (lavagem a ~10%), grade em linhas finas, mira vertical
 * que encaixa no ponto mais próximo (ponteiro) ou navega por setas (teclado), rótulo direto só
 * no pico. Alternativa textual: tabela em <details>.
 */
export default function LineAreaChart({
  pontos,
  nomeSerie,
  formatarValor,
  formatadorEixo = formatadorEixoBRL,
  altura = 240,
  resumo,
  apenasInteiros = false,
  className,
}: LineAreaChartProps) {
  const [ref, largura] = useLargura<HTMLDivElement>()
  const [ativo, setAtivo] = useState<number | null>(null)
  const [anuncio, setAnuncio] = useState('')
  const idGradiente = useId().replace(/:/g, '')

  const n = pontos.length
  const max = useMemo(() => pontos.reduce((m, p) => Math.max(m, p.valor), 0), [pontos])
  const ticks = useMemo(
    () => ticksLimpos(max, altura < 200 ? 3 : 4, apenasInteiros),
    [max, altura, apenasInteiros],
  )
  const topo = ticks[ticks.length - 1] || 1
  const fmtEixo = useMemo(() => formatadorEixo(topo), [formatadorEixo, topo])

  const esquerda = Math.max(36, ...ticks.map((t) => larguraTexto(fmtEixo(t)) + 10))
  const plotL = largura - esquerda - MARGEM.direita
  const plotA = altura - MARGEM.topo - MARGEM.base
  const x = (i: number) => esquerda + (n <= 1 ? plotL / 2 : (i * plotL) / (n - 1))
  const y = (v: number) => MARGEM.topo + plotA - (v / topo) * plotA
  const base = y(0)

  const linha = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join('')
  const area = n > 1 ? `${linha}L${x(n - 1).toFixed(1)},${base}L${x(0).toFixed(1)},${base}Z` : ''

  // rótulos do eixo X: no máximo um a cada ~70 px, sempre começando no primeiro
  const maxRotulos = Math.max(2, Math.floor(plotL / 70))
  const passo = Math.max(1, Math.ceil(n / maxRotulos))

  const iPico = max > 0 ? pontos.findIndex((p) => p.valor === max) : -1

  const textoPonto = (i: number) => {
    const p = pontos[i]
    return `${p.rotuloLongo ?? p.rotulo}: ${formatarValor(p.valor)}`
  }

  const resumoAuto = useMemo(() => {
    if (!n) return `${nomeSerie}: sem dados no período.`
    const total = pontos.reduce((s, p) => s + p.valor, 0)
    const ini = pontos[0].rotuloLongo ?? pontos[0].rotulo
    const fim = pontos[n - 1].rotuloLongo ?? pontos[n - 1].rotulo
    const pico = iPico >= 0 ? ` Pico de ${formatarValor(max)} em ${pontos[iPico].rotuloLongo ?? pontos[iPico].rotulo}.` : ''
    return `Gráfico de linha: ${nomeSerie}, ${n} pontos de ${ini} a ${fim}. Total ${formatarValor(total)}.${pico} Use as setas para percorrer os pontos.`
  }, [pontos, n, nomeSerie, formatarValor, iPico, max])

  /** A camada de captura cobre exatamente a largura de plotagem: fração horizontal → índice. */
  function aoMover(e: PointerEvent<SVGRectElement>) {
    if (!n) return
    const r = e.currentTarget.getBoundingClientRect()
    const i = n <= 1 || r.width <= 0 ? 0 : Math.round(((e.clientX - r.left) / r.width) * (n - 1))
    setAtivo(limitar(i, 0, n - 1))
  }

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (!n) return
    let i = ativo ?? n - 1
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') i = Math.min(n - 1, (ativo ?? -1) + 1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') i = Math.max(0, (ativo ?? n) - 1)
    else if (e.key === 'Home') i = 0
    else if (e.key === 'End') i = n - 1
    else if (e.key === 'Escape') {
      setAtivo(null)
      return
    } else return
    e.preventDefault()
    setAtivo(i)
    setAnuncio(textoPonto(i))
  }

  const pAtivo = ativo != null ? pontos[ativo] : null
  const ladoEsquerdo = ativo != null && x(ativo) > largura * 0.62

  return (
    <figure className={cx('gst-chart', 'gst-chart--linha', className)}>
      <div
        ref={ref}
        className="gst-chart-plot"
        style={{ height: altura }}
        role="img"
        aria-roledescription="gráfico"
        aria-label={resumo ?? resumoAuto}
        tabIndex={n ? 0 : -1}
        onKeyDown={aoTeclar}
        onFocus={() => n && ativo == null && setAtivo(n - 1)}
        onBlur={() => setAtivo(null)}
      >
        <svg width={largura} height={altura} aria-hidden focusable="false" className="gst-chart-svg">
          <defs>
            <linearGradient id={idGradiente} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--gst-serie-1)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--gst-serie-1)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* grade + eixo Y */}
          {ticks.map((t) => (
            <g key={t}>
              <line
                className={t === 0 ? 'gst-chart-base' : 'gst-chart-grade'}
                x1={esquerda}
                x2={largura - MARGEM.direita}
                y1={Math.round(y(t)) + 0.5}
                y2={Math.round(y(t)) + 0.5}
              />
              <text className="gst-chart-tick" x={esquerda - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {fmtEixo(t)}
              </text>
            </g>
          ))}

          {/* eixo X */}
          {pontos.map((p, i) =>
            i % passo === 0 ? (
              <text
                key={i}
                className="gst-chart-tick"
                x={x(i)}
                y={altura - 8}
                textAnchor={n > 1 && i === 0 ? 'start' : 'middle'}
              >
                {p.rotulo}
              </text>
            ) : null,
          )}

          {area && <path d={area} fill={`url(#${idGradiente})`} />}
          {n > 1 && <path d={linha} className="gst-chart-linha" />}
          {n === 1 && <circle cx={x(0)} cy={y(pontos[0].valor)} r={4} className="gst-chart-ponto" />}

          {/* rótulo direto só no pico (seletivo) */}
          {iPico >= 0 && ativo == null && (
            <g>
              <circle cx={x(iPico)} cy={y(max)} r={4} className="gst-chart-ponto" />
              <text
                className="gst-chart-rotulo"
                x={limitar(x(iPico), esquerda + 30, largura - MARGEM.direita - 30)}
                y={y(max) - 10}
                textAnchor="middle"
              >
                {formatarValor(max)}
              </text>
            </g>
          )}

          {/* mira */}
          {pAtivo && ativo != null && (
            <g>
              <line
                className="gst-chart-mira"
                x1={Math.round(x(ativo)) + 0.5}
                x2={Math.round(x(ativo)) + 0.5}
                y1={MARGEM.topo - 6}
                y2={base}
              />
              <circle cx={x(ativo)} cy={y(pAtivo.valor)} r={5} className="gst-chart-ponto gst-chart-ponto--ativo" />
            </g>
          )}

          {/* camada de captura do ponteiro (alvo = área inteira, não a linha de 2 px) */}
          <rect
            x={esquerda}
            y={0}
            width={Math.max(0, plotL)}
            height={altura}
            fill="transparent"
            onPointerMove={aoMover}
            onPointerDown={aoMover}
            onPointerLeave={(e) => {
              // no toque o tooltip fica até o próximo toque/fora; no mouse some ao sair
              if (e.pointerType === 'mouse') setAtivo(null)
            }}
          />
        </svg>

        {pAtivo && ativo != null && (
          <div
            className={cx('gst-chart-tooltip', ladoEsquerdo && 'is-esquerda')}
            style={{ left: x(ativo), top: limitar(y(pAtivo.valor), 8, altura - 60) }}
            aria-hidden
          >
            <strong className="gst-chart-tooltip__valor">{formatarValor(pAtivo.valor)}</strong>
            <span className="gst-chart-tooltip__rotulo">
              <span className="gst-chart-chave gst-chart-chave--linha" />
              {pAtivo.rotuloLongo ?? pAtivo.rotulo}
            </span>
          </div>
        )}
      </div>
      <span className="sr-only" aria-live="polite">
        {anuncio}
      </span>

      {n > 0 && (
        <details className="gst-chart-tabela">
          <summary>Ver dados em tabela</summary>
          <div className="gst-chart-tabela__scroll">
            <table>
              <caption className="sr-only">{nomeSerie}</caption>
              <thead>
                <tr>
                  <th scope="col">Período</th>
                  <th scope="col" className="gst-num">
                    {nomeSerie}
                  </th>
                </tr>
              </thead>
              <tbody>
                {pontos.map((p, i) => (
                  <tr key={i}>
                    <th scope="row">{p.rotuloLongo ?? p.rotulo}</th>
                    <td className="gst-num">{formatarValor(p.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  )
}
