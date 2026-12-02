import { useParams } from 'react-router-dom'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { getProductBySlug, getRelated } from '@/utils/products'
import ProductDetails from '@/components/ProductDetails'
import ProductGrid from '@/components/ProductGrid'
import SectionHeading from '@/components/ui/SectionHeading'
import NotFoundPage from './NotFoundPage'

export default function ProductPage() {
  const { slug = '' } = useParams()
  const product = getProductBySlug(slug)
  useDocumentTitle(product?.name ?? 'Não encontrado')

  if (!product) return <NotFoundPage what="produto" />

  return (
    <div className="page">
      <div className="container-wide">
        {/* key reinicia seleção de tamanho/cor ao navegar entre produtos */}
        <ProductDetails key={product.id} product={product} />
      </div>

      <section className="section related" aria-labelledby="related-title">
        <div className="container-wide">
          <SectionHeading
            eyebrow="Complete o look"
            title={
              <span id="related-title">
                Você também pode <em>gostar</em>
              </span>
            }
            action={{ label: 'Ver coleção', to: `/loja?categoria=${product.category}` }}
          />
          <ProductGrid products={getRelated(product, 4)} />
        </div>
      </section>
    </div>
  )
}
