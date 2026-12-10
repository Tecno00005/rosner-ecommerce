import { CreditCard, RefreshCw, ShieldCheck, Truck } from 'lucide-react'
import { SITE } from '@/config/site'
import { formatBRL } from '@/utils/format'
import Reveal from '@/components/ui/Reveal'

const ITEMS = [
  {
    icon: Truck,
    title: 'Frete grátis',
    text: `Em pedidos acima de ${formatBRL(SITE.freeShippingThreshold)}.`,
  },
  {
    icon: CreditCard,
    title: `Até ${SITE.maxInstallments}x sem juros`,
    text: 'Parcelamento nos principais cartões.',
  },
  {
    icon: RefreshCw,
    title: 'Troca em até 7 dias',
    text: 'Peça sem marcas de uso ou avarias.',
  },
  {
    icon: ShieldCheck,
    title: 'Compra segura',
    text: 'Pagamento combinado direto com a loja.',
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
