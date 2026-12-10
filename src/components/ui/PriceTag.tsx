import { SITE } from '@/config/site'
import type { Product } from '@/types'
import { cx, currentPrice, formatBRL, installmentText, isOnSale } from '@/utils/format'

interface PriceTagProps {
  product: Pick<Product, 'price' | 'salePrice'>
  size?: 'sm' | 'md' | 'lg'
  /** Parcelamento abaixo do preço (padrão da loja: 3x sem juros no crédito, em todos os produtos) */
  showInstallments?: boolean
  className?: string
}

export default function PriceTag({ product, size = 'md', showInstallments = true, className }: PriceTagProps) {
  const sale = isOnSale(product)
  const price = currentPrice(product)
  return (
    <div className={cx('price', `price--${size}`, sale && 'price--sale', className)}>
      <div className="price__row">
        {sale && (
          <span className="price__old">
            <span className="sr-only">De </span>
            {formatBRL(product.price)}
          </span>
        )}
        <span className="price__now">
          {sale && <span className="sr-only">por </span>}
          {formatBRL(price)}
        </span>
      </div>
      {showInstallments && (
        <span className="price__installments">{installmentText(price, SITE.maxInstallments)}</span>
      )}
    </div>
  )
}
