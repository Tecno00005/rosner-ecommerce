import { AlertTriangle, Inbox, RotateCcw, TrendingDown, TrendingUp, X } from 'lucide-react'
import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ROTULO_STATUS } from '@/gestao/data/format'
import type { StatusVenda } from '@/gestao/data/types'
import { cx } from '@/utils/format'

/**
 * Componentes compartilhados da Gestão (Área do Cliente).
 * Visual denso e legível (ferramenta de trabalho), identidade preto + dourado, classes `gst-`.
 */

export { formatBRL } from '@/utils/format'

/* ───────────── Cabeçalho de página ───────────── */

export function PageHeader({
  titulo,
  subtitulo,
  acoes,
}: {
  titulo: string
  subtitulo?: ReactNode
  acoes?: ReactNode
}) {
  return (
    <header className="gst-page-header">
      <div className="gst-page-header__text">
        <h1 className="gst-page-title">{titulo}</h1>
        {subtitulo && <p className="gst-page-sub">{subtitulo}</p>}
      </div>
      {acoes && <div className="gst-page-actions">{acoes}</div>}
    </header>
  )
}

/* ───────────── Botão ───────────── */

type VarianteBotao = 'primario' | 'secundario' | 'perigo' | 'fantasma'

interface BotaoBase {
  variante?: VarianteBotao
  tamanho?: 'sm' | 'md'
  icone?: ReactNode
  /** Mostra um indicador e desabilita o botão. */
  carregando?: boolean
  className?: string
  children?: ReactNode
}

type BotaoProps = BotaoBase &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & { to?: undefined }
type BotaoLinkProps = BotaoBase & {
  to: string
  onClick?: () => void
  title?: string
  'aria-label'?: string
}

export function Botao(props: BotaoProps | BotaoLinkProps) {
  const { variante = 'secundario', tamanho = 'md', icone, carregando, className, children } = props
  const classes = cx(
    'gst-btn',
    `gst-btn--${variante}`,
    tamanho === 'sm' && 'gst-btn--sm',
    !children && 'gst-btn--icone',
    className,
  )
  const conteudo = (
    <>
      {carregando ? <span className="gst-spin gst-spin--btn" aria-hidden /> : icone}
      {children && <span>{children}</span>}
    </>
  )

  if ('to' in props && props.to) {
    return (
      <Link
        to={props.to}
        className={classes}
        onClick={props.onClick}
        title={props.title}
        aria-label={props['aria-label']}
      >
        {conteudo}
      </Link>
    )
  }

  const {
    variante: _v,
    tamanho: _t,
    icone: _i,
    carregando: _c,
    className: _cn,
    children: _ch,
    to: _to,
    disabled,
    ...resto
  } = props as BotaoProps
  void [_v, _t, _i, _c, _cn, _ch, _to]
  return (
    <button
      type="button"
      className={classes}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      {...resto}
    >
      {conteudo}
    </button>
  )
}

/* ───────────── Card ───────────── */

export function Card({
  titulo,
  subtitulo,
  acoes,
  children,
  className,
  semEspaco,
}: {
  titulo?: ReactNode
  subtitulo?: ReactNode
  acoes?: ReactNode
  children?: ReactNode
  className?: string
  /** Sem padding interno (ex.: tabela ocupando o card inteiro). */
  semEspaco?: boolean
}) {
  const id = useId()
  return (
    <section className={cx('gst-card', className)} aria-labelledby={titulo ? id : undefined}>
      {(titulo || acoes) && (
        <div className="gst-card__head">
          <div>
            {titulo && (
              <h2 id={id} className="gst-card__title">
                {titulo}
              </h2>
            )}
            {subtitulo && <p className="gst-card__sub">{subtitulo}</p>}
          </div>
          {acoes && <div className="gst-card__actions">{acoes}</div>}
        </div>
      )}
      <div className={cx('gst-card__body', semEspaco && 'gst-card__body--flush')}>{children}</div>
    </section>
  )
}

/* ───────────── KPI ───────────── */

export function Kpi({
  rotulo,
  valor,
  detalhe,
  variacao,
  inverterCor,
  icone,
}: {
  rotulo: string
  valor: ReactNode
  detalhe?: ReactNode
  /** Variação percentual vs. período anterior (ex.: 12.5 = +12,5%). null = sem base de comparação. */
  variacao?: number | null
  /** Quando subir é ruim (ex.: cancelamentos). */
  inverterCor?: boolean
  icone?: ReactNode
}) {
  const temVariacao = typeof variacao === 'number' && Number.isFinite(variacao)
  const positivo = temVariacao && (variacao as number) > 0
  const negativo = temVariacao && (variacao as number) < 0
  const bom = inverterCor ? negativo : positivo
  const ruim = inverterCor ? positivo : negativo
  return (
    <div className="gst-kpi">
      <span className="gst-kpi__label">
        {icone && <span className="gst-kpi__icon" aria-hidden>{icone}</span>}
        {rotulo}
      </span>
      <strong className="gst-kpi__value">{valor}</strong>
      {(detalhe || temVariacao) && (
        <span className="gst-kpi__detail">
          {temVariacao && (
            <span className={cx('gst-delta', bom && 'gst-delta--bom', ruim && 'gst-delta--ruim')}>
              {positivo ? (
                <TrendingUp size={13} aria-hidden />
              ) : negativo ? (
                <TrendingDown size={13} aria-hidden />
              ) : null}
              {formatarVariacao(variacao as number)}
            </span>
          )}
          {detalhe}
        </span>
      )}
    </div>
  )
}

const pct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 0 })
/** 12.34 → "+12,3%"; -5 → "−5%"; 0 → "0%". */
export function formatarVariacao(v: number): string {
  if (v === 0) return '0%'
  return `${v > 0 ? '+' : '−'}${pct.format(Math.abs(v))}%`
}

/* ───────────── Estados ───────────── */

export function EmptyState({
  titulo,
  texto,
  acoes,
  icone,
}: {
  titulo: string
  texto?: ReactNode
  acoes?: ReactNode
  icone?: ReactNode
}) {
  return (
    <div className="gst-empty">
      <span className="gst-empty__icon" aria-hidden>
        {icone ?? <Inbox size={22} />}
      </span>
      <p className="gst-empty__title">{titulo}</p>
      {texto && <p className="gst-empty__text">{texto}</p>}
      {acoes && <div className="gst-empty__actions">{acoes}</div>}
    </div>
  )
}

export type TomBadge = 'ok' | 'alerta' | 'perigo' | 'neutro' | 'ouro' | 'info'

/** Selo de status. Use `status` (venda) ou `tom` + texto. */
export function StatusBadge({
  status,
  tom,
  children,
  title,
}: {
  status?: StatusVenda
  tom?: TomBadge
  children?: ReactNode
  title?: string
}) {
  const t: TomBadge = tom ?? (status === 'cancelada' ? 'perigo' : status === 'concluida' ? 'ok' : 'neutro')
  return (
    <span className={cx('gst-badge', `gst-badge--${t}`)} title={title}>
      {children ?? (status ? ROTULO_STATUS[status] : null)}
    </span>
  )
}

export function Spinner({ rotulo = 'Carregando…', inline }: { rotulo?: string; inline?: boolean }) {
  return (
    <div className={cx('gst-loading', inline && 'gst-loading--inline')} role="status">
      <span className="gst-spin" aria-hidden />
      <span className={inline ? undefined : 'gst-loading__text'}>{rotulo}</span>
    </div>
  )
}

export function ErroBox({ mensagem, onTentar }: { mensagem: string; onTentar?: () => void }) {
  return (
    <div className="gst-error" role="alert">
      <AlertTriangle size={18} aria-hidden className="gst-error__icon" />
      <p className="gst-error__text">{mensagem}</p>
      {onTentar && (
        <Botao tamanho="sm" icone={<RotateCcw size={14} aria-hidden />} onClick={onTentar}>
          Tentar novamente
        </Botao>
      )}
    </div>
  )
}

/* ───────────── Modal (foco preso, Esc fecha, foco devolvido) ───────────── */

const FOCAVEIS =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

/** Pilha de modais abertos: só o do topo responde ao teclado. */
const pilhaModais: symbol[] = []

export function Modal({
  aberto,
  titulo,
  descricao,
  onFechar,
  children,
  rodape,
  tamanho = 'md',
  bloquearFechar,
}: {
  aberto: boolean
  titulo: string
  descricao?: ReactNode
  onFechar: () => void
  children?: ReactNode
  rodape?: ReactNode
  tamanho?: 'sm' | 'md' | 'lg'
  /** Impede fechar (ex.: durante uma gravação). */
  bloquearFechar?: boolean
}) {
  const caixa = useRef<HTMLDivElement>(null)
  const tituloId = useId()
  const descId = useId()
  const onFecharRef = useRef(onFechar)
  const bloqueadoRef = useRef(bloquearFechar)
  useEffect(() => {
    onFecharRef.current = onFechar
    bloqueadoRef.current = bloquearFechar
  })

  useEffect(() => {
    if (!aberto) return
    const eu = Symbol('modal')
    pilhaModais.push(eu)
    const anterior = document.activeElement as HTMLElement | null
    const el = caixa.current
    document.documentElement.classList.add('is-locked')

    // Foco inicial: [data-autofocus] → primeiro campo → o próprio diálogo
    const raf = requestAnimationFrame(() => {
      if (!el) return
      const alvo =
        el.querySelector<HTMLElement>('[data-autofocus]') ??
        el.querySelector('.gst-modal__body')?.querySelector<HTMLElement>(FOCAVEIS) ??
        el
      alvo.focus({ preventScroll: true })
    })

    const onKey = (e: KeyboardEvent) => {
      if (pilhaModais[pilhaModais.length - 1] !== eu || !el) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (!bloqueadoRef.current) onFecharRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const itens = Array.from(el.querySelectorAll<HTMLElement>(FOCAVEIS)).filter(
        (n) => n.offsetParent !== null || n === document.activeElement,
      )
      if (!itens.length) {
        e.preventDefault()
        el.focus()
        return
      }
      const primeiro = itens[0]
      const ultimo = itens[itens.length - 1]
      const ativo = document.activeElement
      if (e.shiftKey && (ativo === primeiro || ativo === el || !el.contains(ativo))) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && (ativo === ultimo || !el.contains(ativo))) {
        e.preventDefault()
        primeiro.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)

    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKey, true)
      const i = pilhaModais.indexOf(eu)
      if (i >= 0) pilhaModais.splice(i, 1)
      if (!pilhaModais.length) document.documentElement.classList.remove('is-locked')
      // o elemento que abriu o modal pode ter sumido (ex.: item excluído): o foco volta ao conteúdo
      if (anterior && document.contains(anterior)) anterior.focus({ preventScroll: true })
      else document.getElementById('gst-main')?.focus({ preventScroll: true })
    }
  }, [aberto])

  if (!aberto) return null
  return createPortal(
    <div
      className="gst-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !bloquearFechar) onFechar()
      }}
    >
      <div
        ref={caixa}
        className={cx('gst-modal', `gst-modal--${tamanho}`)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        aria-describedby={descricao ? descId : undefined}
        tabIndex={-1}
      >
        <div className="gst-modal__head">
          <div>
            <h2 id={tituloId} className="gst-modal__title">
              {titulo}
            </h2>
            {descricao && (
              <p id={descId} className="gst-modal__desc">
                {descricao}
              </p>
            )}
          </div>
          <button
            type="button"
            className="gst-btn gst-btn--fantasma gst-btn--icone gst-btn--sm"
            onClick={onFechar}
            disabled={bloquearFechar}
            aria-label="Fechar"
          >
            <X size={16} aria-hidden />
          </button>
        </div>
        <div className="gst-modal__body">{children}</div>
        {rodape && <div className="gst-modal__foot">{rodape}</div>}
      </div>
    </div>,
    document.body,
  )
}

/** Diálogo de confirmação (ações destrutivas ou irreversíveis). */
export function ConfirmModal({
  aberto,
  titulo,
  mensagem,
  rotuloConfirmar = 'Confirmar',
  perigo,
  ocupado,
  onConfirmar,
  onFechar,
}: {
  aberto: boolean
  titulo: string
  mensagem: ReactNode
  rotuloConfirmar?: string
  perigo?: boolean
  ocupado?: boolean
  onConfirmar: () => void
  onFechar: () => void
}) {
  return (
    <Modal
      aberto={aberto}
      titulo={titulo}
      onFechar={onFechar}
      tamanho="sm"
      bloquearFechar={ocupado}
      rodape={
        <>
          <Botao variante="fantasma" onClick={onFechar} disabled={ocupado} data-autofocus>
            Cancelar
          </Botao>
          <Botao variante={perigo ? 'perigo' : 'primario'} onClick={onConfirmar} carregando={ocupado}>
            {rotuloConfirmar}
          </Botao>
        </>
      }
    >
      <div className="gst-confirm-text">{mensagem}</div>
    </Modal>
  )
}

/* ───────────── Campos de formulário ───────────── */

type ControleProps = {
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  'aria-required'?: boolean
}

interface CampoProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'children' | 'className'> {
  rotulo: ReactNode
  dica?: ReactNode
  erro?: string | null
  obrigatorio?: boolean
  className?: string
  /** Controle próprio (select, textarea…). Sem ele, renderiza um <input>. */
  children?: ReactElement<ControleProps>
}

/** Rótulo + controle + dica/erro, com os vínculos de acessibilidade. */
export function Campo({ rotulo, dica, erro, obrigatorio, className, children, id, ...input }: CampoProps) {
  const auto = useId()
  const campoId = id ?? (isValidElement(children) ? children.props.id : undefined) ?? auto
  const dicaId = `${campoId}-dica`
  const erroId = `${campoId}-erro`
  const descritores = [erro ? erroId : null, dica ? dicaId : null].filter(Boolean).join(' ') || undefined
  const vinculos: ControleProps = {
    id: campoId,
    'aria-describedby': descritores,
    'aria-invalid': erro ? true : undefined,
    'aria-required': obrigatorio || undefined,
  }
  return (
    <div className={cx('gst-field', erro && 'has-error', className)}>
      <label htmlFor={campoId} className="gst-label">
        {rotulo}
        {obrigatorio && (
          <span className="gst-req" aria-hidden>
            {' '}
            *
          </span>
        )}
      </label>
      {children ? cloneElement(children, vinculos) : <input className="gst-input" {...input} {...vinculos} />}
      {erro && (
        <span id={erroId} className="gst-field__error">
          {erro}
        </span>
      )}
      {dica && (
        <span id={dicaId} className="gst-field__hint">
          {dica}
        </span>
      )}
    </div>
  )
}

/** Interruptor liga/desliga (checkbox com role="switch"). */
export function Interruptor({
  rotulo,
  descricao,
  checked,
  onChange,
  disabled,
}: {
  rotulo: ReactNode
  descricao?: ReactNode
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <label className={cx('gst-switch', disabled && 'is-disabled')} htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="gst-switch__input"
        checked={checked}
        disabled={disabled}
        aria-describedby={descricao ? `${id}-d` : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="gst-switch__track" aria-hidden>
        <span className="gst-switch__thumb" />
      </span>
      <span className="gst-switch__text">
        <span className="gst-switch__label">{rotulo}</span>
        {descricao && (
          <span id={`${id}-d`} className="gst-switch__desc">
            {descricao}
          </span>
        )}
      </span>
    </label>
  )
}
