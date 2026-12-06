import { mensagemSemConexao, normalizarUrlCrm, requisitarCrm } from './crmSource'
import { supabaseConfigurado } from './supabaseConfig'
import { ErroGestao } from './types'

/**
 * Qual fonte de dados a gestão (e a vitrine) usam neste navegador.
 * O código de acesso do CRM fica só no localStorage deste navegador (nunca vai para o GitHub).
 *
 * Com o Supabase configurado no build, o padrão é o banco na nuvem. Conexões salvas antes dele
 * (formato sem `v: 2`) no modo demonstração são ignoradas para que esses navegadores passem para a
 * nuvem; uma escolha nova de "demonstração" (salva com `v: 2`) é respeitada. CRM continua valendo.
 */

export type Conexao = { modo: 'local' } | { modo: 'crm'; url: string; token: string } | { modo: 'supabase' }

export const CHAVE_CONEXAO = 'rosner:gestao:conexao:v1'
export const URL_CRM_PADRAO = 'http://127.0.0.1:8080'
export const EVENTO_CONEXAO = 'rosner:conexao'

/** Versão do formato salvo (2 = já conhece o modo 'supabase'). */
const VERSAO_CONEXAO = 2

const LOCAL: Conexao = { modo: 'local' }
const SUPABASE: Conexao = { modo: 'supabase' }

/** Conexão usada quando nada válido foi salvo neste navegador. */
export function conexaoPadrao(): Conexao {
  return supabaseConfigurado ? SUPABASE : LOCAL
}

/** Última conexão salva nesta aba (vale mesmo se o localStorage estiver bloqueado/cheio). */
let memoria: Conexao | null = null
let memoriaPrioritaria = false

/**
 * Valida uma conexão. `salva` = veio do localStorage (aplica a migração dos formatos antigos);
 * caso contrário é uma escolha feita agora (salvarConexao).
 */
function validar(raw: unknown, salva: boolean): Conexao | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (r.modo === 'supabase') return supabaseConfigurado ? SUPABASE : null
  if (r.modo === 'local') {
    // demonstração salva no formato antigo: com a nuvem disponível, passa a valer o padrão (nuvem)
    if (salva && supabaseConfigurado && r.v !== VERSAO_CONEXAO) return null
    return LOCAL
  }
  if (r.modo === 'crm') {
    const url = normalizarUrlCrm(typeof r.url === 'string' ? r.url : '')
    if (!/^https?:\/\/[^\s/]+/i.test(url)) return null
    return { modo: 'crm', url, token: typeof r.token === 'string' ? r.token.trim() : '' }
  }
  return null
}

/** Chave estável para comparar/memoizar conexões. */
export function chaveConexao(c: Conexao): string {
  if (c.modo === 'crm') return `crm|${c.url}|${c.token}`
  return c.modo === 'supabase' ? 'supabase' : 'local'
}

export function lerConexao(): Conexao {
  if (memoriaPrioritaria && memoria) return memoria
  try {
    const raw = window.localStorage.getItem(CHAVE_CONEXAO)
    if (raw) {
      const c = validar(JSON.parse(raw), true)
      if (c) return c
    }
  } catch {
    /* JSON corrompido ou armazenamento indisponível: usa o padrão */
  }
  return memoria ?? conexaoPadrao()
}

/** Salva a conexão e avisa a aplicação (evento 'rosner:conexao'). */
export function salvarConexao(c: Conexao): void {
  const valida = validar(c, false) ?? conexaoPadrao()
  memoria = valida
  try {
    window.localStorage.setItem(CHAVE_CONEXAO, JSON.stringify({ ...valida, v: VERSAO_CONEXAO }))
    memoriaPrioritaria = false
  } catch {
    // não persiste entre recargas, mas vale para esta aba
    memoriaPrioritaria = true
  }
  window.dispatchEvent(new Event(EVENTO_CONEXAO))
}

/**
 * Testa o CRM: GET /api/status (sem token) e depois GET /api/configuracoes COM o token
 * para validar o código de acesso.
 */
export async function testarCrm(
  url: string,
  token: string,
): Promise<{ ok: boolean; produtos?: number; erro?: string }> {
  const base = normalizarUrlCrm(url)
  if (!/^https?:\/\/[^\s/]+/i.test(base)) {
    return { ok: false, erro: 'Informe um endereço válido, como http://127.0.0.1:8080.' }
  }
  let produtos: number | undefined
  try {
    const st = await requisitarCrm<{ ok?: boolean; produtos?: unknown }>(base, '/api/status')
    produtos = typeof st?.produtos === 'number' ? st.produtos : undefined
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : mensagemSemConexao(base) }
  }
  if (!token.trim()) {
    return { ok: false, produtos, erro: 'Informe o código de acesso exibido na janela do INICIAR_SERVIDOR.bat.' }
  }
  try {
    await requisitarCrm(base, '/api/configuracoes', { token: token.trim() })
    return { ok: true, produtos }
  } catch (e) {
    if (e instanceof ErroGestao && e.status === 401) {
      return { ok: false, produtos, erro: 'Código de acesso inválido.' }
    }
    if (e instanceof ErroGestao && e.status === 404) {
      return {
        ok: false,
        produtos,
        erro: 'O CRM respondeu, mas é de uma versão antiga (sem vendas/clientes). Atualize o servidor.js.',
      }
    }
    return { ok: false, produtos, erro: e instanceof Error ? e.message : 'Falha ao validar o código.' }
  }
}
