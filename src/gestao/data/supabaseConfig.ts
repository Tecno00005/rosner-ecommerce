/**
 * Configuração pública do Supabase (URL do projeto + chave PÚBLICA), lida do build (import.meta.env).
 * Este arquivo NÃO importa a biblioteca @supabase/supabase-js: pode ser usado pela vitrine sem
 * aumentar o bundle principal.
 *
 * Segurança: só a chave pública (publishable `sb_publishable_...` ou a `anon` legada) pode ir para o
 * site. Se a chave configurada parecer SECRETA (`sb_secret_...` ou JWT com role `service_role`),
 * o BUILD FALHA (vite.config.ts), para a chave nunca chegar ao JavaScript publicado. Como segunda
 * camada, se mesmo assim ela chegar aqui, o Supabase é tratado como NÃO configurado (modo
 * demonstração) e um aviso é mostrado no console — sem nunca imprimir a chave.
 */

import { chaveSecreta, ehJwt } from './chaveSupabase'

export interface ConfigSupabase {
  /** Origem do projeto, sem barra final: 'https://abcd.supabase.co' */
  url: string
  /** Chave pública */
  chave: string
}

export const BUCKET_PRODUTOS = 'produtos'

/**
 * Valida a URL: https (http só para um Supabase local em localhost/127.0.0.1), sem caminho,
 * sem barra final. Devolve a origem ('https://abcd.supabase.co') ou null.
 */
function validarUrl(bruta: string): string | null {
  const texto = bruta.trim().replace(/\/+$/, '')
  if (!texto) return null
  try {
    const u = new URL(texto)
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1'
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null
    if ((u.pathname && u.pathname !== '/') || u.search || u.hash || u.username || u.password) return null
    return `${u.protocol}//${u.host}`
  } catch {
    return null
  }
}

function lerConfig(): ConfigSupabase | null {
  const env = import.meta.env
  const urlBruta = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL : ''
  const chave = (typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY : '').trim()
  if (!urlBruta.trim() && !chave) return null // build sem Supabase: modo de sempre

  const url = validarUrl(urlBruta)
  if (!url) {
    console.error(
      '[ROSNER] VITE_SUPABASE_URL inválida (use https://xxxx.supabase.co). O banco na nuvem foi desativado neste build.',
    )
    return null
  }
  if (!chave || /\s/.test(chave)) {
    console.error('[ROSNER] VITE_SUPABASE_ANON_KEY vazia ou inválida. O banco na nuvem foi desativado neste build.')
    return null
  }
  if (chaveSecreta(chave)) {
    // nunca imprime a chave
    console.error(
      '[ROSNER] A chave em VITE_SUPABASE_ANON_KEY parece ser SECRETA (service_role / sb_secret_). ' +
        'Ela não pode ir para o site: o banco na nuvem foi desativado neste build. ' +
        'Use a chave pública (Publishable key ou "anon public") e troque a chave secreta no painel do Supabase.',
    )
    return null
  }
  return { url, chave }
}

export const CONFIG_SUPABASE: ConfigSupabase | null = lerConfig()

export const supabaseConfigurado: boolean = CONFIG_SUPABASE !== null

/**
 * Cabeçalhos das chamadas REST/Storage do Supabase.
 * - `apikey` sempre;
 * - `Authorization: Bearer <token>` quando há sessão (token do usuário);
 * - sem token e com chave legada (JWT): `Bearer <chave>`;
 * - sem token e com chave publishable: SÓ `apikey` (a requisição roda como anon).
 */
export function cabecalhosSupabase(token?: string): Record<string, string> {
  if (!CONFIG_SUPABASE) return {}
  const { chave } = CONFIG_SUPABASE
  const cab: Record<string, string> = { apikey: chave }
  if (token) cab.Authorization = `Bearer ${token}`
  else if (ehJwt(chave)) cab.Authorization = `Bearer ${chave}`
  return cab
}

/** URL pública de uma imagem do bucket: '12/12_abc.jpg' → '{url}/storage/v1/object/public/produtos/12/12_abc.jpg'. */
export function urlImagemSupabase(caminho: string): string {
  if (!CONFIG_SUPABASE) return ''
  const partes = String(caminho ?? '')
    .split('/')
    .filter(Boolean)
    .map((p) => encodeURIComponent(p))
  return `${CONFIG_SUPABASE.url}/storage/v1/object/public/${BUCKET_PRODUTOS}/${partes.join('/')}`
}

/** Host do projeto ('abcd.supabase.co') ou '' quando não configurado. */
export function hostSupabase(): string {
  if (!CONFIG_SUPABASE) return ''
  try {
    return new URL(CONFIG_SUPABASE.url).host
  } catch {
    return ''
  }
}
