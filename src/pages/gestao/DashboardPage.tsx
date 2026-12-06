import { AlertTriangle, PackageX, Plus, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  BarList,
  COR_CANAL,
  COR_PAGAMENTO,
  DonutChart,
  FiltroPeriodo,
  formatadorEixoBRL,
  formatadorEixoInteiro,
  LineAreaChart,
  Sparkline,
  usePeriodoNaUrl,
} from '@/components/gestao/charts'
import { Botao, Card, EmptyState, ErroBox, formatBRL, Kpi, PageHeader, Spinner, StatusBadge } from '@/components/gestao/ui'
import { useToast } from '@/context/ToastContext'
import {
  alertasEstoque,
  categoriasConhecidas,
  compararPeriodos,
  filtrarVendas,
  granularidadeAutomatica,
  ordenarVendas,
  periodoAnterior,
  porCanal,
  porPagamento,
  produtosSemVenda,
  rankingCategorias,
  rankingClientes,
  rankingProdutos,
  ROTULO_GRANULARIDADE,
  rotuloPeriodo,
  serieTemporal,
  type Kpis,
} from '@/gestao/analytics'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { CANAIS, formatarDataBR, ROTULO_CANAL } from '@/gestao/data/format'
import type { Canal } from '@/gestao/data/types'
import { cx } from '@/utils/format'

const ESTOQUE_MINIMO_PADRAO = 5
const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const fmtInt = (n: number) => inteiro.format(n)
const plural = (n: number, um: string, varios: string) => `${fmtInt(n)} ${n === 1 ? um : varios}`

type Metrica = 'faturamento' | 'vendas'

export default function DashboardPage() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const [params, setParams] = useSearchParams()
  const { opcao, periodo: periodoUrl, de, ate, definir } = usePeriodoNaUrl('30d')
  const [metrica, setMetrica] = useState<Metrica>('faturamento')
  const [rankingPor, setRankingPor] = useState<'receita' | 'quantidade'>('receita')
  const [gerando, setGerando] = useState(false)

  const canalParam = params.get('canal') ?? ''
  const canal: Canal | '' = (CANAIS as string[]).includes(canalParam) ? (canalParam as Canal) : ''
  const categoria = params.get('categoria') ?? ''

  const definirParam = (chave: string, valor: string) =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual)
        if (valor) p.set(chave, valor)
        else p.delete(chave)
        return p
      },
      { replace: true },
    )

  /** Limpa canal e categoria numa única navegação (mantém o período). */
  const limparFiltros = () =>
    setParams(
      (atual) => {
        const p = new URLSearchParams(atual)
        p.delete('canal')
        p.delete('categoria')
        return p
      },
      { replace: true },
    )

  const { dados, erro, carregando, recarregar } = useDadosGestao(async (f) => {
    const [vendas, produtos, config] = await Promise.all([
      f.listarVendas(),
      f.listarProdutos(),
      f.obterConfiguracoes().catch(() => null),
    ])
    return { vendas, produtos, estoqueMinimo: config?.estoqueMinimo ?? ESTOQUE_MINIMO_PADRAO }
  })

  // o dashboard não usa "tudo": sem período cai em 30 dias
  const periodo = periodoUrl ?? { de, ate }

  const analise = useMemo(() => {
    if (!dados) return null
    const { vendas, produtos, estoqueMinimo } = dados
    const filtro = { canal, categoria: categoria || undefined }
    const doPeriodo = filtrarVendas(vendas, { ...filtro, periodo })
    const granularidade = granularidadeAutomatica(periodo)
    // nos modos CRM e nuvem os demonstrativos não têm estoque controlado pelo cadastro
    const comEstoque =
      fonte.modo === 'crm' || fonte.modo === 'supabase'
        ? produtos.filter((p) => p.origem !== 'demonstrativo')
        : produtos
    return {
      comparacao: compararPeriodos(vendas, periodo, filtro),
      serie: serieTemporal(doPeriodo, periodo, granularidade, filtro.categoria),
      granularidade,
      // comparação entre categorias: recorta período e canal, mas não a categoria
      categorias: rankingCategorias(filtrarVendas(vendas, { canal, periodo })),
      produtos: rankingProdutos(doPeriodo, { categoria: filtro.categoria, por: rankingPor }),
      clientes: rankingClientes(doPeriodo, filtro.categoria),
      canais: porCanal(doPeriodo, filtro.categoria),
      pagamentos: porPagamento(doPeriodo, filtro.categoria),
      alertas: alertasEstoque(comEstoque, estoqueMinimo, filtro.categoria),
      semVenda: produtosSemVenda(comEstoque, doPeriodo, filtro.categoria),
      ultimas: ordenarVendas(doPeriodo).slice(0, 8),
      listaCategorias: categoriasConhecidas(produtos, vendas),
      estoqueMinimo,
      totalVendas: vendas.length,
    }
  }, [dados, canal, categoria, periodo.de, periodo.ate, rankingPor, fonte.modo]) // eslint-disable-line react-hooks/exhaustive-deps

  async function gerarExemplo() {
    if (!fonte.gerarDadosExemplo) return
    setGerando(true)
    try {
      const r = await fonte.gerarDadosExemplo()
      alterou()
      show({
        title: 'Dados de exemplo gerados',
        message: `${plural(r.vendas, 'venda', 'vendas')} e ${plural(r.clientes, 'cliente', 'clientes')} fictícios, só neste navegador.`,
        tone: 'success',
      })
    } catch (e) {
      show({ title: 'Não foi possível gerar os dados', message: mensagemErro(e), tone: 'error' })
    } finally {
      setGerando(false)
    }
  }

  const subtitulo =
    fonte.modo === 'crm'
      ? 'Vendas registradas no CRM local. Vendas canceladas ficam fora das somas.'
      : fonte.modo === 'supabase'
        ? 'Vendas registradas no banco na nuvem. Vendas canceladas ficam fora das somas.'
        : 'Modo demonstração: números calculados com os dados salvos neste navegador.'

  const acoes = (
    <Botao variante="primario" to="/gestao/vendas/nova" icone={<Plus size={16} aria-hidden />}>
      Nova venda
    </Botao>
  )

  if (!dados) {
    return (
      <>
        <PageHeader titulo="Dashboard" subtitulo={subtitulo} acoes={acoes} />
        {erro ? <ErroBox mensagem={erro} onTentar={recarregar} /> : <Spinner rotulo="Carregando indicadores…" />}
      </>
    )
  }

  const a = analise!

  // "Ver produtos" do estoque crítico: mesmos critérios de alertasEstoque (só ativos; no CRM e na
  // nuvem sem demonstrativos; categoria do filtro), para a lista bater com o número do card
  const filtroEstoque = new URLSearchParams({ estoque: 'baixo', status: 'ativos' })
  if (fonte.modo === 'crm') filtroEstoque.set('origem', 'crm')
  else if (fonte.modo === 'supabase') filtroEstoque.set('origem', 'nuvem')
  if (categoria) filtroEstoque.set('categoria', categoria)
  const linkEstoque = `/gestao/produtos?${filtroEstoque.toString()}`

  /* ───────────── Sem nenhuma venda registrada ───────────── */
  if (a.totalVendas === 0) {
    return (
      <>
        <PageHeader titulo="Dashboard" subtitulo={subtitulo} acoes={acoes} />
        {erro && <ErroBox mensagem={erro} onTentar={recarregar} />}
        <Card>
          <EmptyState
            icone={<Sparkles size={22} />}
            titulo="Nenhuma venda registrada ainda"
            texto={
              fonte.gerarDadosExemplo
                ? 'Lance a primeira venda para ver faturamento, ranking de produtos e clientes aqui. Para conhecer o painel antes, gere dados de exemplo (fictícios, salvos só neste navegador).'
                : 'Lance a primeira venda para ver faturamento, ranking de produtos e clientes aqui. Pedidos finalizados no site também aparecem automaticamente.'
            }
            acoes={
              <>
                <Botao variante="primario" to="/gestao/vendas/nova" icone={<Plus size={16} aria-hidden />}>
                  Lançar primeira venda
                </Botao>
                {fonte.gerarDadosExemplo && (
                  <Botao onClick={gerarExemplo} carregando={gerando} icone={<Sparkles size={15} aria-hidden />}>
                    Gerar dados de exemplo
                  </Botao>
                )}
              </>
            }
          />
        </Card>
        {a.alertas.length > 0 && <CardEstoque alertas={a.alertas} minimo={a.estoqueMinimo} link={linkEstoque} />}
      </>
    )
  }

  const { atual, base, delta } = a.comparacao
  const anterior = periodoAnterior(periodo)
  const comCategoria = !!categoria
  const temFiltro = !!(canal || categoria)
  const semVendasNoFiltro = atual.vendas === 0
  const serieFat = a.serie.map((p) => p.faturamento)
  const serieQtd = a.serie.map((p) => p.vendas)
  const serieItens = a.serie.map((p) => p.itens)
  const gran = ROTULO_GRANULARIDADE[a.granularidade]
  const rotuloSpark = (nome: string, valores: number[], fmt: (n: number) => string) =>
    valores.length
      ? `Tendência de ${nome} ${gran}: ${fmt(valores[0])} no início e ${fmt(valores[valores.length - 1])} no fim do período.`
      : `Sem dados de ${nome}.`

  const detalheBase = (k: keyof Kpis, fmt: (n: number) => string) =>
    delta[k] === null ? 'sem base no período anterior' : `vs. ${fmt(base[k])} antes`

  return (
    <div className={cx('gst-dash', carregando && 'is-atualizando')} aria-busy={carregando || undefined}>
      <PageHeader titulo="Dashboard" subtitulo={subtitulo} acoes={acoes} />
      {erro && <ErroBox mensagem={erro} onTentar={recarregar} />}

      {/* ───────────── Filtros: uma linha acima de tudo o que recortam ───────────── */}
      <div className="gst-dash-filtros" role="search" aria-label="Filtros do dashboard">
        <FiltroPeriodo
          valor={opcao === 'tudo' ? '30d' : opcao}
          de={de}
          ate={ate}
          onChange={definir}
          legenda={`${rotuloPeriodo(periodo)} · comparado a ${rotuloPeriodo(anterior)}`}
        />
        <div className="gst-dash-filtros__selects">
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
            <span className="gst-filter__label">Categoria</span>
            <select className="gst-select" value={categoria} onChange={(e) => definirParam('categoria', e.target.value)}>
              <option value="">Todas</option>
              {a.listaCategorias.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          {temFiltro && (
            <Botao
              variante="fantasma"
              tamanho="sm"
              onClick={limparFiltros}
            >
              Limpar filtros
            </Botao>
          )}
        </div>
      </div>

      {/* ───────────── KPIs ───────────── */}
      <section className="gst-dash-kpis" aria-label="Indicadores do período">
        <div className="gst-dash-kpi">
          <Kpi
            rotulo={comCategoria ? `Faturamento · ${categoria}` : 'Faturamento'}
            valor={formatBRL(atual.faturamento)}
            variacao={delta.faturamento}
            detalhe={detalheBase('faturamento', formatBRL)}
          />
          <Sparkline valores={serieFat} rotulo={rotuloSpark('faturamento', serieFat, formatBRL)} />
        </div>
        <div className="gst-dash-kpi">
          <Kpi rotulo="Vendas" valor={fmtInt(atual.vendas)} variacao={delta.vendas} detalhe={detalheBase('vendas', fmtInt)} />
          <Sparkline valores={serieQtd} rotulo={rotuloSpark('vendas', serieQtd, fmtInt)} />
        </div>
        <div className="gst-dash-kpi">
          <Kpi
            rotulo="Ticket médio"
            valor={formatBRL(atual.ticketMedio)}
            variacao={delta.ticketMedio}
            detalhe={detalheBase('ticketMedio', formatBRL)}
          />
        </div>
        <div className="gst-dash-kpi">
          <Kpi rotulo="Itens vendidos" valor={fmtInt(atual.itens)} variacao={delta.itens} detalhe={detalheBase('itens', fmtInt)} />
          <Sparkline valores={serieItens} rotulo={rotuloSpark('itens vendidos', serieItens, fmtInt)} />
        </div>
        <div className="gst-dash-kpi">
          <Kpi
            rotulo="Clientes únicos"
            valor={fmtInt(atual.clientesUnicos)}
            variacao={delta.clientesUnicos}
            detalhe={detalheBase('clientesUnicos', fmtInt)}
          />
        </div>
        <div className="gst-dash-kpi">
          {comCategoria ? (
            <Kpi rotulo="Desconto concedido" valor="—" detalhe="não se aplica ao filtrar por categoria" />
          ) : (
            <Kpi
              rotulo="Desconto concedido"
              valor={formatBRL(atual.desconto)}
              variacao={delta.desconto}
              inverterCor
              detalhe={detalheBase('desconto', formatBRL)}
            />
          )}
        </div>
      </section>
      {(atual.canceladas > 0 || comCategoria) && (
        <p className="gst-dash-nota">
          {atual.canceladas > 0 && (
            <>
              <AlertTriangle size={14} aria-hidden /> {plural(atual.canceladas, 'venda cancelada', 'vendas canceladas')} no
              período ({formatBRL(atual.valorCancelado)}), fora das somas.{' '}
              <Link
                to={`/gestao/vendas?periodo=personalizado&de=${periodo.de}&ate=${periodo.ate}&status=cancelada${canal ? `&canal=${canal}` : ''}`}
              >
                {/* a lista de vendas não filtra por categoria: avisa para o número não parecer errado */}
                {comCategoria ? 'Ver canceladas (todas as categorias)' : 'Ver canceladas'}
              </Link>
              {comCategoria && ' '}
            </>
          )}
          {comCategoria && `Com filtro de categoria, os valores somam só os itens de ${categoria} (sem frete e sem desconto).`}
        </p>
      )}

      {semVendasNoFiltro && (
        <Card>
          <EmptyState
            titulo="Nenhuma venda concluída neste recorte"
            texto={`Não há vendas concluídas em ${rotuloPeriodo(periodo)}${temFiltro ? ' com os filtros escolhidos' : ''}. Amplie o período ou limpe os filtros.`}
            acoes={
              <>
                {opcao !== '12m' && (
                  <Botao onClick={() => definir('12m', de, ate)} tamanho="sm">
                    Ver últimos 12 meses
                  </Botao>
                )}
                {temFiltro && (
                  <Botao
                    variante="fantasma"
                    tamanho="sm"
                    onClick={limparFiltros}
                  >
                    Limpar filtros
                  </Botao>
                )}
                <Botao variante="primario" tamanho="sm" to="/gestao/vendas/nova" icone={<Plus size={14} aria-hidden />}>
                  Lançar venda
                </Botao>
              </>
            }
          />
        </Card>
      )}

      {/* ───────────── Gráficos ───────────── */}
      <div className="gst-dash-grid">
        <Card
          className="gst-dash-span-12"
          titulo={metrica === 'faturamento' ? 'Faturamento no tempo' : 'Vendas no tempo'}
          subtitulo={`${rotuloPeriodo(periodo)} · ${gran}`}
          acoes={
            <div className="gst-dash-toggle" role="group" aria-label="Métrica do gráfico">
              <button
                type="button"
                className={cx('gst-dash-seg', metrica === 'faturamento' && 'is-ativo')}
                aria-pressed={metrica === 'faturamento'}
                onClick={() => setMetrica('faturamento')}
              >
                Faturamento
              </button>
              <button
                type="button"
                className={cx('gst-dash-seg', metrica === 'vendas' && 'is-ativo')}
                aria-pressed={metrica === 'vendas'}
                onClick={() => setMetrica('vendas')}
              >
                Nº de vendas
              </button>
            </div>
          }
        >
          <LineAreaChart
            nomeSerie={metrica === 'faturamento' ? 'Faturamento' : 'Vendas'}
            pontos={a.serie.map((p) => ({
              rotulo: p.rotulo,
              rotuloLongo: p.rotuloLongo,
              valor: metrica === 'faturamento' ? p.faturamento : p.vendas,
            }))}
            formatarValor={metrica === 'faturamento' ? formatBRL : (n) => plural(n, 'venda', 'vendas')}
            formatadorEixo={metrica === 'faturamento' ? formatadorEixoBRL : formatadorEixoInteiro}
            apenasInteiros={metrica === 'vendas'}
            altura={260}
          />
        </Card>

        <Card
          className="gst-dash-span-6"
          titulo="Receita por categoria"
          subtitulo={comCategoria ? 'Todas as categorias do período (ignora o filtro de categoria)' : 'Valor bruto dos itens vendidos'}
        >
          <BarList
            nomeSerie="Receita"
            formatarValor={formatBRL}
            itens={a.categorias.map((c) => ({
              chave: c.chave,
              rotulo: c.rotulo,
              valor: c.receita,
              detalhe: `${plural(c.quantidade, 'un.', 'un.')} · ${plural(c.vendas, 'venda', 'vendas')}`,
            }))}
          />
        </Card>

        <Card
          className="gst-dash-span-6"
          titulo="Produtos mais vendidos"
          subtitulo={rankingPor === 'receita' ? 'Por receita (valor bruto dos itens)' : 'Por unidades vendidas'}
          acoes={
            <div className="gst-dash-toggle" role="group" aria-label="Ordenar produtos por">
              <button
                type="button"
                className={cx('gst-dash-seg', rankingPor === 'receita' && 'is-ativo')}
                aria-pressed={rankingPor === 'receita'}
                onClick={() => setRankingPor('receita')}
              >
                Receita
              </button>
              <button
                type="button"
                className={cx('gst-dash-seg', rankingPor === 'quantidade' && 'is-ativo')}
                aria-pressed={rankingPor === 'quantidade'}
                onClick={() => setRankingPor('quantidade')}
              >
                Unidades
              </button>
            </div>
          }
        >
          <BarList
            nomeSerie={rankingPor === 'receita' ? 'Receita' : 'Unidades'}
            formatarValor={rankingPor === 'receita' ? formatBRL : (n) => plural(n, 'un.', 'un.')}
            itens={a.produtos.map((p) => ({
              chave: p.chave,
              rotulo: p.rotulo,
              valor: rankingPor === 'receita' ? p.receita : p.quantidade,
              detalhe:
                rankingPor === 'receita'
                  ? `${plural(p.quantidade, 'un.', 'un.')} · ${p.categoria || 'Sem categoria'}`
                  : `${formatBRL(p.receita)} · ${p.categoria || 'Sem categoria'}`,
              dica: `${plural(p.vendas, 'venda', 'vendas')} · ID ${p.chave}`,
            }))}
          />
        </Card>

        <Card className="gst-dash-span-4" titulo="Receita por canal">
          <DonutChart
            nomeSerie="Receita por canal"
            formatarValor={formatBRL}
            fatias={a.canais.map((c) => ({
              chave: c.chave,
              rotulo: c.rotulo,
              valor: c.receita,
              cor: COR_CANAL[c.chave],
              detalhe: plural(c.vendas, 'venda', 'vendas'),
            }))}
          />
        </Card>

        <Card className="gst-dash-span-4" titulo="Receita por pagamento">
          <DonutChart
            nomeSerie="Receita por forma de pagamento"
            formatarValor={formatBRL}
            fatias={a.pagamentos.map((p) => ({
              chave: p.chave,
              rotulo: p.rotulo,
              valor: p.receita,
              cor: COR_PAGAMENTO[p.chave],
              detalhe: plural(p.vendas, 'venda', 'vendas'),
            }))}
          />
        </Card>

        <CardEstoque alertas={a.alertas} minimo={a.estoqueMinimo} link={linkEstoque} className="gst-dash-span-4" />

        <Card
          className="gst-dash-span-6"
          titulo="Melhores clientes"
          subtitulo={
            a.clientes.naoIdentificado.compras > 0
              ? `${plural(a.clientes.naoIdentificado.compras, 'venda', 'vendas')} sem cliente identificado (${formatBRL(a.clientes.naoIdentificado.receita)}) não entram no ranking`
              : 'Por receita no período'
          }
        >
          <BarList
            nomeSerie="Receita"
            formatarValor={formatBRL}
            mostrarParticipacao={false}
            limite={6}
            itens={a.clientes.linhas.map((c) => ({
              chave: c.chave,
              rotulo: c.nome,
              valor: c.receita,
              detalhe: `${plural(c.compras, 'compra', 'compras')} · última em ${formatarDataBR(c.ultimaCompra)}`,
              dica: `Ticket médio ${formatBRL(c.ticketMedio)}`,
            }))}
            vazio={<p className="gst-chart-vazio">Nenhuma venda com cliente identificado no período.</p>}
          />
        </Card>

        <Card
          className="gst-dash-span-6"
          titulo="Últimas vendas"
          acoes={
            <Link className="gst-dash-link" to="/gestao/vendas">
              Ver todas
            </Link>
          }
          semEspaco
        >
          {a.ultimas.length === 0 ? (
            <p className="gst-chart-vazio gst-dash-pad">Nenhuma venda no período.</p>
          ) : (
            <div className="gst-table-wrap">
              <table className="gst-table gst-dash-tabela">
                <caption className="sr-only">Últimas vendas do período</caption>
                <thead>
                  <tr>
                    <th scope="col">Data</th>
                    <th scope="col">Cliente · Canal</th>
                    <th scope="col" className="gst-num">
                      Total
                    </th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {a.ultimas.map((v) => (
                    <tr key={v.id} className={v.status === 'cancelada' ? 'is-muted' : undefined}>
                      <td>
                        <Link to={`/gestao/vendas?venda=${encodeURIComponent(v.id)}`} aria-label={`Abrir venda ${v.id}`}>
                          {formatarDataBR(v.data)}
                        </Link>
                      </td>
                      <td className="gst-dash-cliente">
                        <span className="gst-dash-trunc">{v.clienteNome || 'Não identificado'}</span>
                        <span className="gst-dash-trunc gst-venda-sub">{ROTULO_CANAL[v.canal] ?? v.canal}</span>
                      </td>
                      <td className="gst-num">{formatBRL(v.total)}</td>
                      <td>
                        <StatusBadge status={v.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          className="gst-dash-span-12"
          titulo="Produtos ativos sem venda no período"
          subtitulo={
            a.semVenda.length
              ? `${plural(a.semVenda.length, 'produto', 'produtos')} parados — candidatos a destaque, promoção ou revisão`
              : 'Todos os produtos ativos tiveram pelo menos uma venda.'
          }
        >
          {a.semVenda.length > 0 ? (
            <>
              <ul className="gst-dash-parados">
                {a.semVenda.slice(0, 12).map((p) => (
                  <li key={p.id}>
                    <Link to={`/gestao/produtos/${encodeURIComponent(p.id)}`} className="gst-dash-trunc" title={p.nome}>
                      {p.nome}
                    </Link>
                    <span className="gst-dash-parados__meta">
                      {p.categoria} · {plural(p.estoque, 'un. em estoque', 'un. em estoque')}
                    </span>
                  </li>
                ))}
              </ul>
              {a.semVenda.length > 12 && (
                <p className="gst-chart-nota">E mais {fmtInt(a.semVenda.length - 12)}. Veja a lista completa em Produtos.</p>
              )}
            </>
          ) : (
            <p className="gst-chart-vazio">Nenhum produto parado neste recorte.</p>
          )}
        </Card>
      </div>
    </div>
  )
}

function CardEstoque({
  alertas,
  minimo,
  link,
  className,
}: {
  alertas: ReturnType<typeof alertasEstoque>
  minimo: number
  /** Lista de produtos com os MESMOS critérios do card (ativos, origem, categoria) */
  link: string
  className?: string
}) {
  const esgotados = alertas.filter((x) => x.nivel === 'esgotado').length
  return (
    <Card
      className={className}
      titulo="Estoque crítico"
      subtitulo={
        alertas.length
          ? `${plural(alertas.length, 'produto ativo', 'produtos ativos')} com estoque ≤ ${minimo}${esgotados ? ` · ${fmtInt(esgotados)} esgotado${esgotados === 1 ? '' : 's'}` : ''}`
          : `Nenhum produto ativo com estoque ≤ ${minimo}.`
      }
      acoes={
        alertas.length > 0 ? (
          <Link className="gst-dash-link" to={link}>
            Ver produtos
          </Link>
        ) : undefined
      }
    >
      {alertas.length === 0 ? (
        <p className="gst-chart-vazio">Estoque em dia.</p>
      ) : (
        <ul className="gst-dash-estoque">
          {alertas.slice(0, 7).map(({ produto, nivel }) => (
            <li key={produto.id}>
              <span className="gst-dash-estoque__icone" aria-hidden>
                {nivel === 'esgotado' ? <PackageX size={15} /> : <AlertTriangle size={15} />}
              </span>
              <Link to={`/gestao/produtos/${encodeURIComponent(produto.id)}`} className="gst-dash-trunc" title={produto.nome}>
                {produto.nome}
              </Link>
              <span className="gst-dash-estoque__qtd">{fmtInt(produto.estoque)}</span>
              <StatusBadge tom={nivel === 'esgotado' ? 'perigo' : 'alerta'}>
                {nivel === 'esgotado' ? 'Esgotado' : 'Baixo'}
              </StatusBadge>
            </li>
          ))}
          {alertas.length > 7 && <li className="gst-dash-estoque__mais">E mais {fmtInt(alertas.length - 7)}…</li>}
        </ul>
      )}
    </Card>
  )
}
