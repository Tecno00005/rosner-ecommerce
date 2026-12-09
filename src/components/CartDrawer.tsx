import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, ShoppingBag, Trash2, Truck, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SITE } from '@/config/site'
import { useCartActions, useCartState } from '@/context/CartContext'
import { useUI } from '@/context/UIContext'
import { useEscape } from '@/hooks/useEscape'
import type { CartLine } from '@/types'
import { formatBRL } from '@/utils/format'
import { imageForColor, variantStock } from '@/utils/products'
import Button from '@/components/ui/Button'
import QuantityStepper from '@/components/ui/QuantityStepper'
import { EASE_OUT } from '@/components/ui/Reveal'
import SmartImage from '@/components/ui/SmartImage'

function variationText(line: CartLine): string {
  const label = line.product.sizeLabel === 'Volume' ? 'Vol.' : line.product.sizeLabel === 'Comprimento' ? 'Comp.' : 'Tam.'
  return [line.size ? `${label} ${line.size}` : null, line.color].filter(Boolean).join(' · ')
}

function CartLineItem({ line }: { line: CartLine }) {
  const { removeItem, setQuantity } = useCartActions()
  const { closeCart } = useUI()
  const variation = variationText(line)
  return (
    <motion.li
      layout
      className="cline"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40, height: 0, marginBottom: 0, transition: { duration: 0.28 } }}
      transition={{ duration: 0.35, ease: EASE_OUT }}
    >
      <Link to={`/produto/${line.product.slug}`} className="cline__thumb" onClick={closeCart} tabIndex={-1}>
        <SmartImage src={imageForColor(line.product, line.color)} alt="" maxWidth={240} sizes="88px" label={line.product.brand} />
      </Link>
      <div className="cline__body">
        <span className="cline__brand">{line.product.brand}</span>
        <Link to={`/produto/${line.product.slug}`} className="cline__name" onClick={closeCart}>
          {line.product.name}
        </Link>
        {variation && <span className="cline__var">{variation}</span>}
        <div className="cline__foot">
          <QuantityStepper
            size="sm"
            value={line.quantity}
            max={variantStock(line.product, line.size, line.color)}
            onChange={(n) => setQuantity(line.key, n)}
            label={`Quantidade de ${line.product.name}`}
          />
          <div className="cline__price">
            {line.lineSavings > 0 && (
              <span className="cline__old">{formatBRL(line.product.price * line.quantity)}</span>
            )}
            <span>{formatBRL(line.lineTotal)}</span>
          </div>
        </div>
      </div>
      <button
        type="button"
        className="cline__remove"
        onClick={() => removeItem(line.key)}
        aria-label={`Remover ${line.product.name} da sacola`}
      >
        <Trash2 size={16} aria-hidden />
      </button>
    </motion.li>
  )
}

export default function CartDrawer() {
  const { cartOpen, closeCart } = useUI()
  const { lines, count, subtotal, savings, total } = useCartState()
  const navigate = useNavigate()
  const closeRef = useRef<HTMLButtonElement>(null)
  useEscape(cartOpen, closeCart)

  useEffect(() => {
    if (cartOpen) {
      const t = window.setTimeout(() => closeRef.current?.focus(), 350)
      return () => window.clearTimeout(t)
    }
  }, [cartOpen])

  const missing = Math.max(0, SITE.freeShippingThreshold - subtotal)
  const progress = Math.min(100, (subtotal / SITE.freeShippingThreshold) * 100)

  return (
    <AnimatePresence>
      {cartOpen && (
        <>
          <motion.div
            key="backdrop"
            className="backdrop"
            onClick={closeCart}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          />
          <motion.aside
            key="drawer"
            className="cart"
            role="dialog"
            aria-modal="true"
            aria-label="Sacola de compras"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
          >
            <header className="cart__head">
              <div>
                <span className="eyebrow">
                  <span className="eyebrow__line" aria-hidden />
                  Sua sacola
                </span>
                <h2 className="cart__title">
                  {count} {count === 1 ? 'item' : 'itens'}
                </h2>
              </div>
              <button ref={closeRef} type="button" className="hdr__icon" onClick={closeCart} aria-label="Fechar sacola">
                <X size={22} aria-hidden />
              </button>
            </header>

            {lines.length === 0 ? (
              <div className="cart__empty">
                <span className="cart__empty-icon">
                  <ShoppingBag size={34} strokeWidth={1.2} aria-hidden />
                </span>
                <h3>Sua sacola está vazia</h3>
                <p>Explore a coleção e adicione peças que combinam com a sua identidade.</p>
                <Button to="/loja" variant="gold" size="md" arrow onClick={closeCart}>
                  EXPLORAR COLEÇÃO
                </Button>
              </div>
            ) : (
              <>
                <div className="cart__ship">
                  <div className="cart__ship-text">
                    <Truck size={16} aria-hidden />
                    {missing > 0 ? (
                      <span>
                        Faltam <strong>{formatBRL(missing)}</strong> para o frete grátis
                      </span>
                    ) : (
                      <span>
                        <strong>Frete grátis</strong> liberado no seu pedido
                      </span>
                    )}
                  </div>
                  <div className="cart__ship-bar" aria-hidden>
                    <motion.span
                      initial={false}
                      animate={{ width: `${progress}%` }}
                      transition={{ duration: 0.6, ease: EASE_OUT }}
                    />
                  </div>
                </div>

                <div className="cart__scroll">
                  <ul className="cart__lines">
                    <AnimatePresence initial={false}>
                      {lines.map((line) => (
                        <CartLineItem key={line.key} line={line} />
                      ))}
                    </AnimatePresence>
                  </ul>
                </div>

                <footer className="cart__foot">
                  <dl className="totals">
                    <div>
                      <dt>Subtotal</dt>
                      <dd>{formatBRL(subtotal + savings)}</dd>
                    </div>
                    {savings > 0 && (
                      <div className="totals__save">
                        <dt>Promoções</dt>
                        <dd>− {formatBRL(savings)}</dd>
                      </div>
                    )}
                    <div className="totals__total">
                      <dt>Total</dt>
                      <dd>{formatBRL(total)}</dd>
                    </div>
                  </dl>
                  <p className="cart__note">Frete calculado na finalização. Pedido demonstrativo, sem cobrança.</p>
                  <Button
                    variant="gold"
                    size="lg"
                    full
                    arrow
                    onClick={() => {
                      closeCart()
                      navigate('/checkout')
                    }}
                  >
                    FINALIZAR PEDIDO
                  </Button>
                  <button type="button" className="cart__continue" onClick={closeCart}>
                    Continuar comprando <ArrowRight size={15} aria-hidden />
                  </button>
                </footer>
              </>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
