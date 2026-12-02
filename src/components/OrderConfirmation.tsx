import { motion } from 'framer-motion'
import { Copy, Info, MapPin, Package, Truck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useToast } from '@/context/ToastContext'
import type { Order } from '@/types'
import { formatBRL, formatDateTime } from '@/utils/format'
import Button from '@/components/ui/Button'
import { EASE_OUT } from '@/components/ui/Reveal'
import SmartImage from '@/components/ui/SmartImage'

export default function OrderConfirmation({ order }: { order: Order }) {
  const { show } = useToast()
  const firstName = order.customer.name.split(' ')[0]
  const c = order.customer
  const itemCount = order.lines.reduce((n, l) => n + l.quantity, 0)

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
          Pedido simulado com sucesso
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
          Seu pedido demonstrativo foi registrado. Esta é uma experiência de apresentação:{' '}
          <strong>nenhuma cobrança foi realizada e nenhum produto será enviado.</strong>
        </motion.p>
      </div>

      <motion.div
        className="confirm__order"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.95, duration: 0.8, ease: EASE_OUT }}
      >
        <div className="confirm__number">
          <span className="confirm__label">Número do pedido (fictício)</span>
          <div className="confirm__id">
            <strong>{order.id}</strong>
            <button type="button" onClick={copy} aria-label="Copiar número do pedido">
              <Copy size={16} aria-hidden />
            </button>
          </div>
          <span className="confirm__date">{formatDateTime(order.createdAt)}</span>
        </div>

        <ol className="timeline" aria-label="Acompanhamento ilustrativo">
          <li className="is-done">
            <span className="timeline__dot" />
            <b>Pedido recebido</b>
            <small>Agora</small>
          </li>
          <li>
            <span className="timeline__dot" />
            <b>Em separação</b>
            <small>Ilustrativo</small>
          </li>
          <li>
            <span className="timeline__dot" />
            <b>A caminho</b>
            <small>Ilustrativo</small>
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
            <div>
              <dt>Frete (demonstrativo)</dt>
              <dd>{order.shipping === 0 ? <span className="totals__free">Grátis</span> : formatBRL(order.shipping)}</dd>
            </div>
            <div className="totals__total">
              <dt>Total simulado</dt>
              <dd>{formatBRL(order.total)}</dd>
            </div>
          </dl>
        </motion.section>

        <motion.section
          className="confirm__card"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.2, duration: 0.8, ease: EASE_OUT }}
          aria-label="Dados da entrega"
        >
          <h2 className="confirm__card-title">
            <MapPin size={18} aria-hidden /> Entrega (simulada)
          </h2>
          <address className="confirm__address">
            <strong>{c.name}</strong>
            <span>
              {c.address}, {c.number}
              {c.complement ? ` — ${c.complement}` : ''}
            </span>
            <span>CEP {c.cep}</span>
            <span>{c.phone}</span>
            <span>{c.email}</span>
          </address>
          <p className="confirm__ship-note">
            <Truck size={16} aria-hidden /> Nenhuma remessa será gerada.
          </p>
        </motion.section>
      </div>

      <motion.div
        className="demo-banner demo-banner--lg"
        role="note"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.35, duration: 0.8, ease: EASE_OUT }}
      >
        <Info size={20} aria-hidden />
        <p>
          <strong>Isto é uma demonstração.</strong> Os dados informados ficaram apenas neste navegador, não
          foram enviados a nenhum servidor e não geraram cobrança, nota fiscal ou entrega.
        </p>
      </motion.div>

      <motion.div
        className="confirm__actions"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.5, duration: 0.8 }}
      >
        <Button to="/loja" variant="gold" size="lg" arrow>
          CONTINUAR EXPLORANDO
        </Button>
        <Button to="/" variant="outline" size="lg">
          VOLTAR AO INÍCIO
        </Button>
      </motion.div>
    </div>
  )
}
