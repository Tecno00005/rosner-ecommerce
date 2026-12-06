import { Heart } from 'lucide-react'
import { useMemo } from 'react'
import { useVersaoCatalogo } from '@/catalog/store'
import { useFavorites } from '@/context/FavoritesContext'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { getProductById } from '@/utils/products'
import ProductGrid from '@/components/ProductGrid'
import Button from '@/components/ui/Button'

export default function FavoritesPage() {
  useDocumentTitle('Favoritos')
  const { ids } = useFavorites()
  const versao = useVersaoCatalogo()
  const products = useMemo(() => {
    void versao // dados das peças acompanham o catálogo atual
    return ids.map(getProductById).filter((p): p is NonNullable<typeof p> => !!p)
  }, [ids, versao])

  return (
    <div className="page shop">
      <header className="shop__hero">
        <div className="container-wide">
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            Sua seleção pessoal
          </span>
          <h1 className="shop__title">Favoritos</h1>
          <p className="shop__lead">
            {products.length > 0
              ? `${products.length} ${products.length === 1 ? 'peça salva' : 'peças salvas'} neste navegador.`
              : 'Salve as peças que você mais desejou para comparar com calma.'}
          </p>
        </div>
      </header>

      <div className="container-wide favorites__body">
        <ProductGrid
          products={products}
          empty={
            <div className="empty-state empty-state--inline">
              <span className="empty-state__icon">
                <Heart size={34} strokeWidth={1.2} aria-hidden />
              </span>
              <h2 className="empty-state__title">Nenhum favorito ainda</h2>
              <p className="empty-state__text">
                Toque no coração de qualquer produto para guardá-lo aqui.
              </p>
              <Button to="/loja" variant="gold" size="lg" arrow>
                EXPLORAR COLEÇÃO
              </Button>
            </div>
          }
        />
      </div>
    </div>
  )
}
