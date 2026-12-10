import type { Product } from '@/types'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export const formatBRL = (value: number): string => brl.format(value)

/** Remove acentos e converte para minúsculas — usado em buscas e slugs. */
export const normalizeText = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

export const slugify = (text: string): string =>
  normalizeText(text)
    .replace(/&/g, ' e ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

export const currentPrice = (p: Pick<Product, 'price' | 'salePrice'>): number =>
  p.salePrice ?? p.price

export const isOnSale = (p: Pick<Product, 'price' | 'salePrice'>): boolean =>
  p.salePrice !== undefined && p.salePrice < p.price

export const discountPercent = (p: Pick<Product, 'price' | 'salePrice'>): number =>
  isOnSale(p) ? Math.round((1 - (p.salePrice as number) / p.price) * 100) : 0

/** Parcelamento padrão da loja: sempre em `parcelas`x sem juros (3x), qualquer que seja o valor. */
export function installmentText(total: number, parcelas: number): string {
  const n = Math.max(1, Math.floor(parcelas))
  if (n === 1) return `à vista`
  return `ou ${n}x de ${formatBRL(Math.floor((total / n) * 100) / 100)} sem juros`
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Junta classes condicionais. */
export const cx = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(' ')

export const pad = (n: number, size = 2): string => String(n).padStart(size, '0')
