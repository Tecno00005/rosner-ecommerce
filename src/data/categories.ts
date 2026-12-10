import type { Category, CategoryId } from '@/types'
import { IMG } from './images'

export const CATEGORIES: Category[] = [
  {
    id: 'roupas',
    name: 'Roupas',
    tagline: 'Camisetas, moletons e tênis',
    description:
      'Camisetas, polos, moletons, jeans e tênis de marca.',
    image: IMG.coverRoupas,
    focus: 'center 35%',
  },
  {
    id: 'bones',
    name: 'Bonés',
    tagline: 'Bonés, trucker e gorros',
    description: 'Bonés, trucker e gorros para fechar o visual.',
    image: IMG.coverBones,
    // boné e rosto ficam um pouco à direita do centro da foto
    focus: '60% 28%',
  },
  {
    id: 'oculos',
    name: 'Óculos',
    tagline: 'Juliet, esportivos e acetato',
    description: 'Armações Juliet, linhas esportivas Oakley e acetatos de grife.',
    image: IMG.coverOculos,
    // óculos e rosto no terço superior, levemente à direita
    focus: '55% 30%',
  },
  {
    id: 'relogios',
    name: 'Relógios',
    tagline: 'G-Shock, automáticos e clássicos',
    description: 'G-Shock, relógios automáticos e modelos clássicos de marcas suíças.',
    image: IMG.coverRelogios,
    focus: 'center 50%',
  },
  {
    id: 'perfumes',
    name: 'Perfumes',
    tagline: 'Árabes e importados',
    description: 'Perfumes árabes e importados: orientais, âmbar e oud, com boa fixação.',
    image: IMG.coverPerfumes,
    focus: 'center 50%',
  },
  {
    id: 'acessorios',
    name: 'Acessórios',
    tagline: 'Colares, pulseiras e couro',
    description: 'Colares de aço, pulseiras, carteiras, cintos e bolsas.',
    image: IMG.coverAcessorios,
    focus: 'center 45%',
  },
]

export const CATEGORY_MAP = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<CategoryId, Category>

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id)
