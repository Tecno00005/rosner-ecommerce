import { cx } from '@/utils/format'
import { useLargura } from './base'

interface SparklineProps {
  valores: number[]
  /** Resumo para leitores de tela (ex.: "Faturamento por dia no período: de R$ 0 a R$ 1.200") */
  rotulo: string
  altura?: number
  className?: string
}

/**
 * Tendência compacta para cartões de KPI: linha no tom de desênfase e o período atual (último
 * ponto) no acento dourado. Sem eixo e sem tooltip — o número do KPI ao lado é o dado; a série
 * completa está no gráfico principal e na tabela dele.
 */
export default function Sparkline({ valores, rotulo, altura = 30, className }: SparklineProps) {
  const [ref, largura] = useLargura<HTMLDivElement>(120)
  const n = valores.length
  const max = Math.max(0, ...valores)
  const min = Math.min(0, ...valores)
  const pad = 6 // espaço para o ponto final (r 3 + anel 2) não ser cortado
  const x = (i: number) => (n <= 1 ? largura / 2 : pad + (i * (largura - pad * 2)) / (n - 1))
  const y = (v: number) => (max === min ? altura / 2 : pad + (1 - (v - min) / (max - min)) * (altura - pad * 2))
  const d = valores.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')

  return (
    <div ref={ref} className={cx('gst-chart-spark', className)} style={{ height: altura }} role="img" aria-label={rotulo}>
      {n > 0 && (
        <svg width={largura} height={altura} aria-hidden focusable="false">
          {n > 1 && <path d={d} className="gst-chart-spark__linha" />}
          <circle cx={x(n - 1)} cy={y(valores[n - 1])} r={3} className="gst-chart-spark__ponto" />
        </svg>
      )}
    </div>
  )
}
