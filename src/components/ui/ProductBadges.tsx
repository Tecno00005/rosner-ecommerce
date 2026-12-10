import type { Product } from '@/types'
import { discountPercent, isOnSale } from '@/utils/format'

/**
 * Selos editoriais: NEW DROP (lançamento), EXCLUSIVE (curadoria), desconto, esgotado e
 * "Últimas unidades" — este último só quando marcado MANUALMENTE no cadastro (não depende da quantidade).
 */
export default function ProductBadges({ product, showLow = true }: { product: Product; showLow?: boolean }) {
  const sale = isOnSale(product)
  return (
    <div className="pcard__badges">
      {product.isNew && <span className="badge badge--new">Novidade</span>}
      {product.selection && <span className="badge badge--exclusive">Seleção</span>}
      {sale && <span className="badge badge--sale">−{discountPercent(product)}%</span>}
      {showLow && product.stock <= 0 && <span className="badge badge--low">Esgotado</span>}
      {product.lastUnits && product.stock > 0 && <span className="badge badge--low">Últimas unidades</span>}
    </div>
  )
}
