import { PRODUCTS } from '@/data/products'
import { CHAVE_CONEXAO, EVENTO_CONEXAO, lerConexao } from '@/gestao/data/conexao'
import { requisitarCrm } from '@/gestao/data/crmSource'
import {
  buscarCatalogoPublicado,
  CHAVE_LOCAL,
  lerEstadoLocal,
  produtosEfetivosLocais,
} from '@/gestao/data/localSource'
import { urlImagemSupabase } from '@/gestao/data/supabaseConfig'
import { buscarCatalogoSupabase } from '@/gestao/data/supabaseRest'
import type { CatalogoPublico, OrigemProduto, ProdutoGestao } from '@/gestao/data/types'
import type { Product } from '@/types'
import { gestaoParaLoja, normalizarCatalogoPublico, produtoCrmParaGestao } from './mapper'
import {
  definirCatalogo,
  getFonteCatalogo,
  marcarCatalogoIndisponivel,
  marcarCatalogoPronto,
  salvarCacheCatalogo,
  type FonteCatalogo,
} from './store'

/**
 * Carrega o catálogo da vitrine a partir da fonte ativa:
 * - crm:      GET {url}/api/catalogo (público, sem token) + demonstrativos (se a configuração permitir);
 * - supabase: vw_produtos (só ativos) + configuracoes.mostrar_demonstrativos, direto do banco na nuvem
 *             (fetch puro, sem a biblioteca do Supabase) + demonstrativos (se a configuração permitir);
 * - local: catalogo.json publicado + demonstrativos + edições feitas neste navegador.
 * Nunca bloqueia o primeiro render.
 *
 * Loja real (supabase): os produtos de exemplo só aparecem se configuracoes.mostrar_demonstrativos
 * for true. Banco sem produtos ativos → vitrine vazia; falha de leitura → mantém o último catálogo
 * lido da nuvem (cache) ou fica vazia. NUNCA cai nos produtos de exemplo.
 * Desenvolvimento (crm / local): lista vazia cai nos produtos de exemplo, como antes.
 */

export const EVENTO_GESTAO_ALTERADA = 'rosner:gestao-alterada'

const DEMOS_POR_ID = new Map(PRODUCTS.map((p) => [p.id, p]))

/**
 * Lista final: sem ids nem slugs repetidos. Vazia → produtos de exemplo SÓ quando
 * `exemplosSeVazia` (modos de desenvolvimento); na loja real fica vazia mesmo.
 */
function finalizar(lista: Product[], exemplosSeVazia: boolean): Product[] {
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
  return final.length || !exemplosSeVazia ? final : PRODUCTS
}

/** Produtos efetivos (Gestão) → vitrine: só ativos, demonstrativos preservam o original como base. */
const paraVitrine = (produtos: ProdutoGestao[]): Product[] =>
  produtos.filter((g) => g.ativo).map((g) => gestaoParaLoja(g, DEMOS_POR_ID.get(g.id)))

/** Catálogo remoto (CRM ou nuvem) → vitrine, com os demonstrativos ao final se permitido. */
function montarCatalogoRemoto(
  catalogo: CatalogoPublico,
  urlImagem: (arq: string) => string,
  origem: OrigemProduto,
): Product[] {
  const cadastrados = catalogo.produtos.map((p) => produtoCrmParaGestao(p, urlImagem, origem))
  const lista = paraVitrine(cadastrados)
  if (catalogo.configuracoes.mostrarDemonstrativos) {
    const ids = new Set(lista.map((p) => p.id))
    for (const p of PRODUCTS) if (!ids.has(p.id)) lista.push(p)
  }
  return lista
}

function montarCatalogoCrm(url: string, catalogo: CatalogoPublico): Product[] {
  const urlImagem = (arq: string) => `${url}/img/${encodeURIComponent(arq)}`
  return montarCatalogoRemoto(catalogo, urlImagem, 'crm')
}

/** Quando o catálogo da nuvem foi carregado com sucesso pela última vez (ms; 0 = nunca). */
let ultimaCargaNuvem = 0
/** Ao voltar para a aba, recarrega o catálogo da nuvem se a última carga tiver mais de 60 s. */
const RECARGA_AO_VOLTAR_MS = 60_000

async function carregar(): Promise<void> {
  const conexao = lerConexao()

  if (conexao.modo === 'supabase') {
    try {
      const catalogo = await buscarCatalogoSupabase()
      aplicar(montarCatalogoRemoto(catalogo, urlImagemSupabase, 'nuvem'), 'supabase', false)
      ultimaCargaNuvem = Date.now()
    } catch (e) {
      // falha de rede / projeto pausado: mantém o último catálogo lido da nuvem (cache). Se a lista
      // atual veio de outro modo (ex.: trocou de demonstração local para a nuvem nesta aba), ela
      // pode ter produtos de exemplo: esvazia em vez de exibi-los na loja real.
      if (getFonteCatalogo() !== 'supabase') definirCatalogo([], { fonte: 'supabase' })
      marcarCatalogoIndisponivel()
      console.warn('[ROSNER] Catálogo do banco na nuvem indisponível; mantendo o último catálogo carregado.', e)
    }
    return
  }

  if (conexao.modo === 'crm') {
    try {
      const bruto = await requisitarCrm<unknown>(conexao.url, '/api/catalogo')
      const catalogo = normalizarCatalogoPublico(bruto)
      aplicar(montarCatalogoCrm(conexao.url, catalogo), 'crm', true)
    } catch (e) {
      // falha de rede: mantém o último catálogo (cache) em vez de esvaziar a vitrine
      marcarCatalogoIndisponivel()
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
  aplicar(lista, fonte, true)
}

function aplicar(lista: Product[], fonte: FonteCatalogo, exemplosSeVazia: boolean): void {
  const final = finalizar(lista, exemplosSeVazia)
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
  // banco na nuvem: alterações feitas em outro computador aparecem ao voltar para a aba
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || lerConexao().modo !== 'supabase') return
    if (Date.now() - ultimaCargaNuvem > RECARGA_AO_VOLTAR_MS) void recarregarCatalogo()
  })

  void recarregarCatalogo()
}
