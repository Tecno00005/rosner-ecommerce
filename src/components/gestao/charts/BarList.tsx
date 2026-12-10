import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from '@/utils/format'
import { formatarPct } from './base'

export interface ItemBarra {
  chave: string
  rotulo: string
  valor: number
  /** Texto secundário visível na linha (ex.: "12 un. · Óculos") */
  detalhe?: string
  /** Linhas extras do tooltip/tabela (ex.: "3 vendas") */
  dica?: string
}

interface BarListProps {
  itens: ItemBarra[]
  /** Nome da medida ("Receita", "Unidades") — cabeçalho da tabela e resumo */
  nomeSerie: string
  formatarValor: (n: number) => string
  /** Quantas linhas mostrar (o restante continua na tabela) */
  limite?: number
  /** Mostrar a participação (% do total) no tooltip e na tabela */
  mostrarParticipacao?: boolean
  resumo?: string
  vazio?: ReactNode
  className?: string
}

/**
 * Ranking horizontal: uma cor só (série única, sem legenda — o título do card nomeia a medida),
 * barras finas (≤ 24 px) com ponta arredondada e base reta, nome e valor sempre visíveis em texto.
 * Tooltip por ponteiro e por teclado (setas ↑/↓ no gráfico focado) + tabela em <details>.
 */
export default function BarList({
  itens,
  nomeSerie,
  formatarValor,
  limite = 8,
  mostrarParticipacao = true,
  resumo,
  vazio,
  className,
}: BarListProps) {
  const [ativo, setAtivo] = useState<number | null>(null)
  const [anuncio, setAnuncio] = useState('')

  const total = useMemo(() => itens.reduce((s, i) => s + i.valor, 0), [itens])
  const visiveis = itens.slice(0, limite)
  const max = visiveis.reduce((m, i) => Math.max(m, i.valor), 0)
  const n = visiveis.length

  const texto = (i: ItemBarra) =>
    [
      `${i.rotulo}: ${formatarValor(i.valor)}`,
      mostrarParticipacao && total > 0 ? `${formatarPct(i.valor / total)} do total` : '',
      i.detalhe ?? '',
      i.dica ?? '',
    ]
      .filter(Boolean)
      .join(', ')

  const resumoAuto = useMemo(() => {
    if (!n) return `${nomeSerie}: sem dados.`
    const top = visiveis
      .slice(0, 3)
      .map((i) => `${i.rotulo} (${formatarValor(i.valor)})`)
      .join(', ')
    return `Ranking de ${nomeSerie.toLowerCase()} com ${itens.length} ${itens.length === 1 ? 'item' : 'itens'}. Maiores: ${top}. Use as setas para percorrer.`
  }, [n, visiveis, itens.length, nomeSerie, formatarValor])

  if (!n) return <>{vazio ?? <p className="gst-chart-vazio">Sem dados no período.</p>}</>

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    let i: number
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') i = Math.min(n - 1, (ativo ?? -1) + 1)
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') i = Math.max(0, (ativo ?? n) - 1)
    else if (e.key === 'Home') i = 0
    else if (e.key === 'End') i = n - 1
    else if (e.key === 'Escape') {
      setAtivo(null)
      return
    } else return
    e.preventDefault()
    setAtivo(i)
    setAnuncio(texto(visiveis[i]))
  }

  return (
    <figure className={cx('gst-chart', 'gst-chart--barras', className)}>
      <div
        className="gst-chart-barras"
        role="img"
        aria-roledescription="gráfico"
        aria-label={resumo ?? resumoAuto}
        tabIndex={0}
        onKeyDown={aoTeclar}
        onFocus={() => ativo == null && setAtivo(0)}
        onBlur={() => setAtivo(null)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAtivo(null)}
      >
        {visiveis.map((item, i) => {
          const frac = max > 0 ? item.valor / max : 0
          return (
            <div
              key={item.chave}
              className={cx('gst-chart-barra', ativo === i && 'is-ativo', ativo != null && ativo !== i && 'is-apagado')}
              onPointerEnter={() => setAtivo(i)}
              onPointerDown={() => setAtivo(i)}
            >
              <span className="gst-chart-barra__nome" title={item.rotulo}>
                <span className="gst-chart-barra__texto">{item.rotulo}</span>
                {item.detalhe && <small className="gst-chart-barra__detalhe">{item.detalhe}</small>}
              </span>
              <span className="gst-chart-barra__trilho">
                <span
                  className="gst-chart-barra__fill"
                  style={{ width: item.valor > 0 ? `max(3px, ${(frac * 100).toFixed(2)}%)` : 0 }}
                />
              </span>
              <span className="gst-chart-barra__valor">{formatarValor(item.valor)}</span>
              {ativo === i && (
                <span className="gst-chart-tooltip gst-chart-tooltip--barra" aria-hidden>
                  <strong className="gst-chart-tooltip__valor">{formatarValor(item.valor)}</strong>
                  <span className="gst-chart-tooltip__rotulo">{item.rotulo}</span>
                  {mostrarParticipacao && total > 0 && (
                    <span className="gst-chart-tooltip__extra">{formatarPct(item.valor / total)} do total</span>
                  )}
                  {item.dica && <span className="gst-chart-tooltip__extra">{item.dica}</span>}
                </span>
              )}
            </div>
          )
        })}
      </div>
      <span className="sr-only" aria-live="polite">
        {anuncio}
      </span>
      {itens.length > n && (
        <p className="gst-chart-nota">
          Mostrando {n} de {itens.length}. A lista completa está na tabela.
        </p>
      )}

      <details className="gst-chart-tabela">
        <summary>Ver dados em tabela</summary>
        <div className="gst-chart-tabela__scroll">
          <table>
            <caption className="sr-only">{nomeSerie}</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Item</th>
                <th scope="col" className="gst-num">
                  {nomeSerie}
                </th>
                {mostrarParticipacao && (
                  <th scope="col" className="gst-num">
                    %
                  </th>
                )}
                <th scope="col">Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((item, i) => (
                <tr key={item.chave}>
                  <td className="gst-num">{i + 1}</td>
                  <th scope="row">{item.rotulo}</th>
                  <td className="gst-num">{formatarValor(item.valor)}</td>
                  {mostrarParticipacao && (
                    <td className="gst-num">{total > 0 ? formatarPct(item.valor / total) : '-'}</td>
                  )}
                  <td>{[item.detalhe, item.dica].filter(Boolean).join(' · ') || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
