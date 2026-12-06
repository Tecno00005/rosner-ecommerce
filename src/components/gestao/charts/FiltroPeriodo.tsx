import { useCallback, useId, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PRESETS_PERIODO, resolverPeriodo, somarDias, type Periodo, type PresetPeriodo } from '@/gestao/analytics'
import { hojeISO } from '@/gestao/data/format'
import { cx } from '@/utils/format'

export type OpcaoPeriodo = PresetPeriodo | 'tudo'

const OPCOES_VALIDAS = new Set<string>([...PRESETS_PERIODO.map((p) => p.valor), 'tudo'])

/**
 * Período guardado na URL (?periodo=30d | personalizado&de=…&ate=…), para o filtro sobreviver a
 * recarregar a página e poder ser compartilhado. `periodo` = null quando a opção é "tudo".
 */
export function usePeriodoNaUrl(padrao: OpcaoPeriodo = '30d') {
  const [params, setParams] = useSearchParams()
  const hoje = hojeISO()
  const bruto = params.get('periodo') ?? ''
  const opcao = (OPCOES_VALIDAS.has(bruto) ? bruto : padrao) as OpcaoPeriodo
  const deUrl = params.get('de') ?? ''
  const ateUrl = params.get('ate') ?? ''

  const periodo: Periodo | null = useMemo(
    () => (opcao === 'tudo' ? null : resolverPeriodo(opcao, hoje, { de: deUrl, ate: ateUrl })),
    [opcao, hoje, deUrl, ateUrl],
  )

  const definir = useCallback(
    (o: OpcaoPeriodo, de: string, ate: string) => {
      setParams(
        (atual) => {
          const p = new URLSearchParams(atual)
          p.set('periodo', o)
          if (o === 'personalizado') {
            p.set('de', de)
            p.set('ate', ate)
          } else {
            p.delete('de')
            p.delete('ate')
          }
          return p
        },
        { replace: true },
      )
    },
    [setParams],
  )

  return {
    opcao,
    periodo,
    /** Datas exibidas nos campos do intervalo personalizado */
    de: periodo?.de ?? somarDias(hoje, -29),
    ate: periodo?.ate ?? hoje,
    definir,
  }
}

interface FiltroPeriodoProps {
  valor: OpcaoPeriodo
  de: string
  ate: string
  onChange: (valor: OpcaoPeriodo, de: string, ate: string) => void
  /** Inclui "Tudo" (sem recorte de datas) — útil na lista de vendas */
  incluirTudo?: boolean
  /** Texto auxiliar (ex.: intervalo resolvido e comparação) */
  legenda?: string
}

/**
 * Seletor de período (presets primeiro, intervalo personalizado depois) — fica na linha de
 * filtros acima de tudo o que ele recorta.
 */
export default function FiltroPeriodo({ valor, de, ate, onChange, incluirTudo, legenda }: FiltroPeriodoProps) {
  const id = useId()
  const opcoes: Array<{ valor: OpcaoPeriodo; rotulo: string }> = incluirTudo
    ? [...PRESETS_PERIODO.filter((p) => p.valor !== 'personalizado'), { valor: 'tudo', rotulo: 'Tudo' }, PRESETS_PERIODO[PRESETS_PERIODO.length - 1]]
    : PRESETS_PERIODO

  return (
    <div className="gst-dash-periodo">
      <div className="gst-dash-periodo__presets" role="group" aria-label="Período">
        {opcoes.map((o) => (
          <button
            key={o.valor}
            type="button"
            className={cx('gst-dash-seg', valor === o.valor && 'is-ativo')}
            aria-pressed={valor === o.valor}
            onClick={() => onChange(o.valor, de, ate)}
          >
            {o.rotulo}
          </button>
        ))}
      </div>
      {valor === 'personalizado' && (
        <div className="gst-dash-periodo__custom">
          <label htmlFor={`${id}-de`} className="gst-dash-periodo__lbl">
            De
          </label>
          <input
            id={`${id}-de`}
            type="date"
            className="gst-input gst-dash-data"
            value={de}
            max={ate || undefined}
            onChange={(e) => onChange('personalizado', e.target.value, ate)}
          />
          <label htmlFor={`${id}-ate`} className="gst-dash-periodo__lbl">
            até
          </label>
          <input
            id={`${id}-ate`}
            type="date"
            className="gst-input gst-dash-data"
            value={ate}
            min={de || undefined}
            onChange={(e) => onChange('personalizado', de, e.target.value)}
          />
        </div>
      )}
      {legenda && <p className="gst-dash-periodo__legenda">{legenda}</p>}
    </div>
  )
}
