import type { SupabaseClient } from '@supabase/supabase-js'
import { CONFIG_SUPABASE, supabaseConfigurado } from './supabaseConfig'
import { MENSAGEM_NUVEM_NAO_CONFIGURADA, MENSAGEM_SEM_CONEXAO_NUVEM } from './supabaseRest'
import { ErroGestao } from './types'

/**
 * Cliente @supabase/supabase-js da GESTÃO (login, tabelas protegidas, Storage).
 * A biblioteca é carregada sob demanda (import dinâmico): ela não entra no bundle da vitrine.
 * Este é o ÚNICO arquivo que importa a biblioteca em tempo de execução.
 */

let promessa: Promise<SupabaseClient> | null = null

/** Cliente único (singleton). Lança ErroGestao quando o Supabase não está configurado neste build. */
export async function obterCliente(): Promise<SupabaseClient> {
  if (!supabaseConfigurado || !CONFIG_SUPABASE) {
    throw new ErroGestao(MENSAGEM_NUVEM_NAO_CONFIGURADA, 0)
  }
  const { url, chave } = CONFIG_SUPABASE
  if (!promessa) {
    promessa = import('@supabase/supabase-js').then(
      ({ createClient }) =>
        createClient(url, chave, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            storageKey: 'rosner:supabase:auth',
            detectSessionInUrl: false,
          },
        }),
      (e: unknown) => {
        // arquivo da biblioteca não carregou (rede/deploy novo): permite tentar de novo depois
        promessa = null
        console.warn('[ROSNER] Falha ao carregar a biblioteca do Supabase.', e)
        throw new ErroGestao('Não foi possível carregar o acesso ao banco na nuvem. Recarregue a página.', 0)
      },
    )
  }
  return promessa
}

/* ───────────── Tradução de erros (PostgREST, Storage, rede) ───────────── */

export const MENSAGEM_SESSAO_NUVEM =
  'Sua sessão expirou ou não tem permissão de administrador. Entre novamente.'

/** Mensagens amigáveis por nome de restrição (ver supabase/migrations/20261206000000_schema_inicial.sql). */
const MENSAGEM_RESTRICAO: Record<string, [string, number]> = {
  // únicas (23505)
  clientes_email_unq: ['Já existe um cliente com este e-mail.', 409],
  subcategorias_nome_unq: ['Essa subcategoria já existe.', 409],
  categorias_nome_unq: ['Essa categoria já existe.', 409],
  categorias_slug_unq: ['Essa categoria já existe.', 409],
  produtos_slug_unq: ['Já existe um produto com o mesmo endereço (slug). Altere o nome do produto.', 409],
  produto_imagens_caminho_unq: ['Esta imagem já foi enviada. Tente novamente.', 409],
  vendas_pedido_site_unq: ['Este pedido do site já foi registrado.', 409],
  // checagens (23514)
  categorias_nome_ck: ['Nome de categoria inválido (até 40 caracteres, sem vírgula, dois-pontos ou barra vertical).', 400],
  categorias_slug_ck: ['Identificador de categoria inválido.', 400],
  subcategorias_nome_ck: ['Nome de subcategoria inválido (até 40 caracteres, sem vírgula, dois-pontos ou barra vertical).', 400],
  produtos_nome_ck: ['Informe o nome do produto (até 120 caracteres).', 400],
  produtos_marca_ck: ['Marca: máximo de 60 caracteres.', 400],
  produtos_descricao_ck: ['Descrição: máximo de 1000 caracteres.', 400],
  produtos_preco_ck: ['Preço inválido.', 400],
  produtos_promo_ck: ['Preço promocional inválido.', 400],
  produtos_estoque_ck: ['Estoque inválido (use número inteiro).', 400],
  produtos_genero_ck: ['Gênero inválido (use masculino, feminino ou unissex).', 400],
  produtos_tamanhos_ck: ['Tamanhos: máximo de 30 itens.', 400],
  produtos_cores_ck: ['Cores: máximo de 30 itens.', 400],
  produtos_slug_ck: ['Não foi possível gerar o endereço do produto a partir do nome. Altere o nome.', 400],
  produto_imagens_caminho_ck: ['Nome de arquivo de imagem inválido.', 400],
  produto_imagens_pasta_ck: ['Nome de arquivo de imagem inválido.', 400],
  produto_imagens_ordem_ck: ['Ordem de imagem inválida.', 400],
  clientes_nome_ck: ['Informe o nome do cliente.', 400],
  clientes_email_ck: ['E-mail inválido.', 400],
  clientes_telefone_ck: ['Telefone: máximo de 30 caracteres.', 400],
  clientes_cidade_ck: ['Cidade: máximo de 60 caracteres.', 400],
  clientes_uf_ck: ['UF inválida (use 2 letras, ex.: SP).', 400],
  clientes_observacao_ck: ['Observação: máximo de 300 caracteres.', 400],
  configuracoes_minimo_ck: ['Estoque mínimo inválido (use número inteiro de 0 a 9999).', 400],
  vendas_valores_ck: ['O desconto não pode ser maior que o subtotal.', 400],
  // chaves estrangeiras (23503 / 23001)
  vendas_cliente_id_fkey: ['Cliente possui vendas registradas.', 409],
  produtos_categoria_id_fkey: ['Categoria inválida.', 400],
  subcategorias_categoria_id_fkey: ['Categoria em uso: não pode ser removida.', 409],
  produtos_subcategoria_fk: ['Subcategoria inválida para esta categoria.', 400],
  produto_imagens_produto_id_fkey: ['Produto não encontrado.', 404],
}

const PADRAO_POR_CODIGO: Record<string, [string, number]> = {
  '23505': ['Já existe um registro com estes dados.', 409],
  '23514': ['Dados inválidos.', 400],
  '23503': ['Este registro está em uso e não pode ser alterado ou excluído.', 409],
  '23001': ['Este registro está em uso e não pode ser alterado ou excluído.', 409],
  '23502': ['Preencha os campos obrigatórios.', 400],
  '22P02': ['Valor inválido.', 400],
  '22003': ['Valor fora do limite permitido.', 400],
  '22001': ['Texto maior que o permitido.', 400],
}

const ehErroDeRede = (mensagem: string): boolean =>
  /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_network|aborted/i.test(
    mensagem,
  )

function campo(obj: Record<string, unknown>, k: string): string {
  const v = obj[k]
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : ''
}

/**
 * Converte qualquer erro do Supabase (PostgrestError, StorageError, falha de rede…) em ErroGestao
 * com mensagem em português pronta para a tela. `mensagens` permite sobrepor por código
 * (ex.: { '23503': ['Cliente possui vendas registradas.', 409] }).
 */
export function traduzirErroSupabase(
  e: unknown,
  mensagens: Record<string, [string, number]> = {},
): ErroGestao {
  if (e instanceof ErroGestao) return e
  if (e instanceof TypeError && ehErroDeRede(e.message || 'failed to fetch')) {
    return new ErroGestao(MENSAGEM_SEM_CONEXAO_NUVEM, 0)
  }
  if (e instanceof DOMException && e.name === 'AbortError') return new ErroGestao(MENSAGEM_SEM_CONEXAO_NUVEM, 0)

  const r = e && typeof e === 'object' ? (e as Record<string, unknown>) : {}
  const codigo = campo(r, 'code')
  const mensagem = campo(r, 'message') || (typeof e === 'string' ? e : '')
  const detalhes = `${mensagem} ${campo(r, 'details')}`
  const status = Number(r.status ?? r.statusCode) || 0

  // sobreposições do chamador
  if (codigo && mensagens[codigo]) return new ErroGestao(...mensagens[codigo])

  // mensagens escritas no banco: raise ... errcode = 'PT404' → HTTP 404
  const pt = /^PT(\d{3})$/.exec(codigo)
  if (pt) return new ErroGestao(mensagem || 'Erro no banco na nuvem.', Number(pt[1]))

  // permissão / sessão
  if (
    codigo === '42501' ||
    /^PGRST3\d\d$/.test(codigo) ||
    status === 401 ||
    /\bjwt\b|row-level security|permission denied/i.test(mensagem)
  ) {
    return new ErroGestao(MENSAGEM_SESSAO_NUVEM, 403)
  }

  // restrições do banco (nome da constraint vem na mensagem ou nos detalhes)
  if (/^23\d{3}$/.test(codigo)) {
    const restricao = /constraint "([^"]+)"/.exec(detalhes)?.[1] ?? ''
    const porNome = MENSAGEM_RESTRICAO[restricao]
    if (porNome) return new ErroGestao(...porNome)
    const padrao = PADRAO_POR_CODIGO[codigo]
    if (padrao) return new ErroGestao(...padrao)
  }
  if (PADRAO_POR_CODIGO[codigo]) return new ErroGestao(...PADRAO_POR_CODIGO[codigo])

  // registro único não encontrado (.single())
  if (codigo === 'PGRST116') return new ErroGestao('Registro não encontrado.', 404)

  // Storage
  if (r.__isStorageError || r.name === 'StorageApiError' || r.name === 'StorageUnknownError') {
    const sc = campo(r, 'statusCode')
    if (sc === '413' || status === 413 || /too large|maximum allowed size/i.test(mensagem)) {
      return new ErroGestao('Imagem maior que 15 MB.', 413)
    }
    if (sc === '415' || /mime type|invalid_mime/i.test(mensagem)) {
      return new ErroGestao('Formato de imagem não suportado (use JPG, PNG, WEBP ou GIF).', 415)
    }
    if (sc === '403' || status === 403 || /unauthorized|row-level security|access denied/i.test(mensagem)) {
      return new ErroGestao(MENSAGEM_SESSAO_NUVEM, 403)
    }
    if (sc === '409' || /already exists|duplicate/i.test(mensagem)) {
      return new ErroGestao('Esta imagem já foi enviada. Tente novamente.', 409)
    }
  }

  if (ehErroDeRede(mensagem)) return new ErroGestao(MENSAGEM_SEM_CONEXAO_NUVEM, 0)

  return new ErroGestao(`Erro no banco na nuvem: ${mensagem || 'falha desconhecida.'}`, status)
}
