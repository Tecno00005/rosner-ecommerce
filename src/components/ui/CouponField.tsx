import { AnimatePresence, motion } from 'framer-motion'
import { Check, TicketPercent, X } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { normalizarCodigoCupom, useCoupon } from '@/context/CouponContext'
import { cx, formatBRL } from '@/utils/format'

/**
 * Campo "Cupom de desconto" da sacola e da finalização. Some quando o site não usa o banco na
 * nuvem (os cupons são validados lá).
 */
export default function CouponField({ className, startOpen = false }: { className?: string; startOpen?: boolean }) {
  const { disponivel, cupom, desconto, aviso, verificando, aplicar, remover } = useCoupon()
  const [aberto, setAberto] = useState(startOpen)
  const [codigo, setCodigo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const uid = useId()

  if (!disponivel) return null

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (verificando) return
    setErro(null)
    const r = await aplicar(codigo)
    if (r.ok) setCodigo('')
    else setErro(r.erro)
  }

  if (cupom) {
    return (
      <div className={cx('coupon', 'coupon--applied', className)}>
        <span className="coupon__icon" aria-hidden>
          <Check size={15} />
        </span>
        <span className="coupon__text">
          <span className="coupon__code">{cupom.codigo}</span>
          <span className="coupon__desc">
            {cupom.tipo === 'percentual'
              ? `${cupom.valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% de desconto`
              : `${formatBRL(cupom.valor)} de desconto`}
            {desconto > 0 && ` · − ${formatBRL(desconto)}`}
          </span>
          {aviso && <span className="coupon__warn">{aviso}</span>}
        </span>
        <button type="button" className="coupon__remove" onClick={remover} aria-label={`Remover o cupom ${cupom.codigo}`}>
          <X size={16} aria-hidden />
        </button>
      </div>
    )
  }

  return (
    <div className={cx('coupon', className)}>
      {!aberto ? (
        <button type="button" className="coupon__toggle" onClick={() => setAberto(true)} aria-expanded={false}>
          <TicketPercent size={16} aria-hidden /> Tem um cupom de desconto?
        </button>
      ) : (
        <form className="coupon__form" onSubmit={enviar} noValidate>
          <label htmlFor={`${uid}-cupom`} className="coupon__label">
            <TicketPercent size={15} aria-hidden /> Cupom de desconto
          </label>
          <div className="coupon__row">
            <input
              id={`${uid}-cupom`}
              className={cx('coupon__input', erro && 'has-error')}
              value={codigo}
              onChange={(e) => {
                setCodigo(normalizarCodigoCupom(e.target.value))
                if (erro) setErro(null)
              }}
              placeholder="DIGITE O CÓDIGO"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={20}
              aria-invalid={erro ? true : undefined}
              aria-describedby={erro ? `${uid}-erro` : undefined}
              autoFocus={!startOpen}
            />
            <button type="submit" className="coupon__apply" disabled={verificando || codigo.length < 3}>
              {verificando ? 'Verificando…' : 'Aplicar'}
            </button>
          </div>
          <AnimatePresence initial={false}>
            {erro && (
              <motion.span
                id={`${uid}-erro`}
                className="coupon__error"
                role="alert"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
              >
                {erro}
              </motion.span>
            )}
          </AnimatePresence>
        </form>
      )}
    </div>
  )
}
