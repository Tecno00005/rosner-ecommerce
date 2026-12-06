import { PRODUCTS } from '@/data/products'
import { CHAVE_CONEXAO, EVENTO_CONEXAO, lerConexao } from '@/gestao/data/conexao'
import { requisitarCrm } from '@/gestao/data/crmSource'
import {
  buscarCatalogoPublicado,
  CHAVE_LOCAL,
  lerEstadoLocal,
  produtosEfetivosLocais,
} from '@/gestao/data/localSource'
import type { CatalogoPublico, ProdutoGestao } from '@/gestao/data/types'
import type { Product } from '@/types'
import { gestaoParaLoja, normalizarCatalogoPublico, produtoCrmParaGestao } from './mapper'
import {
  definirCatalogo,
  getFonteCatalogo,
  marcarCatalogoPronto,
  salvarCacheCatalogo,
  type FonteCatalogo,
} from './store'

/**
 * Carrega o catálogo da vitrine a partir da fonte ativa:
 * - crm:   GET {url}/api/catalogo (público, sem token) + demonstrativos (se a configuração permitir);
 * - local: catalogo.json publicado + demonstrativos + edições feitas neste navegador.
 * A vitrine nunca fica vazia (cai nos demonstrativos) e nunca bloqueia o primeiro render.
 */

export const EVENTO_GESTAO_ALTERADA = 'rosner:gestao-alterada'

const DEMOS_POR_ID = new Map(PRODUCTS.map((p) => [p.id, p]))

/** Lista final: sem ids nem slugs repetidos; vazia → demonstrativos. */
function finalizar(lista: Product[]): Product[] {
  const ids = new Set<string>()
  const slugs = new Set<string>()
  const final: Product[] = []
  for (const p of lista) {
    if (ids.has(p.id)) continue
    ids.add(p.id)
    const slug = slugs.has(p.slug) ? `${p.slug}-${p.id}` : p.slug
    slugs.add(slug)
    final.push(slug === p.slug ? p : { ...p, slug })
  }
  return final.length ? final : PRODUCTS
}

/** Produtos efetivos (Gestão) → vitrine: só ativos, demonstrativos preservam o original como base. */
const paraVitrine = (produtos: ProdutoGestao[]): Product[] =>
  produtos.filter((g) => g.ativo).map((g) => gestaoParaLoja(g, DEMOS_POR_ID.get(g.id)))

function montarCatalogoCrm(url: string, catalogo: CatalogoPublico): Product[] {
  const urlImagem = (arq: string) => `${url}/img/${encodeURIComponent(arq)}`
  const cadastrados = catalogo.produtos.map((p) => produtoCrmParaGestao(p, urlImagem, 'crm'))
  const lista = paraVitrine(cadastrados)
  if (catalogo.configuracoes.mostrarDemonstrativos) {
    const ids = new Set(lista.map((p) => p.id))
    for (const p of PRODUCTS) if (!ids.has(p.id)) lista.push(p)
  }
  return lista
}

async function carregar(): Promise<void> {
  const conexao = lerConexao()

  if (conexao.modo === 'crm') {
    try {
      const bruto = await requisitarCrm<unknown>(conexao.url, '/api/catalogo')
      const catalogo = normalizarCatalogoPublico(bruto)
      aplicar(montarCatalogoCrm(conexao.url, catalogo), 'crm')
    } catch (e) {
      // falha de rede: mantém o último catálogo (cache) em vez de esvaziar a vitrine
      console.warn('[ROSNER] Catálogo do CRM indisponível; mantendo o último catálogo carregado.', e)
    }
    return
  }

  let publicado: CatalogoPublico | null = null
  try {
    publicado = await buscarCatalogoPublicado(true)
  } catch (e) {
    console.warn('[ROSNER] catalogo.json indisponível.', e)
    // sem rede: se já havia um catálogo publicado (cache), mantém-no
    if (getFonteCatalogo() === 'publicado') return
  }
  const estado = lerEstadoLocal()
  const lista = paraVitrine(produtosEfetivosLocais(publicado, estado))
  const temEdicoesLocais =
    Object.keys(estado.produtos.alterados).length > 0 ||
    estado.produtos.removidos.length > 0 ||
    Object.keys(estado.produtos.ajustesEstoque ?? {}).length > 0
  const fonte: FonteCatalogo = publicado?.produtos.length ? 'publicado' : temEdicoesLocais ? 'local' : 'demo'
  aplicar(lista, fonte)
}

function aplicar(lista: Product[], fonte: FonteCatalogo): void {
  const final = finalizar(lista)
  definirCatalogo(final, { fonte })
  salvarCacheCatalogo(final, fonte)
}

/* ───────────── Recarga com coalescência ───────────── */

let emAndamento: Promise<void> | null = null
let pendente: Promise<void> | null = null

/**
 * Recarrega o catálogo. Chamadas durante uma carga em andamento são agrupadas numa única
 * recarga extra (garante que a última alteração sempre seja refletida, sem cargas em paralelo).
 */
export function recarregarCatalogo(): Promise<void> {
  if (!emAndamento) {
    emAndamento = carregar()
      .catch((e: unknown) => console.warn('[ROSNER] Falha ao carregar o catálogo.', e))
      .finally(() => {
        emAndamento = null
        marcarCatalogoPronto()
      })
    return emAndamento
  }
  if (!pendente) {
    pendente = emAndamento.then(() => {
      pendente = null
      return recarregarCatalogo()
    })
  }
  return pendente
}

/* ───────────── Inicialização ───────────── */

let iniciado = false

/** Chamado em main.tsx; não bloqueia o render. Idempotente. */
export function iniciarCatalogo(): void {
  if (iniciado || typeof window === 'undefined') return
  iniciado = true

  window.addEventListener('storage', (e) => {
    // outra aba mudou a conexão ou os dados locais (e.key null = localStorage limpo)
    if (e.key === null || e.key === CHAVE_CONEXAO || e.key === CHAVE_LOCAL) void recarregarCatalogo()
  })
  window.addEventListener(EVENTO_GESTAO_ALTERADA, (e) => {
    // notificarAlteracao() já recarrega e marca o evento para não recarregar duas vezes
    if ((e as CustomEvent<{ recarregado?: boolean } | null>).detail?.recarregado) return
    void recarregarCatalogo()
  })
  window.addEventListener(EVENTO_CONEXAO, () => void recarregarCatalogo())

  void recarregarCatalogo()
}
