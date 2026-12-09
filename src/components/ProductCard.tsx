import { AnimatePresence, motion } from 'framer-motion'
import { Check, Heart, ShoppingBag, X } from 'lucide-react'
import { memo, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CATEGORY_MAP } from '@/data/categories'
import { useCartActions } from '@/context/CartContext'
import { useFavorites } from '@/context/FavoritesContext'
import { useFlyToCart } from '@/context/FlyToCartContext'
import type { Product } from '@/types'
import { cx } from '@/utils/format'
import { sizeStockForColor } from '@/utils/products'
import PriceTag from '@/components/ui/PriceTag'
import ProductBadges from '@/components/ui/ProductBadges'
import SmartImage from '@/components/ui/SmartImage'

interface ProductCardProps {
  product: Product
  priority?: boolean
}

function ProductCard({ product, priority }: ProductCardProps) {
  const { addItem } = useCartActions()
  const { flyToCart } = useFlyToCart()
  const { isFavorite, toggle } = useFavorites()
  const [picking, setPicking] = useState(false)
  const [added, setAdded] = useState(false)
  const [hovered, setHovered] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const mediaRef = useRef<HTMLDivElement>(null)
  const buyRef = useRef<HTMLButtonElement>(null)
  const sizesRef = useRef<HTMLDivElement>(null)
  /** devolve o foco ao botão de compra quando o painel de tamanhos fecha */
  const restoreFocus = useRef(false)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  // Acessibilidade do seletor: ao abrir, foco no primeiro tamanho; ao fechar, volta ao botão.
  useEffect(() => {
    if (picking) {
      sizesRef.current?.querySelector<HTMLButtonElement>('.size-chip')?.focus()
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      buyRef.current?.focus()
    }
  }, [picking])

  const navigate = useNavigate()
  const fav = isFavorite(product.id)
  const needsSize = (product.sizes?.length ?? 0) > 1
  /** grade com mais de uma cor: a cor se escolhe na página do produto (cada uma tem suas fotos) */
  const needsColor = (product.variants?.length ?? 0) > 0 && (product.colors?.length ?? 0) > 1
  const onlyColor = product.variants?.length ? product.colors?.[0]?.name : undefined
  const sizeStock = product.variants?.length ? sizeStockForColor(product, onlyColor) : null
  const href = `/produto/${product.slug}`
  const sizeWord = product.sizeLabel === 'Volume' ? 'o volume' : 'o tamanho'

  const closePicker = () => {
    restoreFocus.current = true
    setPicking(false)
  }

  const quickAdd = (size?: string) => {
    const result = addItem(product, { size })
    if (picking) closePicker()
    if (result.ok) {
      flyToCart(product.image, mediaRef.current)
      setAdded(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setAdded(false), 1700)
    }
  }

  return (
    <article className="pcard" onMouseEnter={() => setHovered(true)} onFocus={() => setHovered(true)}>
      <div className="pcard__media" ref={mediaRef}>
        <Link to={href} className="pcard__link" aria-label={`Ver ${product.name}`} tabIndex={-1}>
          <SmartImage
            src={product.image}
            alt={product.name}
            className="pcard__img pcard__img--main"
            position={product.focus}
            maxWidth={800}
            priority={priority}
            label={product.brand}
          />
          {hovered && product.gallery[1] && (
            <SmartImage
              src={product.gallery[1]}
              alt=""
              className="pcard__img pcard__img--alt"
              maxWidth={800}
              label={product.brand}
            />
          )}
          <span className="pcard__veil" aria-hidden />
        </Link>

        <ProductBadges product={product} />

        <button
          type="button"
          className={cx('pcard__fav', fav && 'is-on')}
          onClick={() => toggle(product)}
          aria-pressed={fav}
          aria-label={`Favoritar ${product.name}`}
        >
          <motion.span
            key={String(fav)}
            initial={{ scale: fav ? 0.5 : 1 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 14 }}
            className="pcard__fav-icon"
          >
            <Heart size={16} strokeWidth={1.6} aria-hidden fill={fav ? 'currentColor' : 'none'} />
          </motion.span>
        </button>

        {/* Compra minimalista: botão quadrado que se expande; tamanhos abrem um painel.
            O botão continua montado (inerte e oculto) enquanto o painel está aberto,
            para o foco poder voltar a ele ao fechar. */}
        <button
          ref={buyRef}
          type="button"
          className={cx('pcard__buy', added && 'is-added', picking && 'is-hidden')}
          onClick={() => (needsColor ? navigate(href) : needsSize ? setPicking(true) : quickAdd())}
          aria-label={
            added ? 'Adicionado à sacola' : needsColor ? `Escolher cor e tamanho de ${product.name}` : `Adicionar ${product.name} à sacola`
          }
          inert={picking}
        >
          <span className="pcard__buy-icon">
            {added ? <Check size={16} strokeWidth={2} aria-hidden /> : <ShoppingBag size={16} strokeWidth={1.6} aria-hidden />}
          </span>
          <span className="pcard__buy-label">{added ? 'Adicionado' : needsColor ? 'Escolher' : 'Adicionar'}</span>
        </button>
        <AnimatePresence>
          {picking && (
            <motion.div
              key="sizes"
              ref={sizesRef}
              className="pcard__sizes"
              role="group"
              aria-label={`Escolha ${sizeWord} de ${product.name}`}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.22 }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  closePicker()
                }
              }}
            >
              <div className="pcard__sizes-head">
                <span className="pcard__sizes-title">Escolha {sizeWord}</span>
                <button type="button" onClick={closePicker} aria-label="Cancelar">
                  <X size={14} aria-hidden />
                </button>
              </div>
              <div className="pcard__sizes-list">
                {product.sizes?.map((s) => (
                  <button
                    type="button"
                    key={s}
                    className="size-chip"
                    disabled={!!sizeStock && !((sizeStock.get(s) ?? 0) > 0)}
                    onClick={() => quickAdd(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="pcard__info">
        <div className="pcard__meta">
          <span className="pcard__brand">{product.brand}</span>
          <span className="pcard__cat">{CATEGORY_MAP[product.category].name}</span>
        </div>
        {product.variants?.length && product.colors && product.colors.length > 1 ? (
          <ul className="pcard__dots" aria-label={`${product.colors.length} cores: ${product.colors.map((c) => c.name).join(', ')}`}>
            {product.colors.slice(0, 6).map((c) => (
              <li key={c.name} className="pcard__dot" style={{ background: c.hex }} title={c.name} />
            ))}
            {product.colors.length > 6 && <li className="pcard__dots-more">+{product.colors.length - 6}</li>}
          </ul>
        ) : null}
        <h3 className="pcard__name">
          <Link to={href}>{product.name}</Link>
        </h3>
        <PriceTag product={product} showInstallments />
      </div>
    </article>
  )
}

export default memo(ProductCard)
