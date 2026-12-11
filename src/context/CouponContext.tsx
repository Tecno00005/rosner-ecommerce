import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCartState } from '@/context/CartContext'
import { lerConexao } from '@/gestao/data/conexao'
import { validarCupomSupabase, type CupomValidado } from '@/gestao/data/supabaseRest'
import { formatBRL } from '@/utils/format'
import { readJSON, removeKey, writeJSON } from '@/utils/storage'

/**
 * Cupom de desconto da sacola (estilo marketplace): o cliente digita o código, o banco na nuvem
 * confirma (validar_cupom) e o desconto aparece na sacola e na finalização. O desconto definitivo
 * é recalculado pelo banco no pedido. Só existe no modo banco na nuvem.
 */

const CHAVE_CUPOM = 'rosner:cupom:v1'

interface CouponValue {
  /** cupons só funcionam com o banco na nuvem */
  disponivel: boolean
  cupom: CupomValidado | null
  /** desconto sobre o subtotal atual da sacola (0 abaixo da compra mínima) */
  desconto: number
  /** aviso quando o cupom está aplicado mas não vale para o subtotal atual */
  aviso: string | null
  verificando: boolean
  aplicar: (codigo: string) => Promise<{ ok: true } | { ok: false; erro: string }>
  remover: () => void
  /** confere de novo no banco (ex.: o pedido foi recusado por causa do cupom) */
  revalidar: () => Promise<void>
}

const CouponContext = createContext<CouponValue | null>(null)

const centavos = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100

/** Mesma regra do banco (interno.calcular_cupom). */
export function calcularDesconto(c: Pick<CupomValidado, 'tipo' | 'valor' | 'valorMinimo'>, subtotal: number): number {
  if (subtotal <= 0 || subtotal < c.valorMinimo) return 0
  const d = c.tipo === 'percentual' ? centavos((subtotal * c.valor) / 100) : c.valor
  return Math.max(0, Math.min(d, subtotal))
}

/** Código no padrão da loja: só letras e números, MAIÚSCULAS, até 20 caracteres. */
export const normalizarCodigoCupom = (v: string): string =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 20)

const cupomSalvo = (): CupomValidado | null => {
  const c = readJSON<CupomValidado | null>(CHAVE_CUPOM, null)
  return c && typeof c === 'object' && typeof c.codigo === 'string' && /^[A-Z0-9]{3,20}$/.test(c.codigo) ? c : null
}

export function CouponProvider({ children }: { children: ReactNode }) {
  const { subtotal } = useCartState()
  const disponivel = lerConexao().modo === 'supabase'
  const [cupom, setCupom] = useState<CupomValidado | null>(() => (disponivel ? cupomSalvo() : null))
  const [verificando, setVerificando] = useState(false)
  const subtotalRef = useRef(subtotal)
  subtotalRef.current = subtotal

  const guardar = useCallback((c: CupomValidado | null) => {
    setCupom(c)
    if (c) writeJSON(CHAVE_CUPOM, c)
    else removeKey(CHAVE_CUPOM)
  }, [])

  const aplicar = useCallback<CouponValue['aplicar']>(
    async (codigo) => {
      const c = normalizarCodigoCupom(codigo)
      if (c.length < 3) return { ok: false, erro: 'Digite o código do cupom.' }
      setVerificando(true)
      try {
        const r = await validarCupomSupabase(c, subtotalRef.current)
        guardar(r)
        return { ok: true }
      } catch (e) {
        return { ok: false, erro: e instanceof Error && e.message ? e.message : 'Não foi possível verificar o cupom.' }
      } finally {
        setVerificando(false)
      }
    },
    [guardar],
  )

  const remover = useCallback(() => guardar(null), [guardar])

  /** Confere se o cupom guardado ainda vale (ativo, no prazo, com usos). A compra mínima é checada
   * localmente, então a consulta usa um subtotal que já a atende. */
  const revalidar = useCallback(async () => {
    const atual = cupomSalvo()
    if (!atual || !disponivel) return
    try {
      const r = await validarCupomSupabase(atual.codigo, Math.max(subtotalRef.current, atual.valorMinimo))
      guardar(r)
    } catch (e) {
      // sem conexão: mantém o cupom (o banco decide no pedido); recusado: remove
      const status = (e as { status?: number })?.status ?? 0
      if (status >= 400 && status < 500) guardar(null)
    }
  }, [disponivel, guardar])

  // ao abrir o site com um cupom guardado de outra visita
  useEffect(() => {
    void revalidar()
  }, [revalidar])

  const value = useMemo<CouponValue>(() => {
    const desconto = cupom ? calcularDesconto(cupom, subtotal) : 0
    const aviso =
      cupom && subtotal > 0 && subtotal < cupom.valorMinimo
        ? `Faltam ${formatBRL(cupom.valorMinimo - subtotal)} para usar o cupom ${cupom.codigo} (compra mínima de ${formatBRL(cupom.valorMinimo)}).`
        : null
    return { disponivel, cupom, desconto, aviso, verificando, aplicar, remover, revalidar }
  }, [disponivel, cupom, subtotal, verificando, aplicar, remover, revalidar])

  return <CouponContext.Provider value={value}>{children}</CouponContext.Provider>
}

export function useCoupon(): CouponValue {
  const ctx = useContext(CouponContext)
  if (!ctx) throw new Error('useCoupon deve ser usado dentro de <CouponProvider>')
  return ctx
}
