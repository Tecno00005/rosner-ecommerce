import { obterCliente, traduzirErroSupabase } from './supabaseClient'
import { MENSAGEM_SEM_CONEXAO_NUVEM } from './supabaseRest'
import { ErroGestao } from './types'

/**
 * Login da Gestão no modo "banco na nuvem" (Supabase Auth, e-mail + senha).
 * A permissão de administrador vem do banco (RPC is_admin → perfis.admin), nunca do navegador.
 */

export interface EstadoAuth {
  sessao: boolean
  email: string | null
  admin: boolean
}

const SEM_SESSAO: EstadoAuth = { sessao: false, email: null, admin: false }

/** Pergunta ao banco se o usuário logado é administrador. */
async function consultarAdmin(): Promise<boolean> {
  const sb = await obterCliente()
  const { data, error } = await sb.rpc('is_admin')
  if (error) throw traduzirErroSupabase(error)
  return data === true
}

/**
 * Estado atual: sessão salva neste navegador (renovada automaticamente) e perfil de administrador.
 * Lança ErroGestao se não conseguir falar com o banco (ex.: sem internet) — a tela deve oferecer
 * "tentar de novo" em vez de concluir que a conta não é admin.
 */
export async function lerEstadoAuth(): Promise<EstadoAuth> {
  const sb = await obterCliente()
  const { data, error } = await sb.auth.getSession()
  if (error) {
    // renovação do token falhou por conexão (sem internet/projeto pausado): a sessão continua salva,
    // então NÃO é "sem sessão" — lança para a tela oferecer "tentar de novo"
    const r = error as { name?: string; status?: number; message?: string }
    if (r.name === 'AuthRetryableFetchError' || r.status === 0 || /failed to fetch|network|load failed/i.test(r.message ?? '')) {
      throw new ErroGestao(MENSAGEM_SEM_CONEXAO_NUVEM, 0)
    }
    return SEM_SESSAO
  }
  if (!data.session) return SEM_SESSAO
  const email = data.session.user?.email ?? null
  try {
    return { sessao: true, email, admin: await consultarAdmin() }
  } catch (e) {
    // token recusado pelo banco (expirado/revogado): trata como "sem sessão" para pedir login de novo
    if (e instanceof ErroGestao && e.status === 403) return SEM_SESSAO
    throw e
  }
}

function mensagemLogin(e: unknown): ErroGestao {
  const r = e && typeof e === 'object' ? (e as Record<string, unknown>) : {}
  const codigo = typeof r.code === 'string' ? r.code : ''
  const status = typeof r.status === 'number' ? r.status : 0
  const nome = typeof r.name === 'string' ? r.name : ''
  const msg = typeof r.message === 'string' ? r.message : ''

  if (codigo === 'invalid_credentials' || /invalid login credentials/i.test(msg)) {
    return new ErroGestao('E-mail ou senha incorretos.', 401)
  }
  if (codigo === 'email_not_confirmed' || /email not confirmed/i.test(msg)) {
    return new ErroGestao('Confirme o e-mail desta conta no painel do Supabase.', 400)
  }
  if (status === 429 || /rate_limit|too many/i.test(codigo + ' ' + msg)) {
    return new ErroGestao('Muitas tentativas. Aguarde alguns minutos.', 429)
  }
  if (nome === 'AuthRetryableFetchError' || r.status === 0 || /failed to fetch|network|load failed/i.test(msg)) {
    return new ErroGestao(MENSAGEM_SEM_CONEXAO_NUVEM, 0)
  }
  if (codigo === 'user_banned') return new ErroGestao('Esta conta está bloqueada.', 403)
  return new ErroGestao(msg ? `Não foi possível entrar: ${msg}` : 'Não foi possível entrar. Tente novamente.', status)
}

/** Entra com e-mail e senha. Lança ErroGestao com mensagem pronta para a tela. */
export async function entrar(email: string, senha: string): Promise<EstadoAuth> {
  const emailLimpo = String(email ?? '').trim().toLowerCase()
  if (!emailLimpo || !senha) throw new ErroGestao('Informe o e-mail e a senha.', 400)
  const sb = await obterCliente()
  let resultado: Awaited<ReturnType<typeof sb.auth.signInWithPassword>>
  try {
    resultado = await sb.auth.signInWithPassword({ email: emailLimpo, password: senha })
  } catch (e) {
    throw mensagemLogin(e)
  }
  const { data, error } = resultado
  if (error || !data.session) throw mensagemLogin(error ?? new Error(''))
  return {
    sessao: true,
    email: data.user?.email ?? data.session.user?.email ?? emailLimpo,
    admin: await consultarAdmin(),
  }
}

/** Sai desta conta neste navegador (a sessão local é apagada mesmo sem internet). */
export async function sair(): Promise<void> {
  const sb = await obterCliente()
  try {
    const { error } = await sb.auth.signOut({ scope: 'local' })
    if (error) console.warn('[ROSNER] Aviso ao sair do banco na nuvem:', error.message)
  } catch (e) {
    console.warn('[ROSNER] Aviso ao sair do banco na nuvem:', e)
  }
}

/**
 * Avisa quando o login muda (entrou, saiu, token renovado, outra aba…). O callback roda fora do
 * evento do Supabase (setTimeout) para não travar a biblioteca. Devolve a função de cancelar.
 */
export function ouvirAuth(cb: (evento: string) => void): () => void {
  let cancelado = false
  let cancelarAssinatura: (() => void) | null = null
  obterCliente().then(
    (sb) => {
      if (cancelado) return
      const { data } = sb.auth.onAuthStateChange((evento) => {
        window.setTimeout(() => {
          if (!cancelado) cb(evento)
        }, 0)
      })
      cancelarAssinatura = () => data.subscription.unsubscribe()
    },
    () => {
      /* Supabase não configurado/indisponível: nada a ouvir */
    },
  )
  return () => {
    cancelado = true
    cancelarAssinatura?.()
    cancelarAssinatura = null
  }
}
