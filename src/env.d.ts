/// <reference types="vite/client" />

/**
 * Variáveis de ambiente do build (Vite). Ambas são PÚBLICAS: vão para o JavaScript do site.
 * Nunca coloque aqui a chave secreta do Supabase (service_role / sb_secret_...).
 * Sem elas o site funciona exatamente como antes (modo demonstração local).
 */
interface ImportMetaEnv {
  /** https://xxxx.supabase.co */
  readonly VITE_SUPABASE_URL?: string
  /** Chave pública: publishable (sb_publishable_...) ou a "anon" legada (JWT) */
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
