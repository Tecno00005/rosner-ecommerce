import { Eye, ImageOff, Pencil, Plus, Power, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Botao,
  Card,
  ConfirmModal,
  EmptyState,
  ErroBox,
  formatBRL,
  PageHeader,
  Spinner,
  StatusBadge,
  type TomBadge,
} from '@/components/gestao/ui'
import { useToast } from '@/context/ToastContext'
import { sized } from '@/data/images'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { ROTULO_ORIGEM } from '@/gestao/data/format'
import type { OrigemProduto, ProdutoGestao } from '@/gestao/data/types'
import { normalizeText } from '@/utils/format'

const ESTOQUE_MINIMO_PADRAO = 5

const TOM_ORIGEM: Record<OrigemProduto, TomBadge> = {
  crm: 'ouro',
  publicado: 'info',
  demonstrativo: 'neutro',
  local: 'ouro',
  nuvem: 'ouro',
}

/** Miniatura com fallback (sem imagem ou imagem quebrada → monograma). */
function MiniaturaProduto({ produto, tamanho = 44 }: { produto: ProdutoGestao; tamanho?: number }) {
  const [falhou, setFalhou] = useState(false)
  const src = produto.imagens[0]
  return (
    <span className="gst-thumb" style={{ width: tamanho, height: tamanho }}>
      {src && !falhou ? (
        <img src={sized(src, tamanho * 2, 70)} alt="" loading="lazy" decoding="async" onError={() => setFalhou(true)} />
      ) : (
        <ImageOff size={16} aria-hidden />
      )}
    </span>
  )
}

function situacaoEstoque(estoque: number, minimo: number): { tom: TomBadge; texto: string } | null {
  if (estoque <= 0) return { tom: 'perigo', texto: 'Esgotado' }
  if (estoque <= minimo) return { tom: 'alerta', texto: 'Estoque baixo' }
  return null
}

type Confirmacao = { tipo: 'excluir'; produto: ProdutoGestao } | null

export default function ProdutosPage() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const { dados, erro, carregando, recarregar } = useDadosGestao(async (f) => {
    const [produtos, config] = await Promise.all([f.listarProdutos(), f.obterConfiguracoes().catch(() => null)])
    return { produtos, estoqueMinimo: config?.estoqueMinimo ?? ESTOQUE_MINIMO_PADRAO }
  })

  const [params, setParams] = useSearchParams()
  const busca = params.get('q') ?? ''
  const categoria = params.get('categoria') ?? ''
  const status = params.get('status') ?? ''
  const origem = params.get('origem') ?? ''
  const estoque = params.get('estoque') ?? ''

  const definir = (chave: string, valor: string) => {
    const p = new URLSearchParams(params)
    if (valor) p.set(chave, valor)
    else p.delete(chave)
    setParams(p, { replace: true })
  }

  const [ocupado, setOcupado] = useState<string | null>(null)
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null)

  const produtos = useMemo(() => dados?.produtos ?? [], [dados])
  const minimo = dados?.estoqueMinimo ?? ESTOQUE_MINIMO_PADRAO

  const categorias = useMemo(
    () => Array.from(new Set(produtos.map((p) => p.categoria))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [produtos],
  )
  const origens = useMemo(() => Array.from(new Set(produtos.map((p) => p.origem))), [produtos])

  const resumo = useMemo(
    () => ({
      total: produtos.length,
      ativos: produtos.filter((p) => p.ativo).length,
      baixo: produtos.filter((p) => p.estoque > 0 && p.estoque <= minimo).length,
      esgotados: produtos.filter((p) => p.estoque <= 0).length,
    }),
    [produtos, minimo],
  )

  const filtrados = useMemo(() => {
    const termo = normalizeText(busca)
    return produtos.filter((p) => {
      if (termo && !normalizeText(`${p.nome} ${p.id} ${p.marca}`).includes(termo)) return false
      if (categoria && p.categoria !== categoria) return false
      if (status === 'ativos' && !p.ativo) return false
      if (status === 'inativos' && p.ativo) return false
      if (origem && p.origem !== origem) return false
      if (estoque === 'baixo' && !(p.estoque <= minimo)) return false
      if (estoque === 'esgotado' && p.estoque > 0) return false
      return true
    })
  }, [produtos, busca, categoria, status, origem, estoque, minimo])

  const temFiltro = !!(busca || categoria || status || origem || estoque)

  async function alternarAtivo(p: ProdutoGestao) {
    setOcupado(p.id)
    try {
      await fonte.atualizarProduto(p.id, { ativo: !p.ativo })
      alterou()
      show({
        title: p.ativo ? 'Produto desativado' : 'Produto ativado',
        message: p.ativo ? `${p.nome} não aparece mais na vitrine.` : `${p.nome} voltou para a vitrine.`,
      })
    } catch (e) {
      show({ title: 'Não foi possível alterar o produto', message: mensagemErro(e), tone: 'error' })
    } finally {
      setOcupado(null)
    }
  }

  async function excluir(p: ProdutoGestao) {
    setOcupado(p.id)
    try {
      await fonte.excluirProduto(p.id)
      alterou()
      setConfirmacao(null)
      show({ title: 'Produto excluído', message: p.nome })
    } catch (e) {
      show({ title: 'Não foi possível excluir', message: mensagemErro(e), tone: 'error' })
    } finally {
      setOcupado(null)
    }
  }

  return (
    <>
      <PageHeader
        titulo="Produtos e estoque"
        subtitulo={
          fonte.modo === 'crm'
            ? 'Cadastro do CRM local. Produtos inativos não aparecem na vitrine.'
            : fonte.modo === 'supabase'
              ? 'Cadastro do banco na nuvem. Produtos inativos não aparecem na vitrine.'
              : 'Modo demonstração: alterações ficam salvas apenas neste navegador.'
        }
        acoes={
          <Botao variante="primario" to="/gestao/produtos/novo" icone={<Plus size={16} aria-hidden />}>
            Novo produto
          </Botao>
        }
      />

      {erro && <ErroBox mensagem={erro} onTentar={recarregar} />}
      {!dados && carregando && <Spinner rotulo="Carregando produtos…" />}

      {dados && (
        <>
          <ul className="gst-chips" aria-label="Resumo do catálogo">
            <li>
              <strong>{resumo.total}</strong> produtos
            </li>
            <li>
              <strong>{resumo.ativos}</strong> ativos
            </li>
            <li className={resumo.baixo ? 'is-alerta' : undefined}>
              <strong>{resumo.baixo}</strong> com estoque baixo (≤ {minimo})
            </li>
            <li className={resumo.esgotados ? 'is-perigo' : undefined}>
              <strong>{resumo.esgotados}</strong> esgotados
            </li>
          </ul>

          <Card semEspaco>
            <div className="gst-filters" role="search" aria-label="Filtrar produtos">
              <label className="gst-search">
                <Search size={15} aria-hidden />
                <span className="sr-only">Buscar por nome, ID ou marca</span>
                <input
                  type="search"
                  className="gst-input"
                  placeholder="Buscar por nome, ID ou marca"
                  value={busca}
                  onChange={(e) => definir('q', e.target.value)}
                />
              </label>
              <label className="gst-filter">
                <span className="gst-filter__label">Categoria</span>
                <select className="gst-select" value={categoria} onChange={(e) => definir('categoria', e.target.value)}>
                  <option value="">Todas</option>
                  {categorias.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="gst-filter">
                <span className="gst-filter__label">Status</span>
                <select className="gst-select" value={status} onChange={(e) => definir('status', e.target.value)}>
                  <option value="">Todos</option>
                  <option value="ativos">Ativos</option>
                  <option value="inativos">Inativos</option>
                </select>
              </label>
              <label className="gst-filter">
                <span className="gst-filter__label">Origem</span>
                <select className="gst-select" value={origem} onChange={(e) => definir('origem', e.target.value)}>
                  <option value="">Todas</option>
                  {origens.map((o) => (
                    <option key={o} value={o}>
                      {ROTULO_ORIGEM[o]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="gst-filter">
                <span className="gst-filter__label">Estoque</span>
                <select className="gst-select" value={estoque} onChange={(e) => definir('estoque', e.target.value)}>
                  <option value="">Todos</option>
                  <option value="baixo">Baixo (≤ {minimo})</option>
                  <option value="esgotado">Esgotados</option>
                </select>
              </label>
              {temFiltro && (
                <Botao variante="fantasma" tamanho="sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                  Limpar filtros
                </Botao>
              )}
            </div>

            <p className="gst-result-count" aria-live="polite">
              {filtrados.length === produtos.length
                ? `${produtos.length} produto${produtos.length === 1 ? '' : 's'}`
                : `${filtrados.length} de ${produtos.length} produtos`}
              {carregando && ' · atualizando…'}
            </p>

            {filtrados.length === 0 ? (
              <EmptyState
                titulo={produtos.length ? 'Nenhum produto com esses filtros' : 'Nenhum produto cadastrado'}
                texto={produtos.length ? 'Ajuste a busca ou limpe os filtros.' : 'Cadastre o primeiro produto da loja.'}
                acoes={
                  produtos.length ? undefined : (
                    <Botao variante="primario" to="/gestao/produtos/novo" icone={<Plus size={16} aria-hidden />}>
                      Novo produto
                    </Botao>
                  )
                }
              />
            ) : (
              <div className="gst-table-wrap">
                <table className="gst-table gst-table--stack">
                  <caption className="sr-only">Produtos</caption>
                  <thead>
                    <tr>
                      <th scope="col">Produto</th>
                      <th scope="col">Categoria</th>
                      <th scope="col">Origem</th>
                      <th scope="col" className="gst-num">
                        Preço
                      </th>
                      <th scope="col" className="gst-num">
                        Estoque
                      </th>
                      <th scope="col">Status</th>
                      <th scope="col" className="gst-actions-col">
                        <span className="sr-only">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((p) => {
                      const alerta = situacaoEstoque(p.estoque, minimo)
                      const rotaEditar = `/gestao/produtos/${encodeURIComponent(p.id)}`
                      return (
                        <tr key={p.id} className={p.ativo ? undefined : 'is-muted'}>
                          <td data-label="Produto">
                            <div className="gst-prod">
                              <MiniaturaProduto produto={p} />
                              <div className="gst-prod__text">
                                <Link to={rotaEditar} className="gst-prod__name">
                                  {p.nome}
                                </Link>
                                <span className="gst-prod__meta">
                                  <code>{p.id}</code> · {p.marca}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td data-label="Categoria">
                            <span>
                              {p.categoria}
                              {p.subcategoria && <span className="gst-sub"> / {p.subcategoria}</span>}
                            </span>
                          </td>
                          <td data-label="Origem">
                            <StatusBadge tom={TOM_ORIGEM[p.origem]}>{ROTULO_ORIGEM[p.origem]}</StatusBadge>
                          </td>
                          <td data-label="Preço" className="gst-num">
                            {p.precoPromo != null && p.precoPromo < p.preco ? (
                              <span>
                                <s className="gst-old-price">
                                  <span className="sr-only">De </span>
                                  {formatBRL(p.preco)}
                                </s>
                                <strong className="gst-promo-price">
                                  <span className="sr-only">por </span>
                                  {formatBRL(p.precoPromo)}
                                </strong>
                              </span>
                            ) : (
                              <span>{formatBRL(p.preco)}</span>
                            )}
                          </td>
                          <td data-label="Estoque" className="gst-num">
                            <span className="gst-stock">
                              {p.estoque}
                              {alerta && <StatusBadge tom={alerta.tom}>{alerta.texto}</StatusBadge>}
                            </span>
                          </td>
                          <td data-label="Status">
                            <StatusBadge tom={p.ativo ? 'ok' : 'neutro'}>{p.ativo ? 'Ativo' : 'Inativo'}</StatusBadge>
                          </td>
                          <td className="gst-actions-col">
                            <div className="gst-row-actions">
                              {p.editavel ? (
                                <>
                                  <Botao
                                    tamanho="sm"
                                    variante="fantasma"
                                    to={rotaEditar}
                                    icone={<Pencil size={15} aria-hidden />}
                                    aria-label={`Editar ${p.nome}`}
                                    title="Editar"
                                  />
                                  <Botao
                                    tamanho="sm"
                                    variante="fantasma"
                                    icone={<Power size={15} aria-hidden />}
                                    onClick={() => alternarAtivo(p)}
                                    carregando={ocupado === p.id}
                                    aria-label={p.ativo ? `Desativar ${p.nome}` : `Ativar ${p.nome}`}
                                    title={p.ativo ? 'Desativar (sai da vitrine)' : 'Ativar (volta à vitrine)'}
                                  />
                                  <Botao
                                    tamanho="sm"
                                    variante="fantasma"
                                    className="gst-btn--perigo-hover"
                                    icone={<Trash2 size={15} aria-hidden />}
                                    onClick={() => setConfirmacao({ tipo: 'excluir', produto: p })}
                                    disabled={ocupado === p.id}
                                    aria-label={`Excluir ${p.nome}`}
                                    title="Excluir"
                                  />
                                </>
                              ) : (
                                <Botao
                                  tamanho="sm"
                                  variante="fantasma"
                                  to={rotaEditar}
                                  icone={<Eye size={15} aria-hidden />}
                                  aria-label={`Ver ${p.nome} (somente leitura)`}
                                  title="Ver (somente leitura)"
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      <ConfirmModal
        aberto={confirmacao?.tipo === 'excluir'}
        titulo="Excluir produto?"
        perigo
        rotuloConfirmar="Excluir"
        ocupado={!!confirmacao && ocupado === confirmacao.produto.id}
        onFechar={() => setConfirmacao(null)}
        onConfirmar={() => confirmacao && excluir(confirmacao.produto)}
        mensagem={
          confirmacao && (
            <>
              <p>
                <strong>{confirmacao.produto.nome}</strong> será removido do cadastro e da vitrine.
              </p>
              <p>
                {fonte.modo === 'crm'
                  ? 'As imagens do produto também são apagadas do CRM. Esta ação não pode ser desfeita. As vendas já registradas mantêm o nome do produto no histórico.'
                  : fonte.modo === 'supabase'
                    ? 'As imagens do produto também são apagadas do banco na nuvem. Esta ação não pode ser desfeita. As vendas já registradas mantêm o nome do produto no histórico.'
                    : confirmacao.produto.origem === 'local'
                    ? 'O produto foi criado neste navegador e será apagado dele.'
                    : 'No modo demonstração o produto é apenas ocultado neste navegador; "Apagar dados locais" em Configurações o traz de volta.'}
              </p>
              <p className="gst-muted">Se quiser só tirar da vitrine, prefira desativar.</p>
            </>
          )
        }
      />
    </>
  )
}
