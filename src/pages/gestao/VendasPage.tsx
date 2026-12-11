import { Ban, CircleDollarSign, Download, Eye, Plus, Repeat, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FiltroPeriodo, usePeriodoNaUrl } from '@/components/gestao/charts'
import {
  Botao,
  Card,
  ConfirmModal,
  EmptyState,
  ErroBox,
  formatBRL,
  Modal,
  PageHeader,
  Spinner,
  StatusBadge,
} from '@/components/gestao/ui'
import { useToast } from '@/context/ToastContext'
import { filtrarVendas, ordenarVendas, rotuloPeriodo, totaisVendas, vendasParaCSV } from '@/gestao/analytics'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import {
  CANAIS,
  formatarDataBR,
  formatarDataHoraBR,
  hojeISO,
  PAGAMENTOS,
  ROTULO_CANAL,
  ROTULO_PAGAMENTO,
} from '@/gestao/data/format'
import type { Canal, Pagamento, StatusVenda, Venda } from '@/gestao/data/types'

const POR_PAGINA = 50
const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const plural = (n: number, um: string, varios: string) => `${inteiro.format(n)} ${n === 1 ? um : varios}`
const qtdItens = (v: Venda) => v.itens.reduce((s, i) => s + i.quantidade, 0)
/** Valor ainda a receber (crediário ou ordem de pagamento de troca), já sem o crédito da troca. */
const aReceber = (v: Venda) => (v.status === 'concluida' && v.recebido === false ? Math.max(0, v.total - (v.creditoTroca ?? 0)) : 0)
const restaDevolver = (v: Venda) => v.itens.some((i) => i.quantidade > (i.qtdDevolvida ?? 0))
/** Formas aceitas ao receber uma ordem de pagamento em aberto (crediário não: exige data). */
const FORMAS_RECEBIMENTO: Pagamento[] = ['pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro']

/** Selos extras da venda: a receber, devolução, troca. */
function SelosVenda({ venda: v }: { venda: Venda }) {
  const devolvido = v.valorDevolvido ?? 0
  const tudoDevolvido = v.itens.length > 0 && v.itens.every((i) => (i.qtdDevolvida ?? 0) >= i.quantidade)
  return (
    <>
      {aReceber(v) > 0 && (
        <StatusBadge tom="alerta" title={v.recebimentoPrevisto ? `Recebimento programado: ${formatarDataBR(v.recebimentoPrevisto)}` : 'Ordem de pagamento em aberto'}>
          {v.recebimentoPrevisto ? `A receber ${formatarDataBR(v.recebimentoPrevisto)}` : 'Pagamento em aberto'}
        </StatusBadge>
      )}
      {devolvido > 0 && v.status === 'concluida' && (
        <StatusBadge tom="neutro">{tudoDevolvido ? 'Devolvida' : `Devolvido ${formatBRL(devolvido)}`}</StatusBadge>
      )}
      {v.trocaOrigemId && <StatusBadge tom="info">Troca da {v.trocaOrigemId}</StatusBadge>}
    </>
  )
}

/** Baixa um texto como arquivo (Blob + URL temporária, revogada em seguida). */
function baixarArquivo(nome: string, conteudo: string, tipo: string) {
  const blob = new Blob([conteudo], { type: tipo })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // dá tempo ao navegador de iniciar o download antes de liberar a memória
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export default function VendasPage() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const [params, setParams] = useSearchParams()
  const { opcao, periodo, de, ate, definir } = usePeriodoNaUrl('tudo')

  const statusParam = params.get('status') ?? ''
  const status = statusParam === 'concluida' || statusParam === 'cancelada' ? (statusParam as StatusVenda) : ''
  const canalParam = params.get('canal') ?? ''
  const canal = (CANAIS as string[]).includes(canalParam) ? (canalParam as Canal) : ''
  const pagParam = params.get('pagamento') ?? ''
  const pagamento = (PAGAMENTOS as string[]).includes(pagParam) ? (pagParam as Pagamento) : ''
  const busca = params.get('q') ?? ''
  const vendaAberta = params.get('venda')

  const definirParam = (chave: string, valor: string) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual)
        if (valor) p.set(chave, valor)
        else p.delete(chave)
        return p
      },
      { replace: chave !== 'venda' },
    )

  const limparFiltros = () =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual)
        for (const k of ['status', 'canal', 'pagamento', 'q', 'periodo', 'de', 'ate']) p.delete(k)
        return p
      },
      { replace: true },
    )

  const { dados, erro, carregando, recarregar } = useDadosGestao((f) => f.listarVendas())
  const vendas = useMemo(() => ordenarVendas(dados ?? []), [dados])

  const filtradas = useMemo(
    () => filtrarVendas(vendas, { periodo, status, canal, pagamento, busca }),
    [vendas, periodo, status, canal, pagamento, busca],
  )
  const totais = useMemo(() => totaisVendas(filtradas), [filtradas])

  const [limite, setLimite] = useState(POR_PAGINA)
  const chaveFiltro = `${opcao}|${de}|${ate}|${status}|${canal}|${pagamento}|${busca}`
  const [filtroAnterior, setFiltroAnterior] = useState(chaveFiltro)
  if (filtroAnterior !== chaveFiltro) {
    // filtro mudou: volta para a primeira "página"
    setFiltroAnterior(chaveFiltro)
    setLimite(POR_PAGINA)
  }

  const temFiltro = !!(status || canal || pagamento || busca || opcao !== 'tudo')
  const selecionada = vendaAberta ? vendas.find((v) => v.id === vendaAberta) ?? null : null

  const [confirmando, setConfirmando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [erroCancelar, setErroCancelar] = useState<string | null>(null)
  const [formaRecebida, setFormaRecebida] = useState<Pagamento>('pix')
  const [recebendo, setRecebendo] = useState(false)
  const [erroReceber, setErroReceber] = useState<string | null>(null)

  async function marcarRecebido(v: Venda) {
    if (!fonte.marcarRecebido) return
    setRecebendo(true)
    setErroReceber(null)
    try {
      await fonte.marcarRecebido(v.id, v.pagamento === 'crediario' ? undefined : formaRecebida)
      alterou()
      show({ title: 'Recebimento registrado', message: `Venda ${v.id} · ${formatBRL(aReceber(v))} recebido.`, tone: 'success' })
    } catch (e) {
      setErroReceber(mensagemErro(e))
    } finally {
      setRecebendo(false)
    }
  }

  function exportarCSV() {
    if (!filtradas.length) return
    const sufixo = periodo ? `${periodo.de}_a_${periodo.ate}` : `ate_${hojeISO()}`
    baixarArquivo(`vendas-rosner-${sufixo}.csv`, '﻿' + vendasParaCSV(filtradas), 'text/csv;charset=utf-8')
    show({ title: 'CSV gerado', message: `${plural(filtradas.length, 'venda exportada', 'vendas exportadas')} (separador ";").` })
  }

  async function cancelar(v: Venda) {
    setCancelando(true)
    setErroCancelar(null)
    try {
      await fonte.cancelarVenda(v.id)
      alterou()
      setConfirmando(false)
      show({
        title: 'Venda cancelada',
        message: `Venda ${v.id} · ${formatBRL(v.total)} saiu das somas; o estoque baixado por ela foi devolvido.`,
      })
    } catch (e) {
      setErroCancelar(mensagemErro(e))
    } finally {
      setCancelando(false)
    }
  }

  const fecharDetalhe = () => {
    setConfirmando(false)
    setErroCancelar(null)
    definirParam('venda', '')
  }

  return (
    <>
      <PageHeader
        titulo="Vendas"
        subtitulo={
          fonte.modo === 'crm'
            ? 'Vendas registradas no CRM local (TXT), incluindo pedidos finalizados no site.'
            : fonte.modo === 'supabase'
              ? 'Vendas registradas no banco na nuvem, incluindo pedidos finalizados no site.'
              : 'Modo demonstração: vendas salvas apenas neste navegador.'
        }
        acoes={
          <>
            <Botao
              onClick={exportarCSV}
              disabled={!filtradas.length}
              icone={<Download size={15} aria-hidden />}
              title="Baixa as vendas do filtro atual em CSV (abre no Excel/Planilhas)"
            >
              Exportar CSV
            </Botao>
            <Botao variante="primario" to="/gestao/vendas/nova" icone={<Plus size={16} aria-hidden />}>
              Nova venda
            </Botao>
          </>
        }
      />

      {erro && <ErroBox mensagem={erro} onTentar={recarregar} />}
      {!dados && carregando && <Spinner rotulo="Carregando vendas…" />}

      {dados && (
        <div className={carregando ? 'gst-venda-lista is-atualizando' : 'gst-venda-lista'}>
          <div className="gst-dash-filtros" role="search" aria-label="Filtrar vendas">
            <FiltroPeriodo
              valor={opcao}
              de={de}
              ate={ate}
              onChange={definir}
              incluirTudo
              legenda={periodo ? rotuloPeriodo(periodo) : 'Todas as datas'}
            />
          </div>

          <ul className="gst-chips" aria-label="Totais do filtro">
            <li>
              <strong>{inteiro.format(totais.concluidas)}</strong> {totais.concluidas === 1 ? 'venda concluída' : 'vendas concluídas'}
            </li>
            <li>
              Faturamento <strong>{formatBRL(totais.faturamento)}</strong>
            </li>
            <li>
              Ticket médio <strong>{formatBRL(totais.ticketMedio)}</strong>
            </li>
            <li>
              <strong>{inteiro.format(totais.itens)}</strong> {totais.itens === 1 ? 'item' : 'itens'}
            </li>
            <li className={totais.canceladas ? 'is-alerta' : undefined}>
              <strong>{inteiro.format(totais.canceladas)}</strong> {totais.canceladas === 1 ? 'cancelada' : 'canceladas'}
              {totais.canceladas > 0 && ` (${formatBRL(totais.valorCancelado)}, fora das somas)`}
            </li>
          </ul>

          <Card semEspaco>
            <div className="gst-filters" role="search" aria-label="Buscar e filtrar vendas">
              <label className="gst-search">
                <Search size={15} aria-hidden />
                <span className="sr-only">Buscar por cliente, pedido ou produto</span>
                <input
                  type="search"
                  className="gst-input"
                  placeholder="Buscar por cliente, nº do pedido ou produto"
                  value={busca}
                  onChange={(e) => definirParam('q', e.target.value)}
                />
              </label>
              <label className="gst-filter">
                <span className="gst-filter__label">Status</span>
                <select className="gst-select" value={status} onChange={(e) => definirParam('status', e.target.value)}>
                  <option value="">Todos</option>
                  <option value="concluida">Concluídas</option>
                  <option value="cancelada">Canceladas</option>
                </select>
              </label>
              <label className="gst-filter">
                <span className="gst-filter__label">Canal</span>
                <select className="gst-select" value={canal} onChange={(e) => definirParam('canal', e.target.value)}>
                  <option value="">Todos</option>
                  {CANAIS.map((c) => (
                    <option key={c} value={c}>
                      {ROTULO_CANAL[c]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="gst-filter">
                <span className="gst-filter__label">Pagamento</span>
                <select className="gst-select" value={pagamento} onChange={(e) => definirParam('pagamento', e.target.value)}>
                  <option value="">Todos</option>
                  {PAGAMENTOS.map((p) => (
                    <option key={p} value={p}>
                      {ROTULO_PAGAMENTO[p]}
                    </option>
                  ))}
                </select>
              </label>
              {temFiltro && (
                <Botao variante="fantasma" tamanho="sm" onClick={limparFiltros}>
                  Limpar filtros
                </Botao>
              )}
            </div>

            <p className="gst-result-count" aria-live="polite">
              {filtradas.length === vendas.length
                ? plural(vendas.length, 'venda', 'vendas')
                : `${inteiro.format(filtradas.length)} de ${plural(vendas.length, 'venda', 'vendas')}`}
              {carregando && ' · atualizando…'}
            </p>

            {vendaAberta && dados && !selecionada && (
              <p className="gst-venda-aviso" role="status">
                A venda {vendaAberta} não foi encontrada (pode ter sido registrada em outra fonte de dados).{' '}
                <button type="button" className="gst-venda-linkbtn" onClick={() => definirParam('venda', '')}>
                  Dispensar
                </button>
              </p>
            )}

            {filtradas.length === 0 ? (
              <EmptyState
                titulo={vendas.length ? 'Nenhuma venda com esses filtros' : 'Nenhuma venda registrada'}
                texto={
                  vendas.length
                    ? 'Ajuste a busca, amplie o período ou limpe os filtros.'
                    : 'Registre a primeira venda da loja. Pedidos finalizados no site também aparecem aqui.'
                }
                acoes={
                  vendas.length ? (
                    <Botao variante="fantasma" tamanho="sm" onClick={limparFiltros}>
                      Limpar filtros
                    </Botao>
                  ) : (
                    <Botao variante="primario" to="/gestao/vendas/nova" icone={<Plus size={16} aria-hidden />}>
                      Lançar primeira venda
                    </Botao>
                  )
                }
              />
            ) : (
              <>
                <div className="gst-table-wrap">
                  <table className="gst-table gst-table--stack gst-venda-tabela">
                    <caption className="sr-only">Vendas do filtro atual, da mais recente para a mais antiga</caption>
                    <thead>
                      <tr>
                        <th scope="col">Data</th>
                        <th scope="col">Venda</th>
                        <th scope="col">Cliente</th>
                        <th scope="col">Canal · Pagamento</th>
                        <th scope="col" className="gst-num">
                          Itens
                        </th>
                        <th scope="col" className="gst-num">
                          Total
                        </th>
                        <th scope="col">Status</th>
                        <th scope="col" className="gst-actions-col">
                          <span className="sr-only">Ações</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtradas.slice(0, limite).map((v) => (
                        <tr key={v.id} className={v.status === 'cancelada' ? 'is-muted' : undefined}>
                          <td data-label="Data">{formatarDataBR(v.data)}</td>
                          <td data-label="Venda">
                            <code className="gst-venda-id">{v.id}</code>
                            {v.pedidoSite && <span className="gst-venda-pedido">Pedido {v.pedidoSite}</span>}
                          </td>
                          <td data-label="Cliente">
                            {v.clienteNome || <span className="gst-muted">Não identificado</span>}
                          </td>
                          <td data-label="Canal · Pagamento">
                            {ROTULO_CANAL[v.canal] ?? v.canal}
                            <span className="gst-venda-sub"> · {ROTULO_PAGAMENTO[v.pagamento] ?? v.pagamento}</span>
                          </td>
                          <td data-label="Itens" className="gst-num">
                            {inteiro.format(qtdItens(v))}
                          </td>
                          <td data-label="Total" className="gst-num">
                            <strong className={v.status === 'cancelada' ? 'gst-venda-riscado' : undefined}>
                              {formatBRL(v.total)}
                            </strong>
                          </td>
                          <td data-label="Status">
                            <span className="gst-venda-selos">
                              <StatusBadge status={v.status} />
                              <SelosVenda venda={v} />
                            </span>
                          </td>
                          <td className="gst-actions-col">
                            <div className="gst-row-actions">
                              <Botao
                                tamanho="sm"
                                variante="fantasma"
                                icone={<Eye size={15} aria-hidden />}
                                onClick={() => definirParam('venda', v.id)}
                                aria-label={`Ver detalhes da venda ${v.id}`}
                                title="Detalhes"
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filtradas.length > limite && (
                  <div className="gst-venda-mais">
                    <Botao onClick={() => setLimite((l) => l + POR_PAGINA)}>
                      Mostrar mais ({inteiro.format(filtradas.length - limite)} restantes)
                    </Botao>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      {/* ───────────── Detalhe da venda ───────────── */}
      <Modal
        aberto={!!selecionada}
        titulo={selecionada ? `Venda ${selecionada.id}` : 'Venda'}
        descricao={
          selecionada && (
            <>
              {formatarDataBR(selecionada.data)} · <StatusBadge status={selecionada.status} /> <SelosVenda venda={selecionada} />
            </>
          )
        }
        onFechar={fecharDetalhe}
        tamanho="lg"
        rodape={
          selecionada && (
            <>
              {selecionada.status === 'concluida' && fonte.registrarTrocaDevolucao && restaDevolver(selecionada) && (
                <Botao
                  icone={<Repeat size={15} aria-hidden />}
                  to={`/gestao/trocas?venda=${encodeURIComponent(selecionada.id)}`}
                >
                  Troca / devolução
                </Botao>
              )}
              {selecionada.status === 'concluida' && (
                <Botao
                  variante="perigo"
                  icone={<Ban size={15} aria-hidden />}
                  onClick={() => {
                    setErroCancelar(null)
                    setConfirmando(true)
                  }}
                >
                  Cancelar venda
                </Botao>
              )}
              <Botao variante="fantasma" onClick={fecharDetalhe}>
                Fechar
              </Botao>
            </>
          )
        }
      >
        {selecionada && <DetalheVenda venda={selecionada} />}
        {selecionada && aReceber(selecionada) > 0 && fonte.marcarRecebido && (
          <div className="gst-venda-receber">
            <p>
              <CircleDollarSign size={16} aria-hidden />{' '}
              <strong>{formatBRL(aReceber(selecionada))}</strong>{' '}
              {selecionada.pagamento === 'crediario'
                ? `a receber no crediário${selecionada.recebimentoPrevisto ? ` em ${formatarDataBR(selecionada.recebimentoPrevisto)}` : ''}.`
                : 'em aberto (diferença de troca).'}
            </p>
            <div className="gst-venda-receber__acoes">
              {selecionada.pagamento !== 'crediario' && (
                <label>
                  <span className="sr-only">Forma de pagamento recebida</span>
                  <select className="gst-select" value={formaRecebida} onChange={(e) => setFormaRecebida(e.target.value as Pagamento)}>
                    {FORMAS_RECEBIMENTO.map((p) => (
                      <option key={p} value={p}>
                        {ROTULO_PAGAMENTO[p]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Botao variante="primario" carregando={recebendo} onClick={() => marcarRecebido(selecionada)}>
                Marcar como recebido
              </Botao>
            </div>
            {erroReceber && (
              <p className="gst-venda-erro" role="alert">
                {erroReceber}
              </p>
            )}
          </div>
        )}
      </Modal>

      <ConfirmModal
        aberto={confirmando && !!selecionada}
        titulo="Cancelar esta venda?"
        perigo
        rotuloConfirmar="Cancelar venda"
        ocupado={cancelando}
        onFechar={() => {
          setConfirmando(false)
          setErroCancelar(null)
        }}
        onConfirmar={() => selecionada && cancelar(selecionada)}
        mensagem={
          selecionada && (
            <>
              <p>
                Venda <strong>{selecionada.id}</strong> de {formatarDataBR(selecionada.data)} ·{' '}
                <strong>{formatBRL(selecionada.total)}</strong>
                {selecionada.clienteNome ? ` · ${selecionada.clienteNome}` : ''}.
              </p>
              <p>
                {fonte.modo === 'crm'
                  ? 'O estoque dos produtos do CRM volta para o cadastro. Itens avulsos (produtos de exemplo) não movimentam estoque.'
                  : fonte.modo === 'supabase'
                    ? 'O estoque dos produtos cadastrados volta para o banco na nuvem. Itens avulsos (produtos de exemplo) não movimentam estoque.'
                    : 'O estoque baixado por esta venda volta para os produtos (dados de exemplo não baixaram estoque).'}
              </p>
              <p className="gst-muted">
                O cancelamento não pode ser desfeito: a venda continua no histórico como cancelada e sai das somas.
              </p>
              {erroCancelar && (
                <p className="gst-venda-erro" role="alert">
                  {erroCancelar}
                </p>
              )}
            </>
          )
        }
      />
    </>
  )
}

function DetalheVenda({ venda: v }: { venda: Venda }) {
  return (
    <div className="gst-venda-detalhe">
      <dl className="gst-venda-info">
        <div>
          <dt>Cliente</dt>
          <dd>{v.clienteNome || 'Não identificado'}</dd>
        </div>
        <div>
          <dt>Canal</dt>
          <dd>{ROTULO_CANAL[v.canal] ?? v.canal}</dd>
        </div>
        <div>
          <dt>Pagamento</dt>
          <dd>
            {v.trocaOrigemId && v.recebido === false && v.pagamento === 'outro'
              ? 'A definir (em aberto)'
              : (ROTULO_PAGAMENTO[v.pagamento] ?? v.pagamento)}
          </dd>
        </div>
        {v.recebimentoPrevisto && (
          <div>
            <dt>Recebimento programado</dt>
            <dd>
              {formatarDataBR(v.recebimentoPrevisto)}
              {v.recebido === false ? ' · a receber' : ' · recebido'}
            </dd>
          </div>
        )}
        {v.trocaOrigemId && (
          <div>
            <dt>Origem</dt>
            <dd>Troca da venda {v.trocaOrigemId}</dd>
          </div>
        )}
        {v.pedidoSite && (
          <div>
            <dt>Pedido do site</dt>
            <dd>
              <code>{v.pedidoSite}</code>
            </dd>
          </div>
        )}
        <div>
          <dt>Registrada em</dt>
          <dd>{formatarDataHoraBR(v.criadoEm)}</dd>
        </div>
        {v.atualizadoEm && v.atualizadoEm !== v.criadoEm && (
          <div>
            <dt>Atualizada em</dt>
            <dd>{formatarDataHoraBR(v.atualizadoEm)}</dd>
          </div>
        )}
        {v.observacao && (
          <div className="gst-venda-info__largo">
            <dt>Observação</dt>
            <dd>{v.observacao}</dd>
          </div>
        )}
      </dl>

      <div className="gst-table-wrap">
        <table className="gst-table gst-venda-itens">
          <caption className="sr-only">Itens da venda</caption>
          <thead>
            <tr>
              <th scope="col">Produto</th>
              <th scope="col">Variação</th>
              <th scope="col" className="gst-num">
                Qtd.
              </th>
              <th scope="col" className="gst-num">
                Unitário
              </th>
              <th scope="col" className="gst-num">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {v.itens.map((i, idx) => (
              <tr key={`${i.produtoId}-${idx}`}>
                <td>
                  <span className="gst-venda-item-nome">{i.produtoNome}</span>
                  <span className="gst-venda-sub">
                    <code>{i.produtoId}</code>
                    {i.categoria && ` · ${i.categoria}`}
                  </span>
                </td>
                <td>{[i.tamanho, i.cor].filter(Boolean).join(' · ') || '-'}</td>
                <td className="gst-num">
                  {inteiro.format(i.quantidade)}
                  {(i.qtdDevolvida ?? 0) > 0 && <span className="gst-venda-sub"> ({inteiro.format(i.qtdDevolvida ?? 0)} devolvido)</span>}
                </td>
                <td className="gst-num">{formatBRL(i.precoUnitario)}</td>
                <td className="gst-num">{formatBRL(i.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="gst-venda-totais">
        <div>
          <dt>Subtotal</dt>
          <dd>{formatBRL(v.subtotal)}</dd>
        </div>
        {v.desconto > 0 && (
          <div>
            <dt>{v.cupom ? `Desconto · cupom ${v.cupom}` : 'Desconto'}</dt>
            <dd>− {formatBRL(v.desconto)}</dd>
          </div>
        )}
        <div>
          <dt>Frete</dt>
          <dd>{v.frete > 0 ? formatBRL(v.frete) : 'Grátis / sem frete'}</dd>
        </div>
        <div className="gst-venda-totais__total">
          <dt>Total</dt>
          <dd>{formatBRL(v.total)}</dd>
        </div>
        {(v.creditoTroca ?? 0) > 0 && (
          <div>
            <dt>Pago com crédito da troca</dt>
            <dd>− {formatBRL(v.creditoTroca ?? 0)}</dd>
          </div>
        )}
        {(v.valorDevolvido ?? 0) > 0 && (
          <>
            <div>
              <dt>Devolvido (troca/devolução)</dt>
              <dd>− {formatBRL(v.valorDevolvido ?? 0)}</dd>
            </div>
            <div>
              <dt>Líquido no faturamento</dt>
              <dd>{formatBRL(Math.max(0, v.total - (v.valorDevolvido ?? 0)))}</dd>
            </div>
          </>
        )}
      </dl>
      {v.status === 'cancelada' && (
        <p className="gst-venda-aviso">Venda cancelada. Não entra no faturamento nem nos rankings.</p>
      )}
    </div>
  )
}
