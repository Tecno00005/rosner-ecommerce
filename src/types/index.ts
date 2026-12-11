export type CategoryId =
  | 'roupas'
  | 'bones'
  | 'oculos'
  | 'relogios'
  | 'perfumes'
  | 'acessorios'

export type SortOption = 'relevance' | 'price-asc' | 'price-desc' | 'newest'

export interface Category {
  id: CategoryId
  name: string
  tagline: string
  description: string
  image: string
  /** CSS object-position da capa */
  focus?: string
}

export interface ProductColor {
  name: string
  hex: string
  /** Fotos desta cor (produtos com grade no banco na nuvem) */
  gallery?: string[]
}

/** Combinação cor × tamanho com estoque próprio ('' = tamanho único). */
export interface ProductVariant {
  color: string
  size: string
  stock: number
}

export interface Product {
  id: string
  slug: string
  name: string
  brand: string
  category: CategoryId
  subcategory: string
  gender: 'masculino' | 'feminino' | 'unissex'
  price: number
  salePrice?: number
  description: string
  highlights: string[]
  image: string
  gallery: string[]
  isNew?: boolean
  /** Peça da curadoria "The Rosner Selection" */
  selection?: boolean
  /** Selo "Últimas unidades" (marcado manualmente no cadastro da Gestão) */
  lastUnits?: boolean
  /** Estoque FICTÍCIO (demonstração) */
  stock: number
  sizeLabel?: string
  sizes?: string[]
  colors?: ProductColor[]
  /**
   * Grade real (cor × tamanho). Quando existe, o cliente escolhe cor e tamanho e o limite de
   * cada combinação é o estoque dela; `stock` é a soma.
   */
  variants?: ProductVariant[]
  releasedAt: string
  rating: number
  reviews: number
  focus?: string
}

export interface CartItem {
  key: string
  productId: string
  quantity: number
  size?: string
  color?: string
}

export interface CartLine extends CartItem {
  product: Product
  unitPrice: number
  lineTotal: number
  lineSavings: number
}

export interface CheckoutData {
  name: string
  /** Telefone/WhatsApp do cliente (obrigatório) */
  phone: string
  email: string
  /** Campos de endereço: só preenchidos (e exigidos) na entrega */
  cep: string
  address: string
  number: string
  /** Bairro. Pode faltar em pedidos salvos por versões antigas do site. */
  district?: string
  complement: string
}

/** Forma de pagamento escolhida no checkout (combinada depois pelo WhatsApp da loja). */
export type PaymentMethod = 'pix' | 'credito' | 'debito' | 'dinheiro'

/** Recebimento: retirada na loja (sem frete) ou entrega em Imbituva. */
export type DeliveryMethod = 'retirada' | 'entrega'

export interface OrderLine {
  productId: string
  slug: string
  name: string
  brand: string
  image: string
  size?: string
  color?: string
  quantity: number
  unitPrice: number
}

export interface Order {
  id: string
  createdAt: string
  customer: CheckoutData
  lines: OrderLine[]
  subtotal: number
  savings: number
  shipping: number
  total: number
  /** Ausente em pedidos salvos por versões antigas do site. */
  payment?: PaymentMethod
  /** Ausente em pedidos salvos por versões antigas do site. */
  delivery?: DeliveryMethod
  /** Cupom de desconto aplicado (o total já tem o desconto). */
  coupon?: { code: string; discount: number }
}
