import { getCatalogo } from '@/catalog/store'
import { CATEGORY_MAP } from '@/data/categories'
import type { Order, Product } from '@/types'
import { lerConexao } from './conexao'
import { hojeISO } from './format'
import { notificarAlteracao, obterFonte } from './index'
import { registrarPedidoSiteSupabase, type PedidoSiteSupabase } from './supabaseRest'
import { ErroGestao, type VendaInput } from './types'

const TIMEOUT_VENDA_SITE_MS = 6000
const TIMEOUT_PEDIDO_NUVEM_MS = 10000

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

/** Recebimento do pedido; pedidos sem a informação (versões antigas) contam como entrega. */
function recebimentoDoPedido(order: Order): 'retirada' | 'entrega' {
  return order.delivery === 'retirada' ? 'retirada' : 'entrega'
}

/** Mesma observação gravada pelo banco na nuvem (interno.registrar_venda, ramo da vitrine). */
function observacaoDoPedido(order: Order): string {
  const recebimento = recebimentoDoPedido(order) === 'retirada' ? 'Retirada na loja' : 'Entrega em Imbituva'
  return `Pedido ${order.id} feito na loja virtual. Recebimento: ${recebimento}.`
}

/** Nome de exibição da categoria do produto no catálogo atual ("Óculos"), ou ''. */
function categoriaDoProduto(catalogo: Map<string, Product>, productId: string): string {
  const produto = catalogo.get(productId)
  return produto ? (CATEGORY_MAP[produto.category]?.name ?? '') : ''
}

/**
 * Registra o pedido no banco na nuvem (RPC pública registrar_pedido_site), para qualquer visitante.
 * O banco recalcula preço, frete e data e baixa o estoque numa única transação.
 * LANÇA ErroGestao (mensagem pronta para o cliente, ex.: estoque insuficiente) — o checkout deve
 * aguardar e só concluir o pedido se der certo. Idempotente pelo número do pedido.
 *
 * `repetido: true` = o banco JÁ tinha um pedido com este número e NADA foi gravado agora. Só é
 * sucesso quando o número foi reaproveitado de uma tentativa anterior deste mesmo cliente; num
 * número recém-sorteado significa colisão com o pedido de outra pessoa (o checkout sorteia outro).
 */
export async function registrarPedidoNaNuvem(order: Order): Promise<{ repetido: boolean }> {
  const catalogo = new Map(getCatalogo().map((p) => [p.id, p]))
  // pagamento/entrega: campos novos (migração 20261210000000_pedido_whatsapp.sql). O banco valida
  // os dois e recalcula o frete (retirada = 0); um banco sem a migração simplesmente os ignora.
  const pedido: PedidoSiteSupabase & { pagamento: string; entrega: 'retirada' | 'entrega' } = {
    pedidoSite: order.id,
    pagamento: order.payment ?? 'outro',
    entrega: recebimentoDoPedido(order),
    ...(order.coupon && order.coupon.discount > 0 ? { cupom: order.coupon.code } : {}),
    cliente: {
      nome: String(order.customer.name ?? '').trim(),
      email: String(order.customer.email ?? '').trim(),
      telefone: String(order.customer.phone ?? '').trim(),
    },
    itens: order.lines.map((line) => ({
      produtoId: line.productId,
      quantidade: line.quantity,
      precoUnitario: line.unitPrice,
      produtoNome: line.name,
      categoria: categoriaDoProduto(catalogo, line.productId),
      tamanho: line.size ?? '',
      cor: line.color ?? '',
    })),
  }
  if (!pedido.itens.length) return { repetido: false }
  let repetido: boolean
  try {
    const resposta = await registrarPedidoSiteSupabase(pedido, { timeoutMs: TIMEOUT_PEDIDO_NUVEM_MS })
    repetido = resposta.repetido
  } catch (e) {
    if (e instanceof ErroGestao) throw e
    throw new ErroGestao('Não foi possível registrar o pedido.', 0)
  }
  notificarAlteracao()
  return { repetido }
}

/**
 * Registra o pedido da vitrine como venda (canal "site") na fonte ativa — CRM ou demonstração local.
 * NUNCA lança e não deve ser aguardado pelo fluxo do checkout: falhas viram só console.warn.
 * Idempotente: o mesmo `order.id` (pedidoSite) não gera venda duplicada.
 * No modo banco na nuvem delega a registrarPedidoNaNuvem (o checkout desse modo chama aquela
 * função diretamente, aguardando o resultado).
 */
export async function registrarVendaDoSite(order: Order): Promise<void> {
  if (lerConexao().modo === 'supabase') {
    try {
      const { repetido } = await registrarPedidoNaNuvem(order)
      if (repetido) {
        console.warn(`[ROSNER] O número ${order.id} já pertencia a outro pedido no banco na nuvem: nada foi gravado.`)
      }
    } catch (e) {
      console.warn('[ROSNER] Pedido do site não foi registrado no banco na nuvem:', e)
    }
    return
  }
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
      // forma escolhida no checkout (o pagamento em si é combinado pelo WhatsApp da loja)
      pagamento: order.payment ?? 'outro',
      desconto: 0,
      // retirada na loja não tem frete
      frete: recebimentoDoPedido(order) === 'retirada' ? 0 : order.shipping,
      observacao: observacaoDoPedido(order),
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
