import { ArrowUpRight, LockKeyhole, Mail, MapPin, Phone } from 'lucide-react'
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

/** Atalhos para a gestão da loja (Área do Cliente — uso administrativo). */
const CLIENT_AREA_LINKS = [
  { label: 'Acessar sistema de gestão', to: '/gestao' },
  { label: 'Lançar venda', to: '/gestao/vendas/nova' },
  { label: 'Produtos e estoque', to: '/gestao/produtos' },
] as const

export default function Footer() {
  return (
    <footer className="ftr">
      <div className="ftr__statement" aria-hidden>
        <span>{SITE.slogan}</span>
      </div>

      <div className="container-wide ftr__grid">
        <div className="ftr__brand">
          <Logo variant="footer" />
          <p className="ftr__about">
            A ROSNER é streetwear premium com alma urbana: peças all black, correntes, óculos, relógios e
            perfumes árabes das marcas mais desejadas do mundo. Atitude, exclusividade e personalidade em
            cada detalhe.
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
              href="#whatsapp"
              className="ftr__social-link"
              aria-label="WhatsApp demonstrativo"
              onClick={(e) => e.preventDefault()}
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
              <Phone size={15} aria-hidden /> {SITE.social.whatsapp}
            </li>
            <li>
              <Mail size={15} aria-hidden /> contato@rosner.demo
            </li>
            <li>
              <MapPin size={15} aria-hidden /> Av. Exemplo, 000 — São Paulo/SP
            </li>
          </ul>
          <p className="ftr__hours">Seg a Sáb · 10h às 20h</p>
          <span className="ftr__demo-tag">Contato e endereço ilustrativos</span>
        </div>

        <nav className="ftr__col" aria-label="Área do Cliente">
          <h3 className="ftr__title">Área do Cliente</h3>
          <ul>
            {CLIENT_AREA_LINKS.map((item) => (
              <li key={item.to}>
                <Link to={item.to}>{item.label}</Link>
              </li>
            ))}
          </ul>
          <span className="ftr__admin-tag">
            <LockKeyhole size={11} aria-hidden /> Acesso administrativo
          </span>
        </nav>
      </div>

      <div className="container-wide ftr__bottom">
        <p className="ftr__copy">
          © {SITE.year} ROSNER Moda Masculina. Todos os direitos reservados. CNPJ 00.000.000/0001-00 (fictício).
        </p>
        <p className="ftr__notice">{SITE.demoNotice}</p>
      </div>
    </footer>
  )
}
