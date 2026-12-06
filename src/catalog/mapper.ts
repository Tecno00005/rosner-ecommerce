import { CATEGORY_IDS, CATEGORY_MAP } from '@/data/categories'
import type {
  CatalogoPublico,
  Genero,
  OrigemProduto,
  ProdutoCRM,
  ProdutoGestao,
} from '@/gestao/data/types'
import type { CategoryId, Product, ProductColor } from '@/types'
import { normalizeText, slugify } from '@/utils/format'

/* ───────────── Categorias ───────────── */

const CATEGORIA_POR_NOME: Record<string, CategoryId> = {
  roupas: 'roupas',
  roupa: 'roupas',
  bones: 'bones',
  bone: 'bones',
  oculos: 'oculos',
  relogios: 'relogios',
  relogio: 'relogios',
  perfumes: 'perfumes',
  perfume: 'perfumes',
  acessorios: 'acessorios',
  acessorio: 'acessorios',
}

/** "Óculos" → 'oculos', "Bonés" → 'bones'… Categoria desconhecida → 'acessorios'. */
export function categoriaParaId(nome: string): CategoryId {
  const chave = normalizeText(String(nome ?? '')).replace(/[^a-z]/g, '')
  if ((CATEGORY_IDS as string[]).includes(chave)) return chave as CategoryId
  return CATEGORIA_POR_NOME[chave] ?? 'acessorios'
}

/** 'oculos' → "Óculos" (nome de exibição usado no CRM). */
export function nomeCategoria(id: CategoryId): string {
  return CATEGORY_MAP[id]?.name ?? 'Acessórios'
}

/* ───────────── Normalização (dados de fora nunca são confiáveis) ───────────── */

const GENEROS: Genero[] = ['masculino', 'feminino', 'unissex']

const texto = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const numero = (v: unknown, padrao = 0): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : padrao
}
const booleano = (v: unknown, padrao: boolean): boolean => {
  if (typeof v === 'boolean') return v
  if (v === 1 || v === '1' || v === 'true') return true
  if (v === 0 || v === '0' || v === 'false') return false
  return padrao
}
const listaTexto = (v: unknown): string[] => {
  const bruto = Array.isArray(v) ? v : typeof v === 'string' ? v.split(';') : []
  return bruto.map((s) => texto(s).trim()).filter(Boolean)
}

/** Aceita um produto vindo do CRM/catalogo.json (inclusive linhas legadas) e completa os padrões. */
export function normalizarProdutoCrm(raw: unknown): ProdutoCRM | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = numero(r.id, NaN)
  const nome = texto(r.nome).trim()
  if (!Number.isInteger(id) || id <= 0 || !nome) return null
  const preco = Math.max(0, numero(r.preco))
  const promoBruta = r.precoPromo == null || r.precoPromo === '' ? null : numero(r.precoPromo, NaN)
  const precoPromo =
    promoBruta !== null && Number.isFinite(promoBruta) && promoBruta > 0 && promoBruta < preco
      ? promoBruta
      : null
  const genero = texto(r.genero).toLowerCase() as Genero
  return {
    id,
    nome,
    categoria: texto(r.categoria).trim() || 'Acessórios',
    subcategoria: texto(r.subcategoria).trim(),
    preco,
    estoque: Math.max(0, Math.floor(numero(r.estoque))),
    imagens: listaTexto(r.imagens),
    cadastradoEm: texto(r.cadastradoEm),
    atualizadoEm: texto(r.atualizadoEm) || texto(r.cadastradoEm),
    marca: texto(r.marca).trim() || 'ROSNER',
    descricao: texto(r.descricao).trim(),
    precoPromo,
    ativo: booleano(r.ativo, true),
    destaque: booleano(r.destaque, false),
    novidade: booleano(r.novidade, false),
    genero: GENEROS.includes(genero) ? genero : 'masculino',
    tamanhos: listaTexto(r.tamanhos),
    cores: listaTexto(r.cores),
    slug: texto(r.slug).trim() || `${slugify(nome)}-${id}`,
  }
}

/** Valida/normaliza o JSON do catálogo publicado (catalogo.json ou GET /api/catalogo). */
export function normalizarCatalogoPublico(raw: unknown): CatalogoPublico {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const config =
    r.configuracoes && typeof r.configuracoes === 'object'
      ? (r.configuracoes as Record<string, unknown>)
      : {}
  const produtos = Array.isArray(r.produtos)
    ? r.produtos.map(normalizarProdutoCrm).filter((p): p is ProdutoCRM => p !== null)
    : []
  const vistos = new Set<number>()
  return {
    versao: 1,
    geradoEm: typeof r.geradoEm === 'string' && r.geradoEm ? r.geradoEm : null,
    configuracoes: { mostrarDemonstrativos: booleano(config.mostrarDemonstrativos, true) },
    produtos: produtos.filter((p) => (vistos.has(p.id) ? false : (vistos.add(p.id), true))),
  }
}

/* ───────────── CRM → Gestão ───────────── */

export function produtoCrmParaGestao(
  p: ProdutoCRM,
  urlImagem: (arq: string) => string,
  origem: OrigemProduto,
): ProdutoGestao {
  const n = normalizarProdutoCrm(p) ?? p
  return {
    id: `crm-${n.id}`,
    nome: n.nome,
    categoria: n.categoria,
    subcategoria: n.subcategoria,
    preco: n.preco,
    precoPromo: n.precoPromo,
    estoque: n.estoque,
    marca: n.marca,
    descricao: n.descricao,
    ativo: n.ativo,
    destaque: n.destaque,
    novidade: n.novidade,
    genero: n.genero,
    tamanhos: [...n.tamanhos],
    cores: [...n.cores],
    slug: n.slug,
    imagens: n.imagens.map(urlImagem),
    arquivosImagem: [...n.imagens],
    cadastradoEm: n.cadastradoEm,
    atualizadoEm: n.atualizadoEm,
    origem,
    editavel: origem !== 'demonstrativo',
  }
}

/* ───────────── Demonstrativo (src/data/products.ts) → Gestão ───────────── */

/** Imagens de um produto da vitrine, sem repetir (a capa costuma ser o 1º item da galeria). */
function imagensDoProduto(p: Product): string[] {
  const lista = p.gallery?.length ? [...p.gallery] : []
  if (p.image && !lista.includes(p.image)) lista.unshift(p.image)
  return lista.filter(Boolean)
}

export function demoParaGestao(p: Product): ProdutoGestao {
  const imagens = imagensDoProduto(p)
  return {
    id: p.id,
    nome: p.name,
    categoria: nomeCategoria(p.category),
    subcategoria: p.subcategory,
    preco: p.price,
    precoPromo: p.salePrice !== undefined && p.salePrice < p.price ? p.salePrice : null,
    estoque: p.stock,
    marca: p.brand,
    descricao: p.description,
    ativo: true,
    destaque: !!p.selection,
    novidade: !!p.isNew,
    genero: p.gender,
    tamanhos: p.sizes ? [...p.sizes] : [],
    cores: (p.colors ?? []).map((c) => c.name),
    slug: p.slug,
    imagens,
    arquivosImagem: [...imagens],
    cadastradoEm: p.releasedAt,
    atualizadoEm: p.releasedAt,
    origem: 'demonstrativo',
    editavel: true,
  }
}

/* ───────────── Gestão → vitrine (Product) ───────────── */

const HEX_COR: Record<string, string> = {
  preto: '#0b0b0b',
  branco: '#f2f2f2',
  dourado: '#c6a15b',
  prata: '#c0c0c0',
  marrom: '#5b3a29',
  azul: '#1f3a5f',
  cinza: '#6b6b6b',
  verde: '#2f4f3a',
  vermelho: '#8b1e1e',
  bege: '#d8c7a8',
}

function corComHex(nome: string, base?: ProductColor[]): ProductColor {
  const chave = normalizeText(nome)
  const original = base?.find((c) => normalizeText(c.name) === chave)
  if (original) return { name: nome, hex: original.hex }
  return { name: nome, hex: HEX_COR[chave] ?? '#333333' }
}

const mesmaLista = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i])

/**
 * Converte para o formato da vitrine. `base` = produto demonstrativo original: preserva avaliações,
 * destaques, enquadramento (focus), hex das cores e as fotos originais quando não foram alteradas.
 */
export function gestaoParaLoja(g: ProdutoGestao, base?: Product): Product {
  const category = categoriaParaId(g.categoria)
  const salePrice = g.precoPromo !== null && g.precoPromo > 0 && g.precoPromo < g.preco ? g.precoPromo : undefined
  const sizes = g.tamanhos.length ? [...g.tamanhos] : undefined
  const colors = g.cores.length ? g.cores.map((c) => corComHex(c, base?.colors)) : undefined
  const subcategory = g.subcategoria || base?.subcategory || nomeCategoria(category)
  const description = g.descricao.trim() || `${g.nome} — ${subcategory}.`

  if (base) {
    const imagensOriginais = imagensDoProduto(base)
    const fotosIntactas = mesmaLista(g.imagens, imagensOriginais)
    const product: Product = {
      ...base,
      slug: g.slug || base.slug,
      name: g.nome,
      brand: g.marca || base.brand,
      category,
      subcategory,
      gender: g.genero,
      price: g.preco,
      salePrice,
      description,
      image: fotosIntactas ? base.image : (g.imagens[0] ?? ''),
      gallery: fotosIntactas ? base.gallery : [...g.imagens],
      isNew: g.novidade,
      selection: g.destaque,
      stock: g.estoque,
      sizeLabel: sizes ? (base.sizeLabel ?? 'Tamanho') : undefined,
      sizes,
      colors,
    }
    if (product.salePrice === undefined) delete product.salePrice
    return product
  }

  const highlights = Array.from(
    new Set([g.subcategoria, g.marca, 'Cadastro ROSNER'].map((s) => s.trim()).filter(Boolean)),
  )
  const product: Product = {
    id: g.id,
    slug: g.slug || `${slugify(g.nome)}-${g.id}`,
    name: g.nome,
    brand: g.marca || 'ROSNER',
    category,
    subcategory,
    gender: g.genero,
    price: g.preco,
    description,
    highlights,
    image: g.imagens[0] ?? '',
    gallery: [...g.imagens],
    isNew: g.novidade,
    selection: g.destaque,
    stock: g.estoque,
    releasedAt: (g.cadastradoEm || '').slice(0, 10) || '2026-01-01',
    rating: 0,
    reviews: 0,
  }
  if (salePrice !== undefined) product.salePrice = salePrice
  if (sizes) {
    product.sizeLabel = 'Tamanho'
    product.sizes = sizes
  }
  if (colors) product.colors = colors
  return product
}
