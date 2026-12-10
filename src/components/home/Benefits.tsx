import { CreditCard, MessageCircle, RefreshCw, Truck } from 'lucide-react'
import Reveal from '@/components/ui/Reveal'
import { SITE } from '@/config/site'

const ITEMS = [
  {
    icon: Truck,
    title: 'Entrega em Imbituva',
    text: 'Sem custo, ou retire na loja.',
  },
  {
    icon: CreditCard,
    title: `${SITE.maxInstallments}x sem juros`,
    text: 'No cartão de crédito, em todos os produtos.',
  },
  {
    icon: MessageCircle,
    title: 'Pedido pelo WhatsApp',
    text: 'Você finaliza no site e a loja confirma com você.',
  },
  {
    icon: RefreshCw,
    title: `Troca em até ${SITE.exchangeDays} dias`,
    text: 'Peça sem marcas de uso ou avarias.',
  },
]

export default function Benefits() {
  return (
    <section className="benefits" aria-label="Vantagens da ROSNER">
      <div className="container-wide">
        <Reveal className="benefits__grid">
          {ITEMS.map(({ icon: Icon, title, text }) => (
            <div className="benefit" key={title}>
              <span className="benefit__icon">
                <Icon size={22} strokeWidth={1.4} aria-hidden />
              </span>
              <div>
                <h3 className="benefit__title">{title}</h3>
                <p className="benefit__text">{text}</p>
              </div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  )
}
