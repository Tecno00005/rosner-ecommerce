import { Eye, Mail, MapPin, Pencil, Phone, Plus, Search, Trash2, UserRound } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Botao,
  Campo,
  Card,
  ConfirmModal,
  EmptyState,
  ErroBox,
  formatBRL,
  Kpi,
  Modal,
  PageHeader,
  Spinner,
  StatusBadge,
} from '@/components/gestao/ui'
import { useToast } from '@/context/ToastContext'
import { vendaLiquida } from '@/gestao/analytics'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { formatarDataBR, ROTULO_CANAL, ROTULO_PAGAMENTO } from '@/gestao/data/format'
import type { Cliente, ClienteInput, Venda } from '@/gestao/data/types'
import { normalizeText } from '@/utils/format'

const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/* ───────────── Estatísticas por cliente (vendas canceladas não entram nas somas) ───────────── */

interface Resumo {
  compras: number
  total: number
  ticket: number
  ultima: string | null
  /** todas as vendas, inclusive canceladas (mais recente primeiro) */
  vendas: Venda[]
}

const RESUMO_VAZIO: Resumo = { compras: 0, total: 0, ticket: 0, ultima: null, vendas: [] }

function resumirPorCliente(vendas: Venda[]): Map<string, Resumo> {
  const mapa = new Map<string, Resumo>()
  for (const v of vendas) {
    if (!v.clienteId) continue
    const r = mapa.get(v.clienteId) ?? { ...RESUMO_VAZIO, vendas: [] }
    r.vendas.push(v)
    if (v.status !== 'cancelada') {
      // trocas/devoluções: só o valor líquido conta (venda devolvida por inteiro vale 0)
      r.compras++
      r.total += vendaLiquida(v)?.total ?? 0
      if (!r.ultima || v.data > r.ultima) r.ultima = v.data
    }
    mapa.set(v.clienteId, r)
  }
  for (const r of mapa.values()) {
    r.total = Math.round(r.total * 100) / 100
    r.ticket = r.compras ? r.total / r.compras : 0
    r.vendas.sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm))
  }
  return mapa
}

/* ───────────── Formulário (modal) ───────────── */

type ErrosCliente = Partial<Record<keyof ClienteInput, string>>
const VAZIO: ClienteInput = { nome: '', email: '', telefone: '', cidade: '', uf: '', observacao: '' }

function validarCliente(c: ClienteInput): { erros: ErrosCliente; input?: ClienteInput } {
  const erros: ErrosCliente = {}
  const limpo: ClienteInput = {
    nome: c.nome.trim(),
    email: c.email.trim().toLowerCase(),
    telefone: c.telefone.trim(),
    cidade: c.cidade.trim(),
    uf: c.uf.trim().toUpperCase(),
    observacao: c.observacao.replace(/\s*\n\s*/g, ' ').trim(),
  }
  if (!limpo.nome) erros.nome = 'Informe o nome do cliente.'
  else if (limpo.nome.length > 120) erros.nome = 'Máximo de 120 caracteres.'
  if (limpo.email.length > 120) erros.email = 'Máximo de 120 caracteres.'
  else if (limpo.email && !EMAIL_RE.test(limpo.email)) erros.email = 'E-mail inválido.'
  if (limpo.telefone.length > 30) erros.telefone = 'Máximo de 30 caracteres.'
  if (limpo.cidade.length > 60) erros.cidade = 'Máximo de 60 caracteres.'
  if (limpo.uf && !/^[A-Z]{2}$/.test(limpo.uf)) erros.uf = 'Use a sigla do estado (ex.: SP).'
  if (limpo.observacao.length > 300) erros.observacao = 'Máximo de 300 caracteres.'
  return Object.keys(erros).length ? { erros } : { erros, input: limpo }
}

const ORDEM_CAMPOS: Array<keyof ClienteInput> = ['nome', 'email', 'telefone', 'cidade', 'uf', 'observacao']

function ClienteFormModal({
  aberto,
  cliente,
  onFechar,
}: {
  aberto: boolean
  cliente: Cliente | null
  onFechar: () => void
}) {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const [form, setForm] = useState<ClienteInput>(VAZIO)
  const [erros, setErros] = useState<ErrosCliente>({})
  const [erroGeral, setErroGeral] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!aberto) return
    setForm(
      cliente
        ? {
            nome: cliente.nome,
            email: cliente.email,
            telefone: cliente.telefone,
            cidade: cliente.cidade,
            uf: cliente.uf,
            observacao: cliente.observacao,
          }
        : VAZIO,
    )
    setErros({})
    setErroGeral(null)
  }, [aberto, cliente])

  const definir = (k: keyof ClienteInput, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    if (erros[k]) setErros((e) => ({ ...e, [k]: undefined }))
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErroGeral(null)
    const { erros: encontrados, input } = validarCliente(form)
    setErros(encontrados)
    if (!input) {
      const primeiro = ORDEM_CAMPOS.find((k) => encontrados[k])
      if (primeiro) document.getElementById(`cli-${primeiro}`)?.focus()
      return
    }
    setSalvando(true)
    try {
      const salvo = cliente ? await fonte.atualizarCliente(cliente.id, input) : await fonte.criarCliente(input)
      alterou()
      show({ title: cliente ? 'Cliente atualizado' : 'Cliente cadastrado', message: salvo.nome })
      onFechar()
    } catch (err) {
      setErroGeral(mensagemErro(err))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      aberto={aberto}
      titulo={cliente ? 'Editar cliente' : 'Novo cliente'}
      onFechar={onFechar}
      bloquearFechar={salvando}
      rodape={
        <>
          <Botao variante="fantasma" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Botao>
          <Botao variante="primario" type="submit" form="form-cliente" carregando={salvando}>
            {cliente ? 'Salvar' : 'Cadastrar'}
          </Botao>
        </>
      }
    >
      <form id="form-cliente" onSubmit={salvar} noValidate>
        {erroGeral && (
          <div className="gst-mb">
            <ErroBox mensagem={erroGeral} />
          </div>
        )}
        <div className="gst-grid">
          <Campo
            rotulo="Nome"
            obrigatorio
            className="gst-span-2"
            id="cli-nome"
            value={form.nome}
            maxLength={120}
            onChange={(e) => definir('nome', e.target.value)}
            erro={erros.nome}
            autoComplete="off"
            data-autofocus
          />
          <Campo
            rotulo="E-mail"
            id="cli-email"
            type="email"
            value={form.email}
            maxLength={120}
            onChange={(e) => definir('email', e.target.value)}
            erro={erros.email}
            dica="Opcional. Usado para não duplicar o cliente em novas vendas."
            autoComplete="off"
          />
          <Campo
            rotulo="Telefone"
            id="cli-telefone"
            type="tel"
            value={form.telefone}
            maxLength={30}
            onChange={(e) => definir('telefone', e.target.value)}
            erro={erros.telefone}
            autoComplete="off"
          />
          <Campo
            rotulo="Cidade"
            id="cli-cidade"
            value={form.cidade}
            maxLength={60}
            onChange={(e) => definir('cidade', e.target.value)}
            erro={erros.cidade}
            autoComplete="off"
          />
          <Campo rotulo="UF" erro={erros.uf}>
            <select id="cli-uf" className="gst-select" value={form.uf} onChange={(e) => definir('uf', e.target.value)}>
              <option value="">Selecione</option>
              {/* UF fora da lista (ex.: editada no TXT) continua visível */}
              {form.uf && !UFS.includes(form.uf) && <option value={form.uf}>{form.uf}</option>}
              {UFS.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </select>
          </Campo>
          <Campo
            rotulo="Observação"
            className="gst-span-2"
            erro={erros.observacao}
            dica={`${form.observacao.length}/300`}
          >
            <textarea
              id="cli-observacao"
              className="gst-textarea"
              rows={3}
              maxLength={300}
              value={form.observacao}
              onChange={(e) => definir('observacao', e.target.value)}
            />
          </Campo>
        </div>
      </form>
    </Modal>
  )
}

/* ───────────── Painel do cliente ───────────── */

function resumoItens(v: Venda): string {
  const partes = v.itens.map((i) => `${i.quantidade}× ${i.produtoNome}`)
  return partes.length > 2 ? `${partes.slice(0, 2).join(', ')} +${partes.length - 2}` : partes.join(', ')
}

function PainelCliente({
  cliente,
  resumo,
  onFechar,
  onEditar,
}: {
  cliente: Cliente | null
  resumo: Resumo
  onFechar: () => void
  onEditar: () => void
}) {
  const canceladas = resumo.vendas.length - resumo.compras
  return (
    <Modal
      aberto={!!cliente}
      titulo={cliente?.nome ?? ''}
      descricao={cliente ? `Cliente desde ${formatarDataBR(cliente.cadastradoEm)}` : undefined}
      onFechar={onFechar}
      tamanho="lg"
      rodape={
        <>
          <Botao variante="fantasma" onClick={onFechar}>
            Fechar
          </Botao>
          <Botao variante="secundario" icone={<Pencil size={15} aria-hidden />} onClick={onEditar}>
            Editar cliente
          </Botao>
          <Botao
            variante="primario"
            to={cliente ? `/gestao/vendas/nova?cliente=${encodeURIComponent(cliente.id)}` : '/gestao/vendas/nova'}
            icone={<Plus size={15} aria-hidden />}
          >
            Lançar venda
          </Botao>
        </>
      }
    >
      {cliente && (
        <>
          <ul className="gst-contact">
            <li>
              <Mail size={14} aria-hidden /> {cliente.email || <span className="gst-muted">Sem e-mail</span>}
            </li>
            <li>
              <Phone size={14} aria-hidden /> {cliente.telefone || <span className="gst-muted">Sem telefone</span>}
            </li>
            <li>
              <MapPin size={14} aria-hidden />{' '}
              {cliente.cidade || cliente.uf ? (
                [cliente.cidade, cliente.uf].filter(Boolean).join(' / ')
              ) : (
                <span className="gst-muted">Sem cidade</span>
              )}
            </li>
          </ul>
          {cliente.observacao && <p className="gst-note-text">{cliente.observacao}</p>}

          <div className="gst-kpis gst-kpis--4">
            <Kpi rotulo="Compras" valor={resumo.compras} detalhe={canceladas ? `${canceladas} cancelada(s)` : undefined} />
            <Kpi rotulo="Total gasto" valor={formatBRL(resumo.total)} />
            <Kpi rotulo="Ticket médio" valor={resumo.compras ? formatBRL(resumo.ticket) : '-'} />
            <Kpi rotulo="Última compra" valor={formatarDataBR(resumo.ultima)} />
          </div>

          <h3 className="gst-subtitle">Histórico de compras</h3>
          {resumo.vendas.length === 0 ? (
            <EmptyState titulo="Nenhuma compra registrada" texto="As vendas lançadas para este cliente aparecem aqui." />
          ) : (
            <div className="gst-table-wrap">
              <table className="gst-table gst-table--stack">
                <caption className="sr-only">Compras de {cliente.nome}</caption>
                <thead>
                  <tr>
                    <th scope="col">Data</th>
                    <th scope="col">Venda</th>
                    <th scope="col">Itens</th>
                    <th scope="col">Canal</th>
                    <th scope="col">Pagamento</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="gst-num">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.vendas.map((v) => (
                    <tr key={v.id} className={v.status === 'cancelada' ? 'is-muted' : undefined}>
                      <td data-label="Data">{formatarDataBR(v.data)}</td>
                      <td data-label="Venda">
                        <span>
                          <code>#{v.id}</code>
                          {v.pedidoSite && <span className="gst-sub"> · {v.pedidoSite}</span>}
                        </span>
                      </td>
                      <td data-label="Itens" className="gst-cell-wrap">
                        {resumoItens(v)}
                      </td>
                      <td data-label="Canal">{ROTULO_CANAL[v.canal]}</td>
                      <td data-label="Pagamento">{ROTULO_PAGAMENTO[v.pagamento]}</td>
                      <td data-label="Status">
                        <StatusBadge status={v.status} />
                      </td>
                      <td data-label="Total" className="gst-num">
                        {formatBRL(v.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}

/* ───────────── Página ───────────── */

type Ordem = 'nome' | 'gasto' | 'recente' | 'cadastro'

export default function ClientesPage() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const { dados, erro, carregando, recarregar } = useDadosGestao(async (f) => {
    const [clientes, vendas] = await Promise.all([f.listarClientes(), f.listarVendas()])
    return { clientes, vendas }
  })

  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState<Ordem>('nome')
  const [formAberto, setFormAberto] = useState(false)
  const [editando, setEditando] = useState<Cliente | null>(null)
  const [painelId, setPainelId] = useState<string | null>(null)
  const [excluir, setExcluir] = useState<Cliente | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  const clientes = useMemo(() => dados?.clientes ?? [], [dados])
  const resumos = useMemo(() => resumirPorCliente(dados?.vendas ?? []), [dados])
  const resumoDe = (id: string) => resumos.get(id) ?? RESUMO_VAZIO

  const lista = useMemo(() => {
    const termo = normalizeText(busca)
    const filtrados = termo
      ? clientes.filter((c) =>
          normalizeText(`${c.nome} ${c.email} ${c.telefone} ${c.cidade} ${c.uf}`).includes(termo),
        )
      : clientes
    const r = (id: string) => resumos.get(id) ?? RESUMO_VAZIO
    return [...filtrados].sort((a, b) => {
      if (ordem === 'gasto') return r(b.id).total - r(a.id).total || a.nome.localeCompare(b.nome, 'pt-BR')
      if (ordem === 'recente') return (r(b.id).ultima ?? '').localeCompare(r(a.id).ultima ?? '')
      if (ordem === 'cadastro') return b.cadastradoEm.localeCompare(a.cadastradoEm)
      return a.nome.localeCompare(b.nome, 'pt-BR')
    })
  }, [clientes, resumos, busca, ordem])

  const painelCliente = painelId ? (clientes.find((c) => c.id === painelId) ?? null) : null

  function abrirNovo() {
    setEditando(null)
    setFormAberto(true)
  }
  function abrirEdicao(c: Cliente) {
    setEditando(c)
    setFormAberto(true)
  }

  async function confirmarExclusao() {
    if (!excluir) return
    setExcluindo(true)
    try {
      await fonte.excluirCliente(excluir.id)
      alterou()
      show({ title: 'Cliente excluído', message: excluir.nome })
      setExcluir(null)
    } catch (e) {
      show({ title: 'Não foi possível excluir', message: mensagemErro(e), tone: 'error' })
    } finally {
      setExcluindo(false)
    }
  }

  return (
    <>
      <PageHeader
        titulo="Clientes"
        subtitulo="Cadastro e histórico de compras. Vendas canceladas não entram nos totais."
        acoes={
          <Botao variante="primario" icone={<Plus size={16} aria-hidden />} onClick={abrirNovo}>
            Novo cliente
          </Botao>
        }
      />

      {erro && <ErroBox mensagem={erro} onTentar={recarregar} />}
      {!dados && carregando && <Spinner rotulo="Carregando clientes…" />}

      {dados && (
        <Card semEspaco>
          <div className="gst-filters" role="search" aria-label="Filtrar clientes">
            <label className="gst-search">
              <Search size={15} aria-hidden />
              <span className="sr-only">Buscar por nome, e-mail, telefone ou cidade</span>
              <input
                type="search"
                className="gst-input"
                placeholder="Buscar por nome, e-mail, telefone ou cidade"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <label className="gst-filter">
              <span className="gst-filter__label">Ordenar</span>
              <select className="gst-select" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
                <option value="nome">Nome (A a Z)</option>
                <option value="gasto">Maior gasto</option>
                <option value="recente">Compra mais recente</option>
                <option value="cadastro">Cadastro mais recente</option>
              </select>
            </label>
          </div>

          <p className="gst-result-count" aria-live="polite">
            {lista.length === clientes.length
              ? `${clientes.length} cliente${clientes.length === 1 ? '' : 's'}`
              : `${lista.length} de ${clientes.length} clientes`}
            {carregando && ' · atualizando…'}
          </p>

          {lista.length === 0 ? (
            <EmptyState
              icone={<UserRound size={22} />}
              titulo={clientes.length ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado'}
              texto={
                clientes.length
                  ? 'Tente outro termo de busca.'
                  : 'Cadastre clientes aqui ou ao lançar uma venda. Os pedidos do site também criam clientes automaticamente.'
              }
              acoes={
                clientes.length ? undefined : (
                  <Botao variante="primario" icone={<Plus size={16} aria-hidden />} onClick={abrirNovo}>
                    Novo cliente
                  </Botao>
                )
              }
            />
          ) : (
            <div className="gst-table-wrap">
              <table className="gst-table gst-table--stack">
                <caption className="sr-only">Clientes</caption>
                <thead>
                  <tr>
                    <th scope="col">Cliente</th>
                    <th scope="col">Contato</th>
                    <th scope="col">Cidade</th>
                    <th scope="col" className="gst-num">
                      Compras
                    </th>
                    <th scope="col" className="gst-num">
                      Total gasto
                    </th>
                    <th scope="col">Última compra</th>
                    <th scope="col" className="gst-actions-col">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((c) => {
                    const r = resumoDe(c.id)
                    const temVendas = r.vendas.length > 0
                    return (
                      <tr key={c.id}>
                        <td data-label="Cliente">
                          <button type="button" className="gst-link-btn gst-strong" onClick={() => setPainelId(c.id)}>
                            {c.nome}
                          </button>
                        </td>
                        <td data-label="Contato" className="gst-cell-wrap">
                          {c.email || c.telefone ? (
                            <span className="gst-stack">
                              {c.email && <span>{c.email}</span>}
                              {c.telefone && <span className="gst-sub">{c.telefone}</span>}
                            </span>
                          ) : (
                            <span className="gst-muted">-</span>
                          )}
                        </td>
                        <td data-label="Cidade">{[c.cidade, c.uf].filter(Boolean).join(' / ') || '-'}</td>
                        <td data-label="Compras" className="gst-num">
                          {r.compras}
                        </td>
                        <td data-label="Total gasto" className="gst-num">
                          {formatBRL(r.total)}
                        </td>
                        <td data-label="Última compra">{formatarDataBR(r.ultima)}</td>
                        <td className="gst-actions-col">
                          <div className="gst-row-actions">
                            <Botao
                              tamanho="sm"
                              variante="fantasma"
                              icone={<Eye size={15} aria-hidden />}
                              onClick={() => setPainelId(c.id)}
                              aria-label={`Ver histórico de ${c.nome}`}
                              title="Ver histórico"
                            />
                            <Botao
                              tamanho="sm"
                              variante="fantasma"
                              icone={<Pencil size={15} aria-hidden />}
                              onClick={() => abrirEdicao(c)}
                              aria-label={`Editar ${c.nome}`}
                              title="Editar"
                            />
                            <Botao
                              tamanho="sm"
                              variante="fantasma"
                              className="gst-btn--perigo-hover"
                              icone={<Trash2 size={15} aria-hidden />}
                              onClick={() => setExcluir(c)}
                              disabled={temVendas}
                              aria-label={
                                temVendas ? `${c.nome} possui vendas registradas e não pode ser excluído` : `Excluir ${c.nome}`
                              }
                              title={temVendas ? 'Cliente possui vendas registradas' : 'Excluir'}
                            />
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
      )}

      <ClienteFormModal aberto={formAberto} cliente={editando} onFechar={() => setFormAberto(false)} />

      <PainelCliente
        cliente={formAberto ? null : painelCliente}
        resumo={painelCliente ? resumoDe(painelCliente.id) : RESUMO_VAZIO}
        onFechar={() => setPainelId(null)}
        onEditar={() => painelCliente && abrirEdicao(painelCliente)}
      />

      <ConfirmModal
        aberto={!!excluir}
        titulo="Excluir cliente?"
        perigo
        rotuloConfirmar="Excluir"
        ocupado={excluindo}
        onFechar={() => setExcluir(null)}
        onConfirmar={confirmarExclusao}
        mensagem={
          <p>
            <strong>{excluir?.nome}</strong> será removido do cadastro
            {fonte.modo === 'crm'
              ? ' (clientes.txt do CRM)'
              : fonte.modo === 'supabase'
                ? ' do banco na nuvem'
                : ' deste navegador'}
            . Esta ação não pode ser desfeita.
          </p>
        }
      />
    </>
  )
}
