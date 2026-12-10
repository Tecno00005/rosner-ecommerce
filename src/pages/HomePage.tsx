import { useMemo } from 'react'
import { useVersaoCatalogo } from '@/catalog/store'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { getMostWanted } from '@/utils/products'
import FeaturedProducts from '@/components/FeaturedProducts'
import ProductGrid from '@/components/ProductGrid'
import Benefits from '@/components/home/Benefits'
import CampaignPoster from '@/components/home/CampaignPoster'
import Categories from '@/components/home/Categories'
import Hero from '@/components/home/Hero'
import InstagramSection from '@/components/home/InstagramSection'
import JustDropped from '@/components/home/JustDropped'
import Manifesto from '@/components/home/Manifesto'
import NewsTicker from '@/components/home/NewsTicker'
import Button from '@/components/ui/Button'
import Reveal from '@/components/ui/Reveal'
import SectionHeading from '@/components/ui/SectionHeading'

export default function HomePage() {
  useDocumentTitle()
  const versao = useVersaoCatalogo()
  const MOST_WANTED = useMemo(() => {
    void versao // re-deriva quando o catálogo muda
    return getMostWanted(8)
  }, [versao])
  return (
    <div className="page page--home">
      <Hero />
      <NewsTicker />
      <Categories />
      <FeaturedProducts />
      <JustDropped />
      <Manifesto />

      <section className="section wanted" aria-labelledby="wanted-title">
        <div className="container-wide">
          <SectionHeading
            eyebrow="Favoritos da casa"
            title={
              <span id="wanted-title">
                Os mais <em>desejados</em>
              </span>
            }
            subtitle="As peças mais procuradas na loja."
            action={{ label: 'Ver toda a coleção', to: '/loja' }}
          />
          <ProductGrid products={MOST_WANTED} />
          <Reveal className="wanted__cta">
            <Button to="/loja" variant="outline" size="lg" arrow>
              VER TODA A COLEÇÃO
            </Button>
          </Reveal>
        </div>
      </section>

      <Benefits />
      <CampaignPoster />
      <InstagramSection />
    </div>
  )
}
