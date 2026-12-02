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
  useDocumentTitle('Pedido simulado')

  const order = useMemo(() => {
    const stored = readJSON<Order | null>(SITE.storage.lastOrder, null)
    return stored && stored.id === orderId ? stored : null
  }, [orderId])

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
              Os pedidos demonstrativos ficam salvos apenas neste navegador. Simule um novo pedido para
              ver a confirmação.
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
