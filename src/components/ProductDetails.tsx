import { motion } from 'framer-motion'
import {
  Check,
  ChevronDown,
  Heart,
  Info,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
} from 'lucide-react'
import { useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SITE } from '@/config/site'
import { CATEGORY_MAP } from '@/data/categories'
import { useCartActions } from '@/context/CartContext'
import { useFavorites } from '@/context/FavoritesContext'
import { useFlyToCart } from '@/context/FlyToCartContext'
import type { Product } from '@/types'
import { cx, currentPrice, formatBRL, formatDate } from '@/utils/format'
import Button from '@/components/ui/Button'
import PriceTag from '@/components/ui/PriceTag'
import ProductBadges from '@/components/ui/ProductBadges'
import QuantityStepper from '@/components/ui/QuantityStepper'
import SmartImage from '@/components/ui/SmartImage'

function Stars({ value }: { value: number }) {
  return (
    <span className="stars" aria-label={`Nota ${value.toFixed(1)} de 5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          size={14}
          aria-hidden
          fill={i + 0.5 <= value ? 'currentColor' : 'none'}
          className={i + 0.5 <= value ? 'is-on' : ''}
        />
      ))}
    </span>
  )
}

export default function ProductDetails({ product }: { product: Product }) {
  const navigate = useNavigate()
  const { addItem } = useCartActions()
  const { flyToCart } = useFlyToCart()
  const { isFavorite, toggle } = useFavorites()

  const hasSizes = (product.sizes?.length ?? 0) > 0
  const [size, setSize] = useState<string | undefined>(
    product.sizes?.length === 1 ? product.sizes[0] : undefined,
  )
  const [color, setColor] = useState<string | undefined>(product.colors?.[0]?.name)
  const [qty, setQty] = useState(1)
  const [sizeError, setSizeError] = useState(false)
  const [active, setActive] = useState(0)
  const [zoom, setZoom] = useState(false)
  const mainRef = useRef<HTMLDivElement>(null)
  const sizesRef = useRef<HTMLDivElement>(null)

  const fav = isFavorite(product.id)
  const category = CATEGORY_MAP[product.category]
  const stockPct = Math.min(100, Math.round((product.stock / 40) * 100))
  const maxQty = Math.max(1, Math.min(product.stock, 10))
  const soldOut = product.stock <= 0
  // Produtos demonstrativos (rsn-*) têm estoque fictício; os cadastrados no CRM, estoque real.
  const stockNote = product.id.startsWith('rsn-') ? ' (estoque fictício)' : ''

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = mainRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--zx', `${((e.clientX - r.left) / r.width) * 100}%`)
    el.style.setProperty('--zy', `${((e.clientY - r.top) / r.height) * 100}%`)
  }

  const validate = (): boolean => {
    if (hasSizes && !size) {
      setSizeError(true)
      sizesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return false
    }
    return true
  }

  const add = () => {
    if (!validate()) return false
    const ok = addItem(product, { size, color, quantity: qty }).ok
    if (ok) flyToCart(product.gallery[active] ?? product.image, mainRef.current)
    return ok
  }

  const buyNow = () => {
    if (!validate()) return
    addItem(product, { size, color, quantity: qty })
    navigate('/checkout')
  }

  const sizeWord = product.sizeLabel ?? 'Tamanho'

  return (
    <div className="pdp">
      <nav className="crumbs" aria-label="Você está em">
        <Link to="/">Início</Link>
        <span aria-hidden>/</span>
        <Link to={`/loja?categoria=${product.category}`}>{category.name}</Link>
        <span aria-hidden>/</span>
        <span aria-current="page">{product.name}</span>
      </nav>

      <div className="pdp__grid">
        {/* Galeria */}
        <div className="pdp__gallery">
          {product.gallery.length > 1 && (
            <div className="pdp__thumbs" role="tablist" aria-label="Fotos do produto">
              {product.gallery.map((img, i) => (
                <button
                  key={img}
                  type="button"
                  role="tab"
                  aria-selected={i === active}
                  aria-label={`Foto ${i + 1}`}
                  className={cx('pdp__thumb', i === active && 'is-active')}
                  onClick={() => setActive(i)}
                >
                  <SmartImage src={img} alt="" maxWidth={240} sizes="84px" label={product.brand} />
                </button>
              ))}
            </div>
          )}

          <div
            ref={mainRef}
            className={cx('pdp__main', zoom && 'is-zoom')}
            onMouseEnter={() => setZoom(true)}
            onMouseLeave={() => setZoom(false)}
            onMouseMove={onMove}
            style={{ '--zx': '50%', '--zy': '50%' } as CSSProperties}
          >
            <motion.div
              key={product.gallery[active] ?? product.image}
              className="pdp__main-img"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.45 }}
            >
              <SmartImage
                src={product.gallery[active] ?? product.image}
                alt={`${product.name} — foto ${active + 1}`}
                maxWidth={1400}
                sizes="(max-width: 900px) 100vw, 50vw"
                priority
                position={product.focus}
                label={product.brand}
              />
            </motion.div>
            <ProductBadges product={product} showLow={false} />
          </div>
        </div>

        {/* Informações */}
        <div className="pdp__info">
          <Link to={`/loja?marca=${encodeURIComponent(product.brand)}`} className="pdp__brand">
            {product.brand}
          </Link>
          <h1 className="pdp__title">{product.name}</h1>

          {/* Produtos cadastrados no CRM não têm avaliações: nada de nota inventada */}
          {product.reviews > 0 && (
            <div className="pdp__rating">
              <Stars value={product.rating} />
              <span>
                {product.rating.toFixed(1)} · {product.reviews} avaliações{' '}
                <em>(demonstrativas)</em>
              </span>
            </div>
          )}

          <PriceTag product={product} size="lg" showInstallments className="pdp__price" />
          <p className="pdp__pix">
            {formatBRL(currentPrice(product) * 0.95)} <span>à vista no Pix · 5% off (demonstrativo)</span>
          </p>

          <p className="pdp__desc">{product.description}</p>

          {product.colors && product.colors.length > 0 && (
            <div className="pdp__opt">
              <div className="pdp__opt-head">
                <span>Cor</span>
                <strong>{color}</strong>
              </div>
              <div className="swatches" role="radiogroup" aria-label="Cor">
                {product.colors.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    role="radio"
                    aria-checked={color === c.name}
                    aria-label={c.name}
                    title={c.name}
                    className={cx('swatch', color === c.name && 'is-active')}
                    onClick={() => setColor(c.name)}
                  >
                    <span style={{ background: c.hex }} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {hasSizes && (
            <div className={cx('pdp__opt', sizeError && 'has-error')} ref={sizesRef}>
              <div className="pdp__opt-head">
                <span>{sizeWord}</span>
                {size ? <strong>{size}</strong> : sizeError ? <em>Selecione para continuar</em> : null}
              </div>
              <div className="sizes" role="radiogroup" aria-label={sizeWord}>
                {product.sizes?.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={size === s}
                    className={cx('size-chip', size === s && 'is-active')}
                    onClick={() => {
                      setSize(s)
                      setSizeError(false)
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pdp__buy">
            <QuantityStepper value={qty} max={maxQty} onChange={setQty} />
            <Button
              variant="gold"
              size="lg"
              className="pdp__add"
              icon={<ShoppingBag size={18} aria-hidden />}
              disabled={soldOut}
              onClick={() => {
                add()
              }}
            >
              {soldOut ? 'ESGOTADO' : 'ADICIONAR À SACOLA'}
            </Button>
            <button
              type="button"
              className={cx('pdp__fav', fav && 'is-on')}
              onClick={() => toggle(product)}
              aria-pressed={fav}
              aria-label={`Favoritar ${product.name}`}
            >
              <Heart size={20} aria-hidden fill={fav ? 'currentColor' : 'none'} />
            </button>
          </div>
          <Button variant="outline" size="lg" full onClick={buyNow} disabled={soldOut}>
            COMPRAR AGORA
          </Button>

          <div className="pdp__stock">
            <div className="pdp__stock-row">
              <span className={cx('pdp__stock-dot', product.stock <= 5 && 'is-low')} aria-hidden />
              {soldOut
                ? 'Esgotado no momento'
                : product.stock <= 5
                  ? `Últimas ${product.stock} unidades${stockNote}`
                  : `Disponível · ${product.stock} unidades${stockNote}`}
            </div>
            <div className="pdp__stock-bar" aria-hidden>
              <span style={{ width: `${Math.max(8, stockPct)}%` }} />
            </div>
          </div>

          <ul className="pdp__trust">
            <li>
              <Truck size={18} strokeWidth={1.5} aria-hidden />
              <span>
                Frete grátis acima de {formatBRL(SITE.freeShippingThreshold)}
                <small>regra demonstrativa</small>
              </span>
            </li>
            <li>
              <RefreshCw size={18} strokeWidth={1.5} aria-hidden />
              <span>
                Troca em até 30 dias<small>condição ilustrativa</small>
              </span>
            </li>
            <li>
              <ShieldCheck size={18} strokeWidth={1.5} aria-hidden />
              <span>
                Compra segura<small>nenhum dado é enviado</small>
              </span>
            </li>
          </ul>

          <div className="pdp__acc">
            <details open>
              <summary>
                Destaques do produto <ChevronDown size={16} aria-hidden />
              </summary>
              <ul className="pdp__list">
                {product.highlights.map((h) => (
                  <li key={h}>
                    <Check size={14} aria-hidden /> {h}
                  </li>
                ))}
              </ul>
            </details>
            <details>
              <summary>
                Informações <ChevronDown size={16} aria-hidden />
              </summary>
              <dl className="pdp__dl">
                <div>
                  <dt>Referência</dt>
                  <dd>{product.id.toUpperCase()}</dd>
                </div>
                <div>
                  <dt>Categoria</dt>
                  <dd>
                    {category.name} · {product.subcategory}
                  </dd>
                </div>
                <div>
                  <dt>Público</dt>
                  <dd style={{ textTransform: 'capitalize' }}>{product.gender}</dd>
                </div>
                <div>
                  <dt>Lançamento</dt>
                  <dd>{formatDate(product.releasedAt)}</dd>
                </div>
              </dl>
            </details>
            <details>
              <summary>
                Sobre esta demonstração <ChevronDown size={16} aria-hidden />
              </summary>
              <p className="pdp__demo">
                <Info size={15} aria-hidden /> {SITE.demoNotice}
              </p>
            </details>
          </div>
        </div>
      </div>
    </div>
  )
}
