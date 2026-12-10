import type { CategoryId } from '@/types'

export const SITE = {
  name: 'ROSNER',
  slogan: 'BEYOND THE ORDINARY',
  tagline: 'Streetwear e acessórios em Imbituva - PR.',
  year: 2026,
  /** A loja oferece 3x sem juros no crédito em TODOS os produtos */
  maxInstallments: 3,
  /** Prazo da política de trocas e devoluções da loja (dias após o recebimento) */
  exchangeDays: 3,
  storage: {
    cart: 'rosner:cart:v1',
    favorites: 'rosner:favorites:v1',
    lastOrder: 'rosner:last-order:v1',
  },
  social: {
    /** Instagram OFICIAL da ROSNER */
    instagram: '@rosner_moda_masculina',
    instagramUrl: 'https://www.instagram.com/rosner_moda_masculina/',
    /** WhatsApp oficial da loja (exibição) */
    whatsapp: '(42) 99128-4720',
    /** Somente dígitos, com DDI, para links wa.me */
    whatsappDigits: '5542991284720',
  },
  /** Dados oficiais de contato e identificação da loja. */
  contact: {
    email: 'rosnermodamasculina@gmail.com',
    address: 'Rua dos Imigrantes, 1061, Imbituva - PR, 84430-000, Brasil',
    mapsUrl:
      'https://www.google.com/maps/place/R.+Get%C3%BAlio+Vargas,+521+-+Imbituva,+PR,+84430-000/@-25.2303547,-50.6037193,1069m/data=!3m2!1e3!4b1!4m6!3m5!1s0x94e863f3b1cdd5d3:0x1c2bfcf0ed9b8eeb!8m2!3d-25.2303547!4d-50.6037193!16s%2Fg%2F11rp3rsjtv?entry=ttu&g_ep=EgoyMDI2MTIwNy4wIKXMDSoASAFQAw%3D%3D',
    hours: ['Seg. a sex.: 9h às 20h', 'Sáb.: 9h às 17h'] as string[],
    cnpj: '66.869.094/0001-48',
    legalName: 'ROSNER Moda Masculina',
    city: 'Imbituva - PR',
  },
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
