import { useSyncExternalStore } from 'react'
import { CATEGORY_IDS } from '@/data/categories'
import { PRODUCTS } from '@/data/products'
import type { Product } from '@/types'

/**
 * Catálogo da vitrine — store síncrono (useSyncExternalStore).
 * Valor inicial SÍNCRONO: cache do último catálogo carregado (se válido) senão os demonstrativos,
 * para que carrinho/favoritos reconheçam os ids já na hidratação. O loader troca a lista depois.
 */

/** 'supabase' = lido direto do banco na nuvem */
export type FonteCatalogo = 'crm' | 'supabase' | 'publicado' | 'local' | 'demo'

export const CHAVE_CACHE_CATALOGO = 'rosner:catalogo-cache:v1'

interface CacheCatalogo {
  versao: 1
  fonte: FonteCatalogo
  salvoEm: string
  produtos: Product[]
}

const FONTES: FonteCatalogo[] = ['crm', 'supabase', 'publicado', 'local', 'demo']
const GENEROS = ['masculino', 'feminino', 'unissex']

const ehTexto = (v: unknown): v is string => typeof v === 'string'
const ehNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const listaDeTexto = (v: unknown): boolean => Array.isArray(v) && v.every(ehTexto)

/** Forma mínima para um item do cache não quebrar a vitrine. */
export function produtoValido(v: unknown): v is Product {
  if (!v || typeof v !== 'object') return false
  const p = v as Record<string, unknown>
  return (
    ehTexto(p.id) &&
    p.id.length > 0 &&
    ehTexto(p.slug) &&
    p.slug.length > 0 &&
    ehTexto(p.name) &&
    ehTexto(p.brand) &&
    ehTexto(p.subcategory) &&
    ehTexto(p.description) &&
    ehTexto(p.image) &&
    ehTexto(p.releasedAt) &&
    (CATEGORY_IDS as unknown[]).includes(p.category) &&
    GENEROS.includes(p.gender as string) &&
    ehNumero(p.price) &&
    ehNumero(p.stock) &&
    ehNumero(p.rating) &&
    ehNumero(p.reviews) &&
    listaDeTexto(p.gallery) &&
    listaDeTexto(p.highlights) &&
    (p.salePrice === undefined || ehNumero(p.salePrice)) &&
    (p.sizes === undefined || listaDeTexto(p.sizes)) &&
    (p.colors === undefined ||
      (Array.isArray(p.colors) &&
        p.colors.every(
          (c) => !!c && typeof c === 'object' && ehTexto((c as Record<string, unknown>).name) && ehTexto((c as Record<string, unknown>).hex),
        )))
  )
}

function lerCache(): { produtos: Product[]; fonte: FonteCatalogo } | null {
  try {
    const raw = window.localStorage.getItem(CHAVE_CACHE_CATALOGO)
    if (!raw) return null
    const dados = JSON.parse(raw) as unknown
    // aceita o formato com envelope e, por tolerância, uma lista crua de Product
    const lista = Array.isArray(dados)
      ? dados
      : dados && typeof dados === 'object' && Array.isArray((dados as CacheCatalogo).produtos)
        ? (dados as CacheCatalogo).produtos
        : null
    if (!lista) return null
    const vistos = new Set<string>()
    const produtos = lista.filter((p): p is Product => {
      if (!produtoValido(p) || vistos.has(p.id)) return false
      vistos.add(p.id)
      return true
    })
    if (!produtos.length) return null
    const fonteBruta = !Array.isArray(dados) ? (dados as CacheCatalogo).fonte : undefined
    return { produtos, fonte: FONTES.includes(fonteBruta as FonteCatalogo) ? (fonteBruta as FonteCatalogo) : 'demo' }
  } catch {
    return null
  }
}

/** Grava a lista final no cache (falha silenciosa: cache é só otimização). */
export function salvarCacheCatalogo(produtos: Product[], fonte: FonteCatalogo): void {
  // Imagens em data URL (enviadas no modo demonstração) já estão nos dados locais: não duplica no
  // cache para não esgotar o localStorage — o loader as restaura logo após a abertura.
  const semDataUrl = (url: string) => !url.startsWith('data:')
  const leves = produtos.map((p) =>
    p.image.startsWith('data:') || p.gallery.some((u) => !semDataUrl(u))
      ? {
          ...p,
          image: semDataUrl(p.image) ? p.image : (p.gallery.find(semDataUrl) ?? ''),
          gallery: p.gallery.filter(semDataUrl),
        }
      : p,
  )
  const cache: CacheCatalogo = { versao: 1, fonte, salvoEm: new Date().toISOString(), produtos: leves }
  try {
    window.localStorage.setItem(CHAVE_CACHE_CATALOGO, JSON.stringify(cache))
  } catch {
    // provável cota cheia (imagens em data URL): não guarda cache, mas não quebra
    try {
      window.localStorage.removeItem(CHAVE_CACHE_CATALOGO)
    } catch {
      /* noop */
    }
  }
}

/* ───────────── Estado ───────────── */

const inicial = typeof window !== 'undefined' ? lerCache() : null

let catalogo: Product[] = inicial?.produtos ?? PRODUCTS
let fonteAtual: FonteCatalogo = inicial?.fonte ?? 'demo'
let versao = 0
let pronto = false
let assinatura = JSON.stringify(catalogo)
const ouvintes = new Set<() => void>()

function emitir(): void {
  ouvintes.forEach((fn) => fn())
}

export function getCatalogo(): Product[] {
  return catalogo
}

export function getVersaoCatalogo(): number {
  return versao
}

export function getFonteCatalogo(): FonteCatalogo {
  return fonteAtual
}

/** true quando o carregamento final da fonte ativa terminou (com sucesso ou falha). */
export function getCatalogoPronto(): boolean {
  return pronto
}

export function definirCatalogo(lista: Product[], meta: { fonte: FonteCatalogo }): void {
  const proxima = lista.length ? lista : PRODUCTS
  const novaAssinatura = JSON.stringify(proxima)
  fonteAtual = meta.fonte
  if (novaAssinatura === assinatura) return // mesmo conteúdo: não re-renderiza a vitrine
  assinatura = novaAssinatura
  catalogo = proxima
  versao += 1
  emitir()
}

/** Chamado pelo loader ao fim do 1º carregamento (sucesso ou falha). */
export function marcarCatalogoPronto(): void {
  if (pronto) return
  pronto = true
  emitir()
}

// Salvaguarda: mesmo que o loader nunca termine (ou não seja iniciado), a vitrine não fica
// "carregando" para sempre — depois de alguns segundos o catálogo atual vale como final.
if (typeof window !== 'undefined') window.setTimeout(marcarCatalogoPronto, 12000)

export function assinarCatalogo(fn: () => void): () => void {
  ouvintes.add(fn)
  return () => {
    ouvintes.delete(fn)
  }
}

/* ───────────── Hooks ───────────── */

/** Lista atual do catálogo; re-renderiza quando muda. */
export function useCatalogo(): Product[] {
  return useSyncExternalStore(assinarCatalogo, getCatalogo, getCatalogo)
}

export function useVersaoCatalogo(): number {
  return useSyncExternalStore(assinarCatalogo, getVersaoCatalogo, getVersaoCatalogo)
}

export function useCatalogoPronto(): boolean {
  return useSyncExternalStore(assinarCatalogo, getCatalogoPronto, getCatalogoPronto)
}
