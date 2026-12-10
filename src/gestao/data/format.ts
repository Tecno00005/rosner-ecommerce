import type { Canal, Genero, OrigemProduto, Pagamento, StatusVenda } from './types'
import { pad } from '@/utils/format'

/* ───────────── Rótulos pt-BR ───────────── */

export const ROTULO_CANAL: Record<Canal, string> = {
  site: 'Site',
  loja_fisica: 'Loja física',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  outro: 'Outro',
}

export const ROTULO_PAGAMENTO: Record<Pagamento, string> = {
  pix: 'Pix',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
  boleto: 'Boleto',
  crediario: 'Crediário',
  outro: 'Outro',
}

export const ROTULO_STATUS: Record<StatusVenda, string> = {
  concluida: 'Concluída',
  cancelada: 'Cancelada',
}

export const ROTULO_ORIGEM: Record<OrigemProduto, string> = {
  crm: 'CRM',
  publicado: 'Catálogo publicado',
  demonstrativo: 'Exemplo',
  local: 'Criado neste navegador',
  nuvem: 'Nuvem',
}

export const ROTULO_GENERO: Record<Genero, string> = {
  masculino: 'Masculino',
  feminino: 'Feminino',
  unissex: 'Unissex',
}

export const CANAIS: Canal[] = ['site', 'loja_fisica', 'whatsapp', 'instagram', 'outro']
export const PAGAMENTOS: Pagamento[] = ['pix', 'credito', 'debito', 'dinheiro', 'boleto', 'crediario', 'outro']
export const GENEROS: Genero[] = ['masculino', 'feminino', 'unissex']

/* ───────────── Datas (sempre no fuso local, como o CRM) ───────────── */

/** Data local de hoje (ou de `d`) no formato YYYY-MM-DD. */
export function hojeISO(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Data e hora locais no formato do CRM: YYYY-MM-DDTHH:MM:SS. */
export function agoraLocalISO(d: Date = new Date()): string {
  return `${hojeISO(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/**
 * 'YYYY-MM-DD' (ou 'YYYY-MM-DDTHH:MM:SS') → 'DD/MM/AAAA'.
 * Lê a string diretamente para não sofrer deslocamento de fuso (new Date('2026-01-01') é UTC).
 */
export function formatarDataBR(iso: string | null | undefined): string {
  if (!iso) return '-'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (m) return `${m[3]}/${m[2]}/${m[1]}`
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('pt-BR')
}

/** 'YYYY-MM-DDTHH:MM:SS' (ou ISO completo) → 'DD/MM/AAAA HH:MM'. */
export function formatarDataHoraBR(iso: string | null | undefined): string {
  if (!iso) return '-'
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso)
  if (m && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso)) return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return formatarDataBR(iso)
  return `${formatarDataBR(hojeISO(d))} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
