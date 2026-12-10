import { PackageSearch } from 'lucide-react'
import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { SITE } from '@/config/site'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import type { Order } from '@/types'
import { readJSON } from '@/utils/storage'
import OrderConfirmation from '@/components/OrderConfirmation'
import Button from '@/components/ui/Button'

export default function OrderPage() {
  const { orderId = '' } = useParams()
  const order = useMemo(() => {
    const stored = readJSON<Order | null>(SITE.storage.lastOrder, null)
    return stored && stored.id === orderId ? stored : null
  }, [orderId])
  useDocumentTitle(order ? `Pedido ${order.id}` : 'Pedido não encontrado')

  return (
    <div className="page">
      <div className="container-wide">
        {order ? (
          <OrderConfirmation order={order} />
        ) : (
          <div className="empty-state">
            <span className="empty-state__icon">
              <PackageSearch size={36} strokeWidth={1.2} aria-hidden />
            </span>
            <h1 className="empty-state__title">Pedido não encontrado</h1>
            <p className="empty-state__text">
              A confirmação do pedido fica salva só no navegador em que ele foi feito. Se você já fez o
              pedido, fale com a loja pelo WhatsApp {SITE.social.whatsapp}.
            </p>
            <Button to="/loja" variant="gold" size="lg" arrow>
              EXPLORAR COLEÇÃO
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
