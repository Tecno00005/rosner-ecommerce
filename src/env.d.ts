/// <reference types="vite/client" />

/**
 * Variáveis de ambiente do build (Vite). Ambas são PÚBLICAS: vão para o JavaScript do site.
 * Nunca coloque aqui a chave secreta do Supabase (service_role / sb_secret_...).
 * Com as duas, a loja usa o banco na nuvem (modo 'supabase'). Sem elas, o site roda no modo
 * local de desenvolvimento (catálogo publicado + produtos de exemplo, dados só no navegador).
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
