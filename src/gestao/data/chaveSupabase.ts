/**
 * Detecção de chave SECRETA do Supabase (`sb_secret_...` ou JWT legado com role `service_role`).
 * Módulo puro, sem imports: usado pelo site (supabaseConfig.ts) e pelo vite.config.ts, que faz o
 * BUILD FALHAR antes de a chave ir parar no JavaScript publicado.
 */

/** Lê o "payload" de um JWT sem validar a assinatura (só para saber o papel da chave). */
function payloadJwt(chave: string): Record<string, unknown> | null {
  const partes = chave.split('.')
  if (partes.length !== 3 || !partes[1]) return null
  try {
    const b64 = partes[1].replace(/-/g, '+').replace(/_/g, '/')
    const json = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    const dados = JSON.parse(json) as unknown
    return dados && typeof dados === 'object' ? (dados as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Chave legada no formato JWT (eyJ...). */
export const ehJwt = (chave: string): boolean => /^eyJ[\w-]*\.[\w-]+\.[\w-]*$/.test(chave)

/** true se a chave parece SECRETA (nunca pode ir para o navegador). */
export function chaveSecreta(chave: string): boolean {
  const c = String(chave ?? '').trim()
  if (/^sb_secret_/i.test(c)) return true
  if (ehJwt(c)) {
    const p = payloadJwt(c)
    return !!p && String(p.role ?? '').toLowerCase() === 'service_role'
  }
  return false
}
