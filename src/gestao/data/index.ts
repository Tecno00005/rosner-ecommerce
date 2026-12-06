import { EVENTO_GESTAO_ALTERADA, recarregarCatalogo } from '@/catalog/loader'
import { chaveConexao, lerConexao, type Conexao } from './conexao'
import { criarCrmSource } from './crmSource'
import { criarLocalSource } from './localSource'
import { criarSupabaseSource } from './supabaseSource'
import type { GestaoDataSource } from './types'

export * from './types'
export {
  CHAVE_CONEXAO,
  chaveConexao,
  conexaoPadrao,
  lerConexao,
  salvarConexao,
  testarCrm,
  URL_CRM_PADRAO,
  type Conexao,
} from './conexao'
export { EVENTO_GESTAO_ALTERADA }
export { hostSupabase, supabaseConfigurado } from './supabaseConfig'
export { entrar, lerEstadoAuth, ouvirAuth, sair, type EstadoAuth } from './authGestao'

function criarFonte(conexao: Conexao): GestaoDataSource {
  switch (conexao.modo) {
    case 'crm':
      return criarCrmSource(conexao.url, conexao.token)
    case 'supabase':
      return criarSupabaseSource()
    default:
      return criarLocalSource()
  }
}

let memo: { chave: string; fonte: GestaoDataSource } | null = null

/** Fonte de dados para uma conexão específica (memoizada pela conexão). */
export function obterFontePara(conexao: Conexao): GestaoDataSource {
  const chave = chaveConexao(conexao)
  if (!memo || memo.chave !== chave) {
    memo = { chave, fonte: criarFonte(conexao) }
  }
  return memo.fonte
}

/** Fonte de dados ativa, conforme lerConexao(); memoiza por conexão. */
export function obterFonte(): GestaoDataSource {
  return obterFontePara(lerConexao())
}

/**
 * Após mutações (produto, venda, configuração…): recarrega o catálogo da vitrine e dispara
 * 'rosner:gestao-alterada' para quem estiver ouvindo (telas da gestão, outras partes do site).
 */
export function notificarAlteracao(): void {
  void recarregarCatalogo()
  window.dispatchEvent(
    new CustomEvent(EVENTO_GESTAO_ALTERADA, { detail: { recarregado: true } }),
  )
}
