import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import Button from '@/components/ui/Button'

interface NotFoundPageProps {
  /** "página" (padrão) ou "produto" — ajusta a concordância do título. */
  what?: 'página' | 'produto'
}

export default function NotFoundPage({ what = 'página' }: NotFoundPageProps) {
  useDocumentTitle('Não encontrado')
  const demonstrative = what === 'produto' ? 'Este' : 'Esta'
  return (
    <div className="page">
      <div className="container-wide">
        <div className="notfound">
          <span className="notfound__code" aria-hidden>
            404
          </span>
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            Fora do catálogo
          </span>
          <h1 className="notfound__title">
            {demonstrative} {what} saiu da <em>vitrine</em>.
          </h1>
          <p className="notfound__text">
            O endereço que você procura não existe ou foi movido. Que tal explorar a coleção?
          </p>
          <div className="notfound__cta">
            <Button to="/loja" variant="gold" size="lg" arrow>
              EXPLORAR COLEÇÃO
            </Button>
            <Button to="/" variant="outline" size="lg">
              VOLTAR AO INÍCIO
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
