import { motion } from 'framer-motion'
import { Copy, CreditCard, MapPin, MessageCircle, Package, Store, Truck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SITE } from '@/config/site'
import { useToast } from '@/context/ToastContext'
import type { Order } from '@/types'
import { formatBRL, formatDateTime } from '@/utils/format'
import { DELIVERY_LABELS, PAYMENT_LABELS, PICKUP_ADDRESS, whatsappOrderUrl } from '@/utils/whatsapp'
import Button from '@/components/ui/Button'
import { EASE_OUT } from '@/components/ui/Reveal'
import SmartImage from '@/components/ui/SmartImage'

export default function OrderConfirmation({ order }: { order: Order }) {
  const { show } = useToast()
  const firstName = order.customer.name.split(' ')[0]
  const c = order.customer
  const itemCount = order.lines.reduce((n, l) => n + l.quantity, 0)
  const pickup = order.delivery === 'retirada'
  const whatsappUrl = whatsappOrderUrl(order)
  const district = c.district?.trim()
  const street = [c.address, c.number].map((t) => (t ?? '').trim()).filter(Boolean).join(', ')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(order.id)
      show({ title: 'Número copiado', message: order.id, tone: 'success', duration: 2400 })
    } catch {
      show({ title: 'Não foi possível copiar', message: 'Selecione e copie manualmente.', tone: 'info' })
    }
  }

  return (
    <div className="confirm">
      <div className="confirm__hero">
        <motion.svg
          className="confirm__check"
          viewBox="0 0 120 120"
          aria-hidden
          initial="hidden"
          animate="show"
        >
          <motion.circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            strokeWidth="1.5"
            variants={{ hidden: { pathLength: 0 }, show: { pathLength: 1 } }}
            transition={{ duration: 1.1, ease: EASE_OUT }}
          />
          <motion.circle
            cx="60"
            cy="60"
            r="44"
            className="confirm__check-fill"
            variants={{ hidden: { scale: 0.6, opacity: 0 }, show: { scale: 1, opacity: 1 } }}
            transition={{ duration: 0.7, delay: 0.5, ease: EASE_OUT }}
            style={{ transformOrigin: '60px 60px' }}
          />
          <motion.path
            d="M40 62l14 14 28-32"
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            variants={{ hidden: { pathLength: 0 }, show: { pathLength: 1 } }}
            transition={{ duration: 0.6, delay: 0.85, ease: EASE_OUT }}
          />
        </motion.svg>

        <motion.span
          className="eyebrow"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.7 }}
        >
          <span className="eyebrow__line" aria-hidden />
          Pedido registrado
        </motion.span>
        <motion.h1
          className="confirm__title"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.65, duration: 0.8, ease: EASE_OUT }}
        >
          Obrigado, <em>{firstName}</em>.
        </motion.h1>
        <motion.p
          className="confirm__lead"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8, duration: 0.8, ease: EASE_OUT }}
        >
          Envie o pedido pelo WhatsApp da loja para concluir. Por lá combinamos o pagamento e{' '}
          {pickup ? 'a retirada' : 'a entrega'}.
        </motion.p>
        <motion.div
          className="confirm__whatsapp"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.9, duration: 0.8, ease: EASE_OUT }}
        >
          <a href={whatsappUrl} className="btn btn--gold btn--lg confirm__wa-btn"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="btn__icon">
              <MessageCircle size={20} aria-hidden />
            </span>
            <span className="btn__label">Enviar pedido pelo WhatsApp</span>
          </a>
          <small>
            Se o WhatsApp não abriu sozinho, toque no botão. Número da loja:{' '}
            <span className="confirm__wa-num">{SITE.social.whatsapp}</span>
          </small>
        </motion.div>
      </div>

      <motion.div
        className="confirm__order"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.95, duration: 0.8, ease: EASE_OUT }}
      >
        <div className="confirm__number">
          <span className="confirm__label">Número do pedido</span>
          <div className="confirm__id">
            <strong>{order.id}</strong>
            <button type="button" onClick={copy} aria-label="Copiar número do pedido">
              <Copy size={16} aria-hidden />
            </button>
          </div>
          <span className="confirm__date">{formatDateTime(order.createdAt)}</span>
        </div>

        <ol className="timeline" aria-label="Próximos passos">
          <li className="is-done">
            <span className="timeline__dot" />
            <b>Pedido registrado</b>
            <small>Agora</small>
          </li>
          <li>
            <span className="timeline__dot" />
            <b>Pagamento</b>
            <small>Pelo WhatsApp</small>
          </li>
          <li>
            <span className="timeline__dot" />
            <b>{pickup ? 'Retirada' : 'Entrega'}</b>
            <small>{pickup ? 'Na loja' : 'Em Imbituva'}</small>
          </li>
        </ol>
      </motion.div>

      <div className="confirm__grid">
        <motion.section
          className="confirm__card"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.1, duration: 0.8, ease: EASE_OUT }}
          aria-label="Produtos do pedido"
        >
          <h2 className="confirm__card-title">
            <Package size={18} aria-hidden /> Produtos <span>({itemCount})</span>
          </h2>
          <ul className="summary__lines">
            {order.lines.map((l) => (
              <li key={`${l.productId}-${l.size}-${l.color}`} className="sline">
                <span className="sline__thumb">
                  <SmartImage src={l.image} alt="" maxWidth={200} sizes="64px" label={l.brand} />
                  <b>{l.quantity}</b>
                </span>
                <span className="sline__text">
                  <Link to={`/produto/${l.slug}`} className="sline__name">
                    {l.name}
                  </Link>
                  <span className="sline__var">{[l.size, l.color].filter(Boolean).join(' · ') || l.brand}</span>
                </span>
                <span className="sline__price">{formatBRL(l.unitPrice * l.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatBRL(order.subtotal + order.savings)}</dd>
            </div>
            {order.savings > 0 && (
              <div className="totals__save">
                <dt>Promoções</dt>
                <dd>− {formatBRL(order.savings)}</dd>
              </div>
            )}
            {order.coupon && order.coupon.discount > 0 && (
              <div className="totals__save">
                <dt>Cupom {order.coupon.code}</dt>
                <dd>− {formatBRL(order.coupon.discount)}</dd>
              </div>
            )}
            {order.payment === 'credito' && (
              <div>
                <dt>Parcelamento</dt>
                <dd>3x de {formatBRL(Math.floor((order.total / 3) * 100) / 100)} sem juros</dd>
              </div>
            )}
            <div className="totals__total">
              <dt>Total</dt>
              <dd>{formatBRL(order.total)}</dd>
            </div>
          </dl>
        </motion.section>

        <motion.section
          className="confirm__card"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.2, duration: 0.8, ease: EASE_OUT }}
          aria-label="Recebimento e pagamento"
        >
          <h2 className="confirm__card-title">
            {pickup ? <Store size={18} aria-hidden /> : <MapPin size={18} aria-hidden />}{' '}
            {order.delivery ? DELIVERY_LABELS[order.delivery] : 'Recebimento'}
          </h2>
          <address className="confirm__address">
            <strong>{c.name}</strong>
            {pickup ? (
              <>
                <span>{PICKUP_ADDRESS}</span>
                {SITE.contact.hours.map((h) => (
                  <span key={h}>{h}</span>
                ))}
              </>
            ) : (
              <>
                {street && <span>{street}</span>}
                {(district || c.complement) && <span>{[district, c.complement].filter(Boolean).join(', ')}</span>}
                {c.cep && <span>CEP {c.cep}</span>}
              </>
            )}
            <span>{c.phone}</span>
            <span>{c.email}</span>
          </address>
          {order.payment && (
            <p className="confirm__ship-note">
              <CreditCard size={16} aria-hidden /> Forma de pagamento: {PAYMENT_LABELS[order.payment]}
            </p>
          )}
          {!pickup && order.delivery && (
            <p className="confirm__ship-note confirm__ship-note--tight">
              <Truck size={16} aria-hidden /> Prazo e horário da entrega combinados pelo WhatsApp.
            </p>
          )}
        </motion.section>
      </div>

      <motion.div
        className="confirm__actions"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.5, duration: 0.8 }}
      >
        <Button to="/loja" variant="gold" size="lg" arrow>
          CONTINUAR COMPRANDO
        </Button>
        <Button to="/" variant="outline" size="lg">
          VOLTAR AO INÍCIO
        </Button>
      </motion.div>
    </div>
  )
}
