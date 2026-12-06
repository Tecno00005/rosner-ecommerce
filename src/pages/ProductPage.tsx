import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useCatalogoPronto, useVersaoCatalogo } from '@/catalog/store'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { getProductBySlug, getRelated } from '@/utils/products'
import ProductDetails from '@/components/ProductDetails'
import ProductGrid from '@/components/ProductGrid'
import SectionHeading from '@/components/ui/SectionHeading'
import NotFoundPage from './NotFoundPage'

export default function ProductPage() {
  const { slug = '' } = useParams()
  // re-renderiza quando o catálogo muda (produto cadastrado pode chegar depois do 1º render)
  const versao = useVersaoCatalogo()
  const pronto = useCatalogoPronto()
  const product = getProductBySlug(slug)
  const related = useMemo(() => {
    void versao
    return product ? getRelated(product, 4) : []
  }, [product, versao])
  useDocumentTitle(product?.name ?? (pronto ? 'Não encontrado' : undefined))

  if (!product) {
    // Catálogo final ainda carregando: o slug pode existir na fonte ativa — sem 404 precipitado.
    if (!pronto) {
      return (
        <div className="page-fallback" role="status" aria-label="Carregando">
          <span className="page-fallback__ring" aria-hidden />
        </div>
      )
    }
    return <NotFoundPage what="produto" />
  }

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
          <ProductGrid products={related} />
        </div>
      </section>
    </div>
  )
}
