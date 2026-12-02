import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import Checkout from '@/components/Checkout'

export default function CheckoutPage() {
  useDocumentTitle('Finalizar pedido')
  return (
    <div className="page">
      <div className="container-wide">
        <Checkout />
      </div>
    </div>
  )
}
