import { useMemo, useState, type KeyboardEvent } from 'react'
import { cx } from '@/utils/format'
import { COR_OUTROS, formatarBRLCompacto, formatarPct } from './base'

export interface FatiaDonut {
  chave: string
  rotulo: string
  valor: number
  /** Cor da ENTIDADE (ex.: COR_CANAL.site) — nunca pela posição */
  cor: string
  /** Linha extra no tooltip/legenda (ex.: "12 vendas") */
  detalhe?: string
}

interface DonutChartProps {
  /** Na ordem fixa das entidades (a ordem não muda com os valores) */
  fatias: FatiaDonut[]
  /** Nome do conjunto ("Receita por canal") */
  nomeSerie: string
  formatarValor: (n: number) => string
  /** Máximo de fatias; o excedente (menores) vira "Outros". Padrão 6. */
  maxFatias?: number
  /** Texto pequeno no centro (padrão "Total") */
  rotuloCentro?: string
  /** Formato do total no centro (espaço curto; padrão: R$ compacto). O valor exato fica na legenda/tooltip. */
  formatarCentro?: (n: number) => string
  resumo?: string
  className?: string
}

const TAM = 200
const R_EXT = 96
const R_INT = 62
const VAO_PX = 2 // vão de 2 px (cor da superfície) entre fatias

interface FatiaCalc extends FatiaDonut {
  inicio: number
  fim: number
  frac: number
}

function ponto(r: number, ang: number): [number, number] {
  return [TAM / 2 + r * Math.cos(ang), TAM / 2 + r * Math.sin(ang)]
}

/** Setor de anel entre os ângulos a0..a1 (radianos, 0 = 3h, sentido horário). */
function arco(a0: number, a1: number): string {
  const grande = a1 - a0 > Math.PI ? 1 : 0
  const [x0, y0] = ponto(R_EXT, a0)
  const [x1, y1] = ponto(R_EXT, a1)
  const [x2, y2] = ponto(R_INT, a1)
  const [x3, y3] = ponto(R_INT, a0)
  return `M${x0},${y0}A${R_EXT},${R_EXT} 0 ${grande} 1 ${x1},${y1}L${x2},${y2}A${R_INT},${R_INT} 0 ${grande} 0 ${x3},${y3}Z`
}

/** Anel completo (uma fatia só = 100%). */
const ANEL_CHEIO = `M${TAM / 2 + R_EXT},${TAM / 2}A${R_EXT},${R_EXT} 0 1 1 ${TAM / 2 - R_EXT},${TAM / 2}A${R_EXT},${R_EXT} 0 1 1 ${TAM / 2 + R_EXT},${TAM / 2}ZM${TAM / 2 + R_INT},${TAM / 2}A${R_INT},${R_INT} 0 1 0 ${TAM / 2 - R_INT},${TAM / 2}A${R_INT},${R_INT} 0 1 0 ${TAM / 2 + R_INT},${TAM / 2}Z`

/**
 * Participação (≤ 6 fatias + "Outros"), com legenda SEMPRE visível trazendo valor e % de cada
 * parte — a identidade nunca depende só da cor e a legenda é a alternativa textual completa.
 * Fatias zeradas não são desenhadas. Tooltip por ponteiro e por teclado (setas no anel focado).
 */
export default function DonutChart({
  fatias,
  nomeSerie,
  formatarValor,
  maxFatias = 6,
  rotuloCentro = 'Total',
  formatarCentro = formatarBRLCompacto,
  resumo,
  className,
}: DonutChartProps) {
  const [ativo, setAtivo] = useState<number | null>(null)
  const [anuncio, setAnuncio] = useState('')

  const { lista, total } = useMemo(() => {
    const positivas = fatias.filter((f) => f.valor > 0)
    let visiveis = positivas
    if (positivas.length > maxFatias) {
      // mantém as maiores (na ordem original das entidades) e junta o resto em "Outros"
      const manter = new Set(
        [...positivas]
          .sort((a, b) => b.valor - a.valor)
          .slice(0, Math.max(1, maxFatias - 1))
          .map((f) => f.chave),
      )
      const resto = positivas.filter((f) => !manter.has(f.chave))
      visiveis = [
        ...positivas.filter((f) => manter.has(f.chave)),
        {
          chave: '__outros',
          rotulo: 'Outros',
          valor: resto.reduce((s, f) => s + f.valor, 0),
          cor: COR_OUTROS,
          detalhe: resto.map((f) => f.rotulo).join(', '),
        },
      ]
    }
    const soma = visiveis.reduce((s, f) => s + f.valor, 0)
    let acc = -Math.PI / 2
    const calc: FatiaCalc[] = visiveis.map((f) => {
      const frac = soma > 0 ? f.valor / soma : 0
      const inicio = acc
      acc += frac * Math.PI * 2
      return { ...f, inicio, fim: acc, frac }
    })
    return { lista: calc, total: soma }
  }, [fatias, maxFatias])

  const n = lista.length
  const texto = (f: FatiaCalc) =>
    `${f.rotulo}: ${formatarValor(f.valor)}, ${formatarPct(f.frac)}${f.detalhe ? `, ${f.detalhe}` : ''}`

  const resumoAuto = n
    ? `Gráfico de rosca: ${nomeSerie}. Total ${formatarValor(total)}. ${lista.map(texto).join('; ')}.`
    : `${nomeSerie}: sem dados no período.`

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (!n) return
    let i: number
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') i = ((ativo ?? -1) + 1) % n
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') i = ((ativo ?? n) - 1 + n) % n
    else if (e.key === 'Home') i = 0
    else if (e.key === 'End') i = n - 1
    else if (e.key === 'Escape') {
      setAtivo(null)
      return
    } else return
    e.preventDefault()
    setAtivo(i)
    setAnuncio(texto(lista[i]))
  }

  if (!n) return <p className="gst-chart-vazio">Sem vendas no período.</p>

  const fAtiva = ativo != null ? lista[ativo] : null
  const meio = fAtiva ? (fAtiva.inicio + fAtiva.fim) / 2 : 0
  const [tx, ty] = ponto((R_EXT + R_INT) / 2, meio)

  return (
    <figure className={cx('gst-chart', 'gst-chart--donut', className)}>
      <div
        className="gst-chart-donut"
        role="img"
        aria-roledescription="gráfico"
        aria-label={resumo ?? resumoAuto}
        tabIndex={0}
        onKeyDown={aoTeclar}
        onFocus={() => ativo == null && setAtivo(0)}
        onBlur={() => setAtivo(null)}
      >
        <svg viewBox={`0 0 ${TAM} ${TAM}`} aria-hidden focusable="false" className="gst-chart-svg">
          {n === 1 ? (
            <path d={ANEL_CHEIO} fillRule="evenodd" style={{ fill: lista[0].cor }} className="gst-chart-fatia" />
          ) : (
            lista.map((f, i) => {
              // vão constante de ~2 px medido no raio interno; fatias muito finas mantêm ao menos um fio
              const vao = VAO_PX / R_INT
              const a0 = f.inicio + vao / 2
              const a1 = Math.max(a0 + 0.004, f.fim - vao / 2)
              return (
                <path
                  key={f.chave}
                  d={arco(a0, a1)}
                  style={{ fill: f.cor }}
                  className={cx('gst-chart-fatia', ativo === i && 'is-ativo', ativo != null && ativo !== i && 'is-apagado')}
                  onPointerEnter={() => setAtivo(i)}
                  onPointerDown={() => setAtivo(i)}
                  onPointerLeave={(e) => e.pointerType === 'mouse' && setAtivo(null)}
                />
              )
            })
          )}
        </svg>
        <div className="gst-chart-donut__centro" aria-hidden>
          {fAtiva ? (
            <>
              <strong>{formatarPct(fAtiva.frac)}</strong>
              <span>{fAtiva.rotulo}</span>
            </>
          ) : (
            <>
              <strong>{formatarCentro(total)}</strong>
              <span>{rotuloCentro}</span>
            </>
          )}
        </div>
        {fAtiva && (
          <div
            className={cx('gst-chart-tooltip', 'gst-chart-tooltip--donut', tx > TAM * 0.55 && 'is-esquerda')}
            style={{ left: `${(tx / TAM) * 100}%`, top: `${(ty / TAM) * 100}%` }}
            aria-hidden
          >
            <strong className="gst-chart-tooltip__valor">{formatarValor(fAtiva.valor)}</strong>
            <span className="gst-chart-tooltip__rotulo">
              <span className="gst-chart-chave" style={{ background: fAtiva.cor }} />
              {fAtiva.rotulo} · {formatarPct(fAtiva.frac)}
            </span>
            {fAtiva.detalhe && <span className="gst-chart-tooltip__extra">{fAtiva.detalhe}</span>}
          </div>
        )}
      </div>
      <span className="sr-only" aria-live="polite">
        {anuncio}
      </span>

      <ul className="gst-chart-legenda" aria-label={`Legenda: ${nomeSerie}`}>
        {lista.map((f, i) => (
          <li
            key={f.chave}
            className={cx(ativo === i && 'is-ativo', ativo != null && ativo !== i && 'is-apagado')}
            onPointerEnter={() => setAtivo(i)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setAtivo(null)}
          >
            <span className="gst-chart-legenda__amostra" style={{ background: f.cor }} aria-hidden />
            <span className="gst-chart-legenda__nome">
              {f.rotulo}
              {f.detalhe && <small>{f.detalhe}</small>}
            </span>
            <span className="gst-chart-legenda__valor">{formatarValor(f.valor)}</span>
            <span className="gst-chart-legenda__pct">{formatarPct(f.frac)}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}
