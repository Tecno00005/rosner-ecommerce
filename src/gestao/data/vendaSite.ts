import { getCatalogo } from '@/catalog/store'
import { CATEGORY_MAP } from '@/data/categories'
import type { Order } from '@/types'
import { hojeISO } from './format'
import { notificarAlteracao, obterFonte } from './index'
import type { VendaInput } from './types'

const TIMEOUT_VENDA_SITE_MS = 6000

/** Data local (YYYY-MM-DD) do pedido; cai para hoje se `createdAt` for inválido. */
function dataDoPedido(createdAt: string): string {
  const d = new Date(createdAt)
  return Number.isNaN(d.getTime()) ? hojeISO() : hojeISO(d)
}

function comTimeout<T>(promessa: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((ok, falha) => {
    const timer = window.setTimeout(() => falha(new Error(`tempo esgotado (${ms / 1000} s)`)), ms)
    promessa.then(
      (v) => {
        window.clearTimeout(timer)
        ok(v)
      },
      (e: unknown) => {
        window.clearTimeout(timer)
        falha(e)
      },
    )
  })
}

/**
 * Registra o pedido da vitrine como venda (canal "site") na fonte ativa — CRM ou demonstração local.
 * NUNCA lança e não deve ser aguardado pelo fluxo do checkout: falhas viram só console.warn.
 * Idempotente: o mesmo `order.id` (pedidoSite) não gera venda duplicada.
 */
export async function registrarVendaDoSite(order: Order): Promise<void> {
  try {
    const catalogo = new Map(getCatalogo().map((p) => [p.id, p]))
    const input: VendaInput = {
      data: dataDoPedido(order.createdAt),
      clienteId: null,
      cliente: {
        nome: order.customer.name,
        email: order.customer.email,
        telefone: order.customer.phone,
        cidade: '',
        uf: '',
        observacao: '',
      },
      canal: 'site',
      // o checkout é demonstrativo e não coleta pagamento
      pagamento: 'outro',
      desconto: 0,
      frete: order.shipping,
      observacao: `Pedido ${order.id} feito na loja virtual.`,
      pedidoSite: order.id,
      itens: order.lines.map((line) => {
        const produto = catalogo.get(line.productId)
        return {
          produtoId: line.productId,
          quantidade: line.quantity,
          precoUnitario: line.unitPrice,
          produtoNome: line.name,
          categoria: produto ? (CATEGORY_MAP[produto.category]?.name ?? '') : '',
          tamanho: line.size ?? '',
          cor: line.color ?? '',
        }
      }),
    }
    if (!input.itens.length) return
    await comTimeout(obterFonte().registrarVenda(input), TIMEOUT_VENDA_SITE_MS)
    notificarAlteracao()
  } catch (e) {
    console.warn('[ROSNER] Pedido do site não foi registrado na gestão:', e)
  }
}
