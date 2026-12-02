import type { CategoryId } from '@/types'

export const SITE = {
  name: 'ROSNER',
  slogan: 'BEYOND THE ORDINARY',
  tagline: 'Mais que produtos. Uma identidade.',
  year: 2026,
  /** Frete grátis acima deste valor (regra DEMONSTRATIVA) */
  freeShippingThreshold: 599,
  flatShipping: 29.9,
  maxInstallments: 6,
  storage: {
    cart: 'rosner:cart:v1',
    favorites: 'rosner:favorites:v1',
    lastOrder: 'rosner:last-order:v1',
  },
  social: {
    /** Instagram OFICIAL da ROSNER */
    instagram: '@rosner_moda_masculina',
    instagramUrl: 'https://www.instagram.com/rosner_moda_masculina/',
    /** WhatsApp demonstrativo (fictício) */
    whatsapp: '(11) 90000-0000',
    whatsappDigits: '5511900000000',
  },
  demoNotice:
    'Este site é uma demonstração. Produtos, preços, estoques e dados comerciais são fictícios — nenhuma cobrança ou envio real é realizado.',
} as const

export interface NavItem {
  label: string
  to: string
  category?: CategoryId
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Início', to: '/' },
  { label: 'Roupas', to: '/loja?categoria=roupas', category: 'roupas' },
  { label: 'Óculos', to: '/loja?categoria=oculos', category: 'oculos' },
  { label: 'Relógios', to: '/loja?categoria=relogios', category: 'relogios' },
  { label: 'Perfumes', to: '/loja?categoria=perfumes', category: 'perfumes' },
  { label: 'Acessórios', to: '/loja?categoria=acessorios', category: 'acessorios' },
]

export const POPULAR_SEARCHES = ['Nike', 'Oakley', 'Rolex', 'Lattafa', 'Juliet', 'Polo', 'G-Shock']
