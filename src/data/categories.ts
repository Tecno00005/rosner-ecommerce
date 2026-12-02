import type { Category, CategoryId } from '@/types'
import { IMG } from './images'

export const CATEGORIES: Category[] = [
  {
    id: 'roupas',
    name: 'Roupas',
    tagline: 'Streetwear, moletons & sneakers',
    description:
      'Camisetas, polos, moletons, jeans e tênis das marcas que definem o estilo urbano.',
    image: IMG.coverRoupas,
    focus: 'center 35%',
  },
  {
    id: 'bones',
    name: 'Bonés',
    tagline: 'O detalhe que assina o look',
    description: 'Bonés, trucker e gorros com a atitude certa para completar a produção.',
    image: IMG.coverBones,
    focus: 'center 30%',
  },
  {
    id: 'oculos',
    name: 'Óculos',
    tagline: 'Juliet, esportivos e ícones',
    description: 'Armações Juliet, linhas esportivas Oakley e acetatos de grife.',
    image: IMG.coverOculos,
    focus: 'center 55%',
  },
  {
    id: 'relogios',
    name: 'Relógios',
    tagline: 'Tempo com personalidade',
    description: 'Do G-Shock robusto ao clássico automático e aos ícones da relojoaria suíça.',
    image: IMG.coverRelogios,
    focus: 'center 50%',
  },
  {
    id: 'perfumes',
    name: 'Perfumes',
    tagline: 'Fragrâncias árabes & importadas',
    description: 'Orientais intensos, âmbares e oud: assinaturas olfativas de longa duração.',
    image: IMG.coverPerfumes,
    focus: 'center 50%',
  },
  {
    id: 'acessorios',
    name: 'Acessórios',
    tagline: 'Colares, pulseiras e couro',
    description: 'Colares em aço, pulseiras premium, carteiras, cintos e bolsas icônicas.',
    image: IMG.coverAcessorios,
    focus: 'center 45%',
  },
]

export const CATEGORY_MAP = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<CategoryId, Category>

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id)
