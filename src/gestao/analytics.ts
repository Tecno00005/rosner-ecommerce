/**
 * Análises de vendas da Gestão — funções PURAS (sem React, sem rede, sem relógio implícito).
 *
 * Regras gerais:
 * - Datas de venda são datas de calendário 'YYYY-MM-DD' (fuso local, como o CRM grava). Toda a
 *   aritmética de datas é feita sobre os componentes ano/mês/dia em UTC, então não há
 *   deslocamento de fuso nem efeito de horário de verão. "Hoje" vem de fora (padrão: hojeISO()).
 * - Vendas `cancelada` NUNCA entram em somas (faturamento, itens, rankings); são contadas à parte.
 * - Com filtro de categoria, as somas consideram só os itens daquela categoria (valor bruto dos
 *   itens, sem frete e sem rateio de desconto).
 */
import { CANAIS, hojeISO, PAGAMENTOS, ROTULO_CANAL, ROTULO_PAGAMENTO, ROTULO_STATUS } from './data/format'
import type { Canal, Pagamento, ProdutoGestao, StatusVenda, Venda, VendaItem } from './data/types'
import { normalizeText } from '@/utils/format'

/* ═════════════════════════════ Datas ═════════════════════════════ */

const DIA_MS = 86_400_000
const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})/

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MESES_LONGOS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]
const DIAS_SEMANA = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.']

const p2 = (n: number) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' válido? (inclui checagem de dia do mês, ex.: 2026-02-30 é inválido) */
export function dataValida(iso: string | null | undefined): iso is string {
  if (!iso) return false
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = new Date(Date.UTC(y, mo - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d
}

/** Dia absoluto (nº de dias desde 1970-01-01) de uma data de calendário. NaN se inválida. */
function diaAbs(iso: string): number {
  const m = RE_DATA.exec(iso)
  if (!m) return NaN
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DIA_MS)
}

function deDiaAbs(n: number): string {
  const d = new Date(n * DIA_MS)
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`
}

/** Soma `n` dias (pode ser negativo) a uma data 'YYYY-MM-DD'. */
export function somarDias(iso: string, n: number): string {
  return deDiaAbs(diaAbs(iso) + n)
}

/** Diferença em dias (b − a). */
export function diferencaDias(a: string, b: string): number {
  return diaAbs(b) - diaAbs(a)
}

/** Dia da semana (0 = domingo). */
function diaSemana(iso: string): number {
  return new Date(diaAbs(iso) * DIA_MS).getUTCDay()
}

/** Segunda-feira da semana da data (semana de segunda a domingo, padrão brasileiro de calendário comercial). */
export function inicioSemana(iso: string): string {
  const dow = diaSemana(iso)
  return somarDias(iso, -((dow + 6) % 7))
}

function partes(iso: string): [number, number, number] {
  const m = RE_DATA.exec(iso)!
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

function inicioMes(iso: string): string {
  const [y, m] = partes(iso)
  return `${y}-${p2(m)}-01`
}

/** Primeiro dia do mês deslocado `n` meses a partir do mês de `iso`. */
function somarMeses(iso: string, n: number): string {
  const [y, m] = partes(iso)
  const total = y * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${p2((total % 12) + 1)}-01`
}

function fimMes(iso: string): string {
  return somarDias(somarMeses(iso, 1), -1)
}

const dm = (iso: string) => {
  const [, m, d] = partes(iso)
  return `${p2(d)}/${p2(m)}`
}
const dma = (iso: string) => {
  const [y, m, d] = partes(iso)
  return `${p2(d)}/${p2(m)}/${y}`
}

/* ═════════════════════════════ Períodos ═════════════════════════════ */

export type PresetPeriodo = 'hoje' | '7d' | '30d' | '90d' | '12m' | 'ano' | 'personalizado'

export const PRESETS_PERIODO: Array<{ valor: PresetPeriodo; rotulo: string }> = [
  { valor: 'hoje', rotulo: 'Hoje' },
  { valor: '7d', rotulo: '7 dias' },
  { valor: '30d', rotulo: '30 dias' },
  { valor: '90d', rotulo: '90 dias' },
  { valor: '12m', rotulo: '12 meses' },
  { valor: 'ano', rotulo: 'Ano atual' },
  { valor: 'personalizado', rotulo: 'Personalizado' },
]

/** Intervalo fechado de datas [de, ate] (ambas inclusivas), 'YYYY-MM-DD'. */
export interface Periodo {
  de: string
  ate: string
}

/**
 * Converte um preset em intervalo de datas.
 * - 'hoje' / '7d' / '30d' / '90d': últimos N dias, incluindo hoje.
 * - '12m': do 1º dia do mês de 11 meses atrás até hoje (12 meses de calendário, o atual parcial).
 * - 'ano': de 1º de janeiro até hoje.
 * - 'personalizado': usa `custom` (datas trocadas são reordenadas; inválidas caem em hoje).
 */
export function resolverPeriodo(
  preset: PresetPeriodo,
  hoje: string = hojeISO(),
  custom?: Partial<Periodo>,
): Periodo {
  switch (preset) {
    case 'hoje':
      return { de: hoje, ate: hoje }
    case '7d':
      return { de: somarDias(hoje, -6), ate: hoje }
    case '30d':
      return { de: somarDias(hoje, -29), ate: hoje }
    case '90d':
      return { de: somarDias(hoje, -89), ate: hoje }
    case '12m':
      return { de: somarMeses(hoje, -11), ate: hoje }
    case 'ano':
      return { de: `${partes(hoje)[0]}-01-01`, ate: hoje }
    case 'personalizado': {
      const de = dataValida(custom?.de) ? custom.de : hoje
      const ate = dataValida(custom?.ate) ? custom.ate : hoje
      return de <= ate ? { de, ate } : { de: ate, ate: de }
    }
  }
}

/** Nº de dias do período (inclusivo). */
export function diasNoPeriodo(p: Periodo): number {
  return diferencaDias(p.de, p.ate) + 1
}

/** Período imediatamente anterior, com o MESMO número de dias. */
export function periodoAnterior(p: Periodo): Periodo {
  const n = diasNoPeriodo(p)
  return { de: somarDias(p.de, -n), ate: somarDias(p.de, -1) }
}

export function dentroDoPeriodo(data: string, p: Periodo): boolean {
  const d = data.slice(0, 10)
  return d >= p.de && d <= p.ate
}

/** "01/11/2026 a 30/11/2026" (ou só a data, se de = até). */
export function rotuloPeriodo(p: Periodo): string {
  return p.de === p.ate ? dma(p.de) : `${dma(p.de)} a ${dma(p.ate)}`
}

/* ═════════════════════════════ Filtros ═════════════════════════════ */

export interface FiltroVendas {
  periodo?: Periodo | null
  canal?: Canal | ''
  pagamento?: Pagamento | ''
  /** Nome de exibição da categoria ("Óculos"); compara sem acento/caixa */
  categoria?: string
  status?: StatusVenda | ''
  /** Cliente, nº do pedido do site, ID da venda, produto (nome ou ID) ou observação */
  busca?: string
}

const mesmaCategoria = (a: string, b: string) => normalizeText(a) === normalizeText(b)

/** Itens da venda que contam para a categoria (todos, se não houver filtro). */
export function itensDaCategoria(v: Venda, categoria?: string): VendaItem[] {
  if (!categoria) return v.itens
  return v.itens.filter((i) => mesmaCategoria(i.categoria, categoria))
}

/** Valor da venda considerado nas somas: total da venda, ou só os itens da categoria. */
export function valorDaVenda(v: Venda, categoria?: string): number {
  if (!categoria) return v.total
  return arred(itensDaCategoria(v, categoria).reduce((s, i) => s + i.total, 0))
}

export function filtrarVendas(vendas: Venda[], f: FiltroVendas): Venda[] {
  const termo = f.busca ? normalizeText(f.busca) : ''
  return vendas.filter((v) => {
    if (f.periodo && !dentroDoPeriodo(v.data, f.periodo)) return false
    if (f.canal && v.canal !== f.canal) return false
    if (f.pagamento && v.pagamento !== f.pagamento) return false
    if (f.status && v.status !== f.status) return false
    if (f.categoria && itensDaCategoria(v, f.categoria).length === 0) return false
    if (termo) {
      const alvo = normalizeText(
        [
          v.id,
          v.clienteNome,
          v.pedidoSite,
          v.observacao,
          ...v.itens.map((i) => `${i.produtoNome} ${i.produtoId}`),
        ].join(' '),
      )
      if (!alvo.includes(termo)) return false
    }
    return true
  })
}

/**
 * Venda "líquida" de trocas/devoluções: o valor devolvido sai do total e as unidades devolvidas
 * saem dos itens. null = venda inteira devolvida (não conta no faturamento nem no nº de vendas).
 * Venda sem devolução volta inalterada (mesmo objeto).
 */
export function vendaLiquida(v: Venda): Venda | null {
  const devolvido = v.valorDevolvido ?? 0
  const temItemDevolvido = v.itens.some((i) => (i.qtdDevolvida ?? 0) > 0)
  if (devolvido <= 0 && !temItemDevolvido) return v
  const itens = v.itens
    .map((i) => {
      const q = Math.max(0, i.quantidade - (i.qtdDevolvida ?? 0))
      return q === i.quantidade ? i : { ...i, quantidade: q, total: arred(q * i.precoUnitario) }
    })
    .filter((i) => i.quantidade > 0)
  if (!itens.length) return null
  return { ...v, itens, total: arred(Math.max(0, v.total - devolvido)) }
}

/** Concluídas, já líquidas de devoluções (as totalmente devolvidas ficam de fora). */
const concluidas = (vendas: Venda[]) =>
  vendas
    .filter((v) => v.status === 'concluida')
    .map(vendaLiquida)
    .filter((v): v is Venda => v !== null)

/** Mais recente primeiro (data da venda, depois momento do registro, depois ID). */
export function ordenarVendas(vendas: Venda[]): Venda[] {
  return [...vendas].sort(
    (a, b) =>
      b.data.localeCompare(a.data) ||
      (b.criadoEm || '').localeCompare(a.criadoEm || '') ||
      b.id.localeCompare(a.id, 'pt-BR', { numeric: true }),
  )
}

/* ═════════════════════════════ KPIs ═════════════════════════════ */

/** Arredonda para centavos (evita 0.1 + 0.2). */
export function arred(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export interface Kpis {
  faturamento: number
  vendas: number
  ticketMedio: number
  itens: number
  clientesUnicos: number
  desconto: number
  frete: number
  canceladas: number
  valorCancelado: number
}

/** Chave do cliente para contagem de únicos/rankings (null = consumidor não identificado). */
export function chaveCliente(v: Pick<Venda, 'clienteId' | 'clienteNome'>): string | null {
  if (v.clienteId) return `id:${v.clienteId}`
  const nome = normalizeText(v.clienteNome || '')
  return nome ? `nome:${nome}` : null
}

/** KPIs de um conjunto de vendas JÁ filtrado (canceladas ficam fora das somas). */
export function calcularKpis(vendas: Venda[], categoria?: string): Kpis {
  let faturamento = 0
  let itens = 0
  let desconto = 0
  let frete = 0
  let n = 0
  let canceladas = 0
  let valorCancelado = 0
  const clientes = new Set<string>()
  for (const original of vendas) {
    if (original.status === 'cancelada') {
      canceladas += 1
      valorCancelado += valorDaVenda(original, categoria)
      continue
    }
    const v = vendaLiquida(original)
    if (!v) continue // devolvida por inteiro
    n += 1
    faturamento += valorDaVenda(v, categoria)
    itens += itensDaCategoria(v, categoria).reduce((s, i) => s + i.quantidade, 0)
    if (!categoria) {
      desconto += v.desconto
      frete += v.frete
    }
    const c = chaveCliente(v)
    if (c) clientes.add(c)
  }
  faturamento = arred(faturamento)
  return {
    faturamento,
    vendas: n,
    ticketMedio: n ? arred(faturamento / n) : 0,
    itens,
    clientesUnicos: clientes.size,
    desconto: arred(desconto),
    frete: arred(frete),
    canceladas,
    valorCancelado: arred(valorCancelado),
  }
}

/**
 * Variação percentual de `anterior` para `atual`.
 * null quando não há base (anterior = 0 e atual > 0): exibir como "novo"/"sem base".
 */
export function variacaoPercentual(atual: number, anterior: number): number | null {
  if (!Number.isFinite(atual) || !Number.isFinite(anterior)) return null
  if (anterior === 0) return atual === 0 ? 0 : null
  return ((atual - anterior) / Math.abs(anterior)) * 100
}

export type DeltaKpis = { [K in keyof Kpis]: number | null }

export interface ComparacaoPeriodos {
  periodo: Periodo
  anterior: Periodo
  atual: Kpis
  base: Kpis
  delta: DeltaKpis
}

/**
 * KPIs do período e do período anterior de mesmo tamanho, com os demais filtros iguais
 * (canal, pagamento, categoria…). `filtro.periodo` é ignorado: vale `periodo`.
 */
export function compararPeriodos(vendas: Venda[], periodo: Periodo, filtro: FiltroVendas = {}): ComparacaoPeriodos {
  const anterior = periodoAnterior(periodo)
  const atual = calcularKpis(filtrarVendas(vendas, { ...filtro, periodo }), filtro.categoria)
  const base = calcularKpis(filtrarVendas(vendas, { ...filtro, periodo: anterior }), filtro.categoria)
  const delta = Object.fromEntries(
    (Object.keys(atual) as Array<keyof Kpis>).map((k) => [k, variacaoPercentual(atual[k], base[k])]),
  ) as DeltaKpis
  return { periodo, anterior, atual, base, delta }
}

/* ═════════════════════════════ Série temporal ═════════════════════════════ */

export type Granularidade = 'dia' | 'semana' | 'mes'

export const ROTULO_GRANULARIDADE: Record<Granularidade, string> = {
  dia: 'por dia',
  semana: 'por semana',
  mes: 'por mês',
}

/** Até 31 dias → dia; até 120 → semana; acima → mês. */
export function granularidadeAutomatica(p: Periodo): Granularidade {
  const n = diasNoPeriodo(p)
  if (n <= 31) return 'dia'
  if (n <= 120) return 'semana'
  return 'mes'
}

export interface PontoSerie {
  /** Início do balde (já recortado ao período) */
  inicio: string
  /** Fim do balde (já recortado ao período) */
  fim: string
  /** Rótulo curto para o eixo ("05/12", "dez/26") */
  rotulo: string
  /** Rótulo completo para tooltip/tabela ("sáb., 05/12/2026", "Semana de 30/11 a 06/12/2026") */
  rotuloLongo: string
  faturamento: number
  vendas: number
  itens: number
}

/**
 * Série contínua do período: um ponto por dia/semana/mês, SEM buracos (balde sem venda = 0).
 * Semanas começam na segunda-feira; o primeiro e o último balde são recortados ao período.
 * Considera só vendas concluídas; os filtros (canal etc.) devem ser aplicados antes.
 */
export function serieTemporal(
  vendas: Venda[],
  periodo: Periodo,
  granularidade: Granularidade = granularidadeAutomatica(periodo),
  categoria?: string,
): PontoSerie[] {
  const pontos: PontoSerie[] = []
  let cursor = periodo.de
  while (cursor <= periodo.ate) {
    let inicioBalde: string
    let fimBalde: string
    if (granularidade === 'dia') {
      inicioBalde = cursor
      fimBalde = cursor
    } else if (granularidade === 'semana') {
      inicioBalde = inicioSemana(cursor)
      fimBalde = somarDias(inicioBalde, 6)
    } else {
      inicioBalde = inicioMes(cursor)
      fimBalde = fimMes(cursor)
    }
    const inicio = inicioBalde < periodo.de ? periodo.de : inicioBalde
    const fim = fimBalde > periodo.ate ? periodo.ate : fimBalde
    pontos.push({ inicio, fim, ...rotulosDoBalde(granularidade, inicio, fim, inicioBalde), faturamento: 0, vendas: 0, itens: 0 })
    cursor = somarDias(fim, 1)
  }

  for (const v of concluidas(vendas)) {
    if (!dentroDoPeriodo(v.data, periodo)) continue
    const i = indiceDoBalde(pontos, v.data.slice(0, 10))
    if (i < 0) continue
    const p = pontos[i]
    p.faturamento += valorDaVenda(v, categoria)
    p.vendas += 1
    p.itens += itensDaCategoria(v, categoria).reduce((s, it) => s + it.quantidade, 0)
  }
  for (const p of pontos) p.faturamento = arred(p.faturamento)
  return pontos
}

/** Busca binária do balde que contém `data` (baldes contíguos e ordenados). */
function indiceDoBalde(pontos: PontoSerie[], data: string): number {
  let lo = 0
  let hi = pontos.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (data < pontos[mid].inicio) hi = mid - 1
    else if (data > pontos[mid].fim) lo = mid + 1
    else return mid
  }
  return -1
}

function rotulosDoBalde(g: Granularidade, inicio: string, fim: string, inicioCheio: string) {
  if (g === 'dia') {
    return { rotulo: dm(inicio), rotuloLongo: `${DIAS_SEMANA[diaSemana(inicio)]} ${dma(inicio)}` }
  }
  if (g === 'semana') {
    return {
      rotulo: dm(inicio),
      rotuloLongo: inicio === fim ? `Semana: ${dma(inicio)}` : `Semana de ${dm(inicio)} a ${dma(fim)}`,
    }
  }
  const [y, m] = partes(inicioCheio)
  const parcial = inicio !== inicioCheio || fim !== fimMes(inicioCheio)
  return {
    rotulo: `${MESES_CURTOS[m - 1]}/${String(y).slice(2)}`,
    rotuloLongo: `${MESES_LONGOS[m - 1]} de ${y}${parcial ? ` (${dm(inicio)} a ${dm(fim)})` : ''}`,
  }
}

/* ═════════════════════════════ Rankings ═════════════════════════════ */

export interface LinhaRanking<K extends string = string> {
  chave: K
  rotulo: string
  /** Unidades vendidas */
  quantidade: number
  /** Receita (R$) */
  receita: number
  /** Nº de vendas em que aparece */
  vendas: number
  /** Participação na receita do conjunto (0..1) */
  participacao: number
}

export interface LinhaProduto extends LinhaRanking {
  categoria: string
}

/**
 * Ranking por produto (valor bruto dos itens: quantidade × preço unitário, sem rateio de desconto).
 * Agrupa por ID do produto; o nome exibido é o da venda mais recente.
 */
export function rankingProdutos(
  vendas: Venda[],
  opcoes: { categoria?: string; por?: 'receita' | 'quantidade' } = {},
): LinhaProduto[] {
  const mapa = new Map<string, LinhaProduto & { _data: string; _vendas: Set<string> }>()
  let totalReceita = 0
  for (const v of concluidas(vendas)) {
    for (const i of itensDaCategoria(v, opcoes.categoria)) {
      const chave = i.produtoId || `nome:${normalizeText(i.produtoNome)}`
      let l = mapa.get(chave)
      if (!l) {
        l = { chave, rotulo: i.produtoNome, categoria: i.categoria, quantidade: 0, receita: 0, vendas: 0, participacao: 0, _data: '', _vendas: new Set() }
        mapa.set(chave, l)
      }
      if (v.data >= l._data) {
        l._data = v.data
        l.rotulo = i.produtoNome || l.rotulo
        l.categoria = i.categoria || l.categoria
      }
      l.quantidade += i.quantidade
      l.receita += i.total
      l._vendas.add(v.id)
      totalReceita += i.total
    }
  }
  const por = opcoes.por ?? 'receita'
  return Array.from(mapa.values())
    .map(({ _data, _vendas, ...l }) => {
      void _data
      return { ...l, receita: arred(l.receita), vendas: _vendas.size, participacao: totalReceita ? l.receita / totalReceita : 0 }
    })
    .sort((a, b) =>
      por === 'quantidade'
        ? b.quantidade - a.quantidade || b.receita - a.receita
        : b.receita - a.receita || b.quantidade - a.quantidade,
    )
}

/** Ranking por categoria (valor bruto dos itens). */
export function rankingCategorias(vendas: Venda[]): LinhaRanking[] {
  const mapa = new Map<string, LinhaRanking & { _vendas: Set<string> }>()
  let total = 0
  for (const v of concluidas(vendas)) {
    for (const i of v.itens) {
      const nome = i.categoria?.trim() || 'Sem categoria'
      const chave = normalizeText(nome)
      let l = mapa.get(chave)
      if (!l) {
        l = { chave, rotulo: nome, quantidade: 0, receita: 0, vendas: 0, participacao: 0, _vendas: new Set() }
        mapa.set(chave, l)
      }
      l.quantidade += i.quantidade
      l.receita += i.total
      l._vendas.add(v.id)
      total += i.total
    }
  }
  return Array.from(mapa.values())
    .map(({ _vendas, ...l }) => ({ ...l, receita: arred(l.receita), vendas: _vendas.size, participacao: total ? l.receita / total : 0 }))
    .sort((a, b) => b.receita - a.receita || a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
}

export interface LinhaCliente {
  chave: string
  clienteId: string | null
  nome: string
  receita: number
  compras: number
  ultimaCompra: string
  ticketMedio: number
}

export interface RankingClientes {
  linhas: LinhaCliente[]
  /** Vendas sem cliente identificado (não entram no ranking) */
  naoIdentificado: { compras: number; receita: number }
}

/** Ranking por cliente (receita, nº de compras, última compra). */
export function rankingClientes(vendas: Venda[], categoria?: string): RankingClientes {
  const mapa = new Map<string, LinhaCliente>()
  const nao = { compras: 0, receita: 0 }
  for (const v of concluidas(vendas)) {
    const valor = valorDaVenda(v, categoria)
    const chave = chaveCliente(v)
    if (!chave) {
      nao.compras += 1
      nao.receita += valor
      continue
    }
    let l = mapa.get(chave)
    if (!l) {
      l = { chave, clienteId: v.clienteId, nome: v.clienteNome || 'Cliente', receita: 0, compras: 0, ultimaCompra: '', ticketMedio: 0 }
      mapa.set(chave, l)
    }
    l.receita += valor
    l.compras += 1
    if (v.data >= l.ultimaCompra) {
      l.ultimaCompra = v.data
      if (v.clienteNome) l.nome = v.clienteNome
    }
  }
  const linhas = Array.from(mapa.values())
    .map((l) => ({ ...l, receita: arred(l.receita), ticketMedio: l.compras ? arred(l.receita / l.compras) : 0 }))
    .sort((a, b) => b.receita - a.receita || b.compras - a.compras || b.ultimaCompra.localeCompare(a.ultimaCompra))
  return { linhas, naoIdentificado: { compras: nao.compras, receita: arred(nao.receita) } }
}

function agruparPor<K extends string>(
  vendas: Venda[],
  chaves: K[],
  rotulos: Record<K, string>,
  campo: (v: Venda) => K,
  categoria?: string,
): LinhaRanking<K>[] {
  const linhas = new Map<K, LinhaRanking<K>>(
    chaves.map((k) => [k, { chave: k, rotulo: rotulos[k], quantidade: 0, receita: 0, vendas: 0, participacao: 0 }]),
  )
  let total = 0
  for (const v of concluidas(vendas)) {
    const k = campo(v)
    let l = linhas.get(k)
    if (!l) {
      l = { chave: k, rotulo: rotulos[k] ?? String(k), quantidade: 0, receita: 0, vendas: 0, participacao: 0 }
      linhas.set(k, l)
    }
    const valor = valorDaVenda(v, categoria)
    l.receita += valor
    l.vendas += 1
    l.quantidade += itensDaCategoria(v, categoria).reduce((s, i) => s + i.quantidade, 0)
    total += valor
  }
  // ordem FIXA das chaves (a cor de cada fatia segue a entidade, não o ranking)
  return Array.from(linhas.values()).map((l) => ({
    ...l,
    receita: arred(l.receita),
    participacao: total ? l.receita / total : 0,
  }))
}

/** Receita por canal, na ordem fixa de CANAIS (inclui canais zerados). */
export function porCanal(vendas: Venda[], categoria?: string): LinhaRanking<Canal>[] {
  return agruparPor(vendas, CANAIS, ROTULO_CANAL, (v) => v.canal, categoria)
}

/** Receita por forma de pagamento, na ordem fixa de PAGAMENTOS (inclui zerados). */
export function porPagamento(vendas: Venda[], categoria?: string): LinhaRanking<Pagamento>[] {
  return agruparPor(vendas, PAGAMENTOS, ROTULO_PAGAMENTO, (v) => v.pagamento, categoria)
}

/* ═════════════════════════════ Produtos ═════════════════════════════ */

/** Produtos ATIVOS sem nenhuma venda concluída no conjunto (já filtrado por período/canal). */
export function produtosSemVenda(produtos: ProdutoGestao[], vendas: Venda[], categoria?: string): ProdutoGestao[] {
  const vendidos = new Set<string>()
  for (const v of concluidas(vendas)) for (const i of v.itens) vendidos.add(i.produtoId)
  return produtos
    .filter((p) => p.ativo && !vendidos.has(p.id) && (!categoria || mesmaCategoria(p.categoria, categoria)))
    .sort((a, b) => b.estoque - a.estoque || a.nome.localeCompare(b.nome, 'pt-BR'))
}

export interface AlertaEstoque {
  produto: ProdutoGestao
  nivel: 'esgotado' | 'baixo'
}

/** Produtos ativos com estoque ≤ mínimo (0 = esgotado), do menor estoque para o maior. */
export function alertasEstoque(produtos: ProdutoGestao[], estoqueMinimo: number, categoria?: string): AlertaEstoque[] {
  return produtos
    .filter((p) => p.ativo && p.estoque <= estoqueMinimo && (!categoria || mesmaCategoria(p.categoria, categoria)))
    .sort((a, b) => a.estoque - b.estoque || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((produto) => ({ produto, nivel: produto.estoque <= 0 ? 'esgotado' : 'baixo' }))
}

/** Categorias conhecidas (produtos + histórico de vendas), em ordem alfabética, sem duplicar. */
export function categoriasConhecidas(produtos: ProdutoGestao[], vendas: Venda[]): string[] {
  const mapa = new Map<string, string>()
  for (const p of produtos) if (p.categoria) mapa.set(normalizeText(p.categoria), p.categoria)
  for (const v of vendas)
    for (const i of v.itens) {
      const k = normalizeText(i.categoria || '')
      if (k && !mapa.has(k)) mapa.set(k, i.categoria)
    }
  return Array.from(mapa.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/* ═════════════════════════════ Totais e CSV ═════════════════════════════ */

export interface TotaisVendas {
  registros: number
  concluidas: number
  canceladas: number
  faturamento: number
  ticketMedio: number
  itens: number
  valorCancelado: number
}

export function totaisVendas(vendas: Venda[]): TotaisVendas {
  const k = calcularKpis(vendas)
  return {
    registros: vendas.length,
    concluidas: k.vendas,
    canceladas: k.canceladas,
    faturamento: k.faturamento,
    ticketMedio: k.ticketMedio,
    itens: k.itens,
    valorCancelado: k.valorCancelado,
  }
}

/** 1234.5 → "1234,50" (vírgula decimal, sem separador de milhar: planilhas pt-BR leem como número). */
export function numeroCSV(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(2).replace('.', ',')
}

/** Escapa um campo de texto para CSV com `;` (aspas quando preciso; neutraliza fórmulas). */
export function campoCSV(valor: string | number | null | undefined): string {
  let s = valor == null ? '' : String(valor)
  // proteção contra injeção de fórmula em planilhas (=, +, -, @, tab, CR no início)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * CSV das vendas (uma linha por venda), separador `;`, quebra CRLF, valores com vírgula decimal.
 * Sem BOM: quem baixa acrescenta '﻿' (ver VendasPage).
 */
export function vendasParaCSV(vendas: Venda[]): string {
  const cab = [
    'ID',
    'Data',
    'Cliente',
    'Canal',
    'Pagamento',
    'Status',
    'Qtd. itens',
    'Produtos',
    'Subtotal',
    'Desconto',
    'Frete',
    'Total',
    'Pedido do site',
    'Observação',
    'Registrada em',
  ]
  const linhas = vendas.map((v) =>
    [
      campoCSV(v.id),
      campoCSV(dataValida(v.data) ? dma(v.data) : v.data),
      campoCSV(v.clienteNome || 'Não identificado'),
      campoCSV(ROTULO_CANAL[v.canal] ?? v.canal),
      campoCSV(ROTULO_PAGAMENTO[v.pagamento] ?? v.pagamento),
      campoCSV(ROTULO_STATUS[v.status] ?? v.status),
      String(v.itens.reduce((s, i) => s + i.quantidade, 0)),
      campoCSV(
        v.itens
          .map((i) => `${i.quantidade}x ${i.produtoNome}${[i.tamanho, i.cor].filter(Boolean).length ? ` (${[i.tamanho, i.cor].filter(Boolean).join(', ')})` : ''}`)
          .join(' | '),
      ),
      numeroCSV(v.subtotal),
      numeroCSV(v.desconto),
      numeroCSV(v.frete),
      numeroCSV(v.total),
      campoCSV(v.pedidoSite),
      campoCSV(v.observacao),
      campoCSV(v.criadoEm.replace('T', ' ')),
    ].join(';'),
  )
  return [cab.join(';'), ...linhas].join('\r\n') + '\r\n'
}
