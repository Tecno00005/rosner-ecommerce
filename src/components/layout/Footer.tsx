import { ArrowUpRight, Clock, FileText, Mail, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SITE } from '@/config/site'
import { CATEGORIES } from '@/data/categories'
import Logo from '@/components/ui/Logo'
import { InstagramIcon, WhatsAppIcon } from '@/components/ui/SocialIcons'

/** Atalhos de navegação que não repetem a coluna de categorias. */
const NAV_LINKS = [
  { label: 'Início', to: '/' },
  { label: 'Coleção', to: '/loja' },
  { label: 'Novidades', to: '/loja?novidades=1&ordem=newest' },
  { label: 'Favoritos', to: '/favoritos' },
  { label: 'Finalizar pedido', to: '/checkout' },
] as const

const INSTITUTIONAL_LINKS = [
  { label: 'Sobre a ROSNER', to: '/institucional#sobre' },
  { label: 'Trocas e devoluções', to: '/institucional#trocas' },
  { label: 'Política de privacidade', to: '/institucional#privacidade' },
  { label: 'Termos de uso', to: '/institucional#termos' },
] as const

const WHATSAPP_URL = `https://wa.me/${SITE.social.whatsappDigits}`

export default function Footer() {
  const year = new Date().getFullYear()

  return (
    <footer className="ftr">
      <div className="ftr__statement" aria-hidden>
        <span>{SITE.slogan}</span>
      </div>

      <div className="container-wide ftr__grid">
        <div className="ftr__brand">
          <Logo variant="footer" />
          <p className="ftr__about">
            A ROSNER é streetwear premium com essência urbana. Uma curadoria exclusiva de roupas de primeira
            linha, acessórios, correntes, óculos, relógios e perfumes árabes das marcas mais desejadas do
            mundo.
          </p>
          <p className="ftr__about">
            Mais do que estilo, acreditamos em atitude, autenticidade e personalidade. Cada detalhe representa
            uma forma de expressão para quem não segue tendências, mas constrói sua própria identidade.
          </p>
          <div className="ftr__social">
            <a
              href={SITE.social.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ftr__social-link ftr__social-link--ig"
              aria-label={`Instagram ${SITE.social.instagram} (abre em nova aba)`}
            >
              <InstagramIcon size={18} />
              <span>{SITE.social.instagram}</span>
              <ArrowUpRight size={14} aria-hidden />
            </a>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="ftr__social-link"
              aria-label={`WhatsApp ${SITE.social.whatsapp} (abre em nova aba)`}
            >
              <WhatsAppIcon size={18} />
              <span>{SITE.social.whatsapp}</span>
            </a>
          </div>
        </div>

        <nav className="ftr__col" aria-label="Categorias">
          <h3 className="ftr__title">Categorias</h3>
          <ul>
            {CATEGORIES.map((c) => (
              <li key={c.id}>
                <Link to={`/loja?categoria=${c.id}`}>{c.name}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav className="ftr__col" aria-label="Navegação do rodapé">
          <h3 className="ftr__title">Navegação</h3>
          <ul>
            {NAV_LINKS.map((item) => (
              <li key={item.to}>
                <Link to={item.to}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav className="ftr__col" aria-label="Institucional">
          <h3 className="ftr__title">Institucional</h3>
          <ul>
            {INSTITUTIONAL_LINKS.map((item) => (
              <li key={item.to}>
                <Link to={item.to}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ftr__col">
          <h3 className="ftr__title">Atendimento</h3>
          <ul className="ftr__contact">
            <li>
              <WhatsAppIcon size={15} />
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`WhatsApp ${SITE.social.whatsapp} (abre em nova aba)`}
              >
                {SITE.social.whatsapp}
              </a>
            </li>
            <li>
              <Mail size={15} aria-hidden />
              <a href={`mailto:${SITE.contact.email}`}>{SITE.contact.email}</a>
            </li>
            <li>
              <MapPin size={15} aria-hidden />
              <a
                href={SITE.contact.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${SITE.contact.address} (ver no mapa, abre em nova aba)`}
              >
                {SITE.contact.address}
              </a>
            </li>
            <li>
              <Clock size={15} aria-hidden />
              <span>
                {SITE.contact.hours.map((h) => (
                  <span key={h} className="ftr__line">
                    {h}
                  </span>
                ))}
              </span>
            </li>
            <li>
              <FileText size={15} aria-hidden />
              <span>CNPJ {SITE.contact.cnpj}</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="container-wide ftr__bottom">
        <p className="ftr__copy">
          © {year} {SITE.contact.legalName}. Todos os direitos reservados.
        </p>
        <Link to="/gestao" rel="nofollow" className="ftr__restricted">
          Acesso restrito
        </Link>
      </div>
    </footer>
  )
}
