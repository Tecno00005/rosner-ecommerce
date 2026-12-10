import { SITE } from '@/config/site'
import type { DeliveryMethod, Order, OrderLine, PaymentMethod } from '@/types'
import { formatBRL } from '@/utils/format'

/** Nomes das formas de pagamento, como aparecem para o cliente. */
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
}

/** Nomes das formas de recebimento, como aparecem para o cliente. */
export const DELIVERY_LABELS: Record<DeliveryMethod, string> = {
  retirada: 'Retirada na loja',
  entrega: 'Entrega em Imbituva',
}

/** Endereço da loja para retirada, sem CEP e país ("Rua dos Imigrantes, 1061, Imbituva - PR"). */
export const PICKUP_ADDRESS = SITE.contact.address.split(',').slice(0, 3).join(',').trim()

/** Valor em reais com espaço comum (o Intl usa espaço inseparável, que alguns teclados exibem estranho). */
const brl = (value: number): string => formatBRL(value).replace(/ /g, ' ')

const clean = (text: string | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim()

/** "Camiseta Zara, cor Preta, tamanho G, 1 un., R$ 89,90" (cor/tamanho omitidos quando o produto não tem). */
export function describeOrderLine(line: Pick<OrderLine, 'name' | 'color' | 'size' | 'quantity' | 'unitPrice'>): string {
  const parts = [clean(line.name)]
  const color = clean(line.color)
  const size = clean(line.size)
  if (color) parts.push(`cor ${color}`)
  if (size) parts.push(`tamanho ${size}`)
  const total = line.unitPrice * line.quantity
  parts.push(
    line.quantity === 1
      ? `1 un., ${brl(total)}`
      : `${line.quantity} un. x ${brl(line.unitPrice)} = ${brl(total)}`,
  )
  return parts.join(', ')
}

/** Endereço de entrega do cliente em uma linha ("Rua X, 123, Centro, apto 2"). */
export function deliveryAddress(customer: Order['customer']): string {
  return [customer.address, customer.number, customer.district, customer.complement]
    .map(clean)
    .filter(Boolean)
    .join(', ')
}

/**
 * Mensagem do pedido para o WhatsApp da loja, em texto simples. Função pura.
 *
 *   Olá! Acabei de realizar o pedido RSN-2026-000123.
 *
 *   1) Camiseta Zara, cor Preta, tamanho G, 1 un., R$ 89,90
 *
 *   Frete: Grátis | Valor total: R$ 89,90
 *   Forma de pagamento: Pix
 *   Recebimento: Retirada na loja
 *   Nome: Fulano de Tal
 */
export function buildOrderMessage(order: Order): string {
  const lines = order.lines.map((l, i) => `${i + 1}) ${describeOrderLine(l)}`)
  const frete = order.shipping > 0 ? brl(order.shipping) : order.delivery === 'retirada' ? 'Sem frete' : 'Grátis'

  let recebimento = order.delivery ? DELIVERY_LABELS[order.delivery] : ''
  if (order.delivery === 'entrega') {
    const endereco = deliveryAddress(order.customer)
    if (endereco) recebimento += `: ${endereco}`
  }

  const resumo = [`Frete: ${frete} | Valor total: ${brl(order.total)}`]
  if (order.payment) resumo.push(`Forma de pagamento: ${PAYMENT_LABELS[order.payment]}`)
  if (recebimento) resumo.push(`Recebimento: ${recebimento}`)
  const nome = clean(order.customer.name)
  if (nome) resumo.push(`Nome: ${nome}`)

  return [`Olá! Acabei de realizar o pedido ${order.id}.`, '', ...lines, '', ...resumo].join('\n')
}

/** Link wa.me para o WhatsApp da loja com o texto do pedido já preenchido. */
export function whatsappOrderUrl(order: Order, phoneDigits: string = SITE.social.whatsappDigits): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(buildOrderMessage(order))}`
}
