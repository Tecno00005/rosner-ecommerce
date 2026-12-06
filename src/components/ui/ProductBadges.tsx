import type { Product } from '@/types'
import { discountPercent, isOnSale } from '@/utils/format'

/** Selos editoriais: NEW DROP (lançamento), EXCLUSIVE (curadoria), desconto e últimas unidades. */
export default function ProductBadges({ product, showLow = true }: { product: Product; showLow?: boolean }) {
  const sale = isOnSale(product)
  return (
    <div className="pcard__badges">
      {product.isNew && <span className="badge badge--new">New drop</span>}
      {product.selection && <span className="badge badge--exclusive">Exclusive</span>}
      {sale && <span className="badge badge--sale">−{discountPercent(product)}%</span>}
      {showLow && product.stock <= 0 && <span className="badge badge--low">Esgotado</span>}
      {showLow && product.stock > 0 && product.stock <= 5 && <span className="badge badge--low">Últimas</span>}
    </div>
  )
}
