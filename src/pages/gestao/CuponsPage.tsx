import { Pencil, Plus, TicketPercent, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  Botao,
  Campo,
  Card,
  ConfirmModal,
  EmptyState,
  ErroBox,
  formatBRL,
  Interruptor,
  Modal,
  PageHeader,
  Spinner,
  StatusBadge,
  type TomBadge,
} from '@/components/gestao/ui'
import { useToast } from '@/context/ToastContext'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { formatarDataBR, hojeISO } from '@/gestao/data/format'
import type { Cupom, CupomInput, TipoCupom } from '@/gestao/data/types'
import { cx } from '@/utils/format'

/* ───────────── Regras de exibição ───────────── */

type Situacao = 'ativo' | 'inativo' | 'agendado' | 'expirado' | 'esgotado'

const ROTULO_SITUACAO: Record<Situacao, string> = {
  ativo: 'Ativo',
  inativo: 'Desativado',
  agendado: 'Agendado',
  expirado: 'Expirado',
  esgotado: 'Esgotado',
}
const TOM_SITUACAO: Record<Situacao, TomBadge> = {
  ativo: 'ok',
  inativo: 'neutro',
  agendado: 'info',
  expirado: 'perigo',
  esgotado: 'alerta',
}

function situacao(c: Cupom, hoje = hojeISO()): Situacao {
  if (!c.ativo) return 'inativo'
  if (c.fim && hoje > c.fim) return 'expirado'
  if (c.limiteUsos != null && c.usos >= c.limiteUsos) return 'esgotado'
  if (c.inicio && hoje < c.inicio) return 'agendado'
  return 'ativo'
}

/** "10% OFF" ou "R$ 20,00 OFF" */
export function textoDesconto(c: Pick<Cupom, 'tipo' | 'valor'>): string {
  return c.tipo === 'percentual'
    ? `${c.valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% OFF`
    : `${formatBRL(c.valor)} OFF`
}

function textoValidade(c: Cupom): string {
  if (c.inicio && c.fim) return `${formatarDataBR(c.inicio)} a ${formatarDataBR(c.fim)}`
  if (c.fim) return `até ${formatarDataBR(c.fim)}`
  if (c.inicio) return `a partir de ${formatarDataBR(c.inicio)}`
  return 'Sem prazo'
}

/** Código no padrão da loja: só letras e números, MAIÚSCULAS, até 20 caracteres. */
const normalizarCodigo = (v: string): string =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 20)

/* ───────────── Formulário ───────────── */

interface Rascunho {
  codigo: string
  descricao: string
  tipo: TipoCupom
  valor: string
  valorMinimo: string
  inicio: string
  fim: string
  limiteUsos: string
  ativo: boolean
}

const VAZIO: Rascunho = {
  codigo: '',
  descricao: '',
  tipo: 'percentual',
  valor: '',
  valorMinimo: '',
  inicio: '',
  fim: '',
  limiteUsos: '',
  ativo: true,
}

const numero = (v: string): number => Number(String(v).replace(',', '.'))

function rascunhoDe(c: Cupom): Rascunho {
  return {
    codigo: c.codigo,
    descricao: c.descricao,
    tipo: c.tipo,
    valor: String(c.valor).replace('.', ','),
    valorMinimo: c.valorMinimo ? String(c.valorMinimo).replace('.', ',') : '',
    inicio: c.inicio ?? '',
    fim: c.fim ?? '',
    limiteUsos: c.limiteUsos == null ? '' : String(c.limiteUsos),
    ativo: c.ativo,
  }
}

type Erros = Partial<Record<keyof Rascunho, string>>

function validar(r: Rascunho): Erros {
  const e: Erros = {}
  if (!/^[A-Z0-9]{3,20}$/.test(r.codigo)) e.codigo = 'Use de 3 a 20 letras ou números (ex.: BEMVINDO10).'
  const valor = numero(r.valor)
  if (!r.valor.trim() || !Number.isFinite(valor) || valor <= 0) e.valor = 'Informe o desconto.'
  else if (r.tipo === 'percentual' && valor > 100) e.valor = 'De 1% a 100%.'
  else if (valor > 99999) e.valor = 'Valor fora do limite.'
  if (r.valorMinimo.trim()) {
    const m = numero(r.valorMinimo)
    if (!Number.isFinite(m) || m < 0) e.valorMinimo = 'Valor inválido.'
  }
  if (r.inicio && r.fim && r.fim < r.inicio) e.fim = 'A data final não pode ser anterior à inicial.'
  if (r.limiteUsos.trim() && !/^[1-9]\d{0,6}$/.test(r.limiteUsos.trim())) e.limiteUsos = 'Número inteiro a partir de 1.'
  return e
}

function paraInput(r: Rascunho): CupomInput {
  return {
    codigo: r.codigo,
    descricao: r.descricao.trim(),
    tipo: r.tipo,
    valor: Math.round(numero(r.valor) * 100) / 100,
    valorMinimo: r.valorMinimo.trim() ? Math.round(numero(r.valorMinimo) * 100) / 100 : 0,
    inicio: r.inicio || null,
    fim: r.fim || null,
    limiteUsos: r.limiteUsos.trim() ? Number(r.limiteUsos.trim()) : null,
    ativo: r.ativo,
  }
}

/* ───────────── Página ───────────── */

export default function CuponsPage() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const suportado = !!fonte.listarCupons && !!fonte.salvarCupom

  const { dados, erro, carregando, recarregar } = useDadosGestao(async (f) => (f.listarCupons ? f.listarCupons() : null))

  const [editando, setEditando] = useState<Cupom | 'novo' | null>(null)
  const [rascunho, setRascunho] = useState<Rascunho>(VAZIO)
  const [tocado, setTocado] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erroForm, setErroForm] = useState<string | null>(null)
  const [excluir, setExcluir] = useState<Cupom | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)

  const erros = validar(rascunho)
  const errosVisiveis: Erros = tocado ? erros : {}
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setRascunho((r) => ({ ...r, [k]: v }))

  function abrir(c: Cupom | 'novo') {
    setEditando(c)
    setRascunho(c === 'novo' ? VAZIO : rascunhoDe(c))
    setTocado(false)
    setErroForm(null)
  }

  async function salvar(e?: FormEvent) {
    e?.preventDefault()
    if (!fonte.salvarCupom || !editando) return
    setTocado(true)
    if (Object.keys(erros).length) return
    setSalvando(true)
    setErroForm(null)
    try {
      const c = await fonte.salvarCupom(paraInput(rascunho), editando === 'novo' ? undefined : editando.id)
      alterou()
      setEditando(null)
      show({
        title: editando === 'novo' ? 'Cupom criado' : 'Cupom atualizado',
        message: `${c.codigo}: ${textoDesconto(c)}${c.ativo ? '' : ' (desativado)'}.`,
        tone: 'success',
      })
    } catch (err) {
      setErroForm(mensagemErro(err))
    } finally {
      setSalvando(false)
    }
  }

  async function alternar(c: Cupom) {
    if (!fonte.salvarCupom) return
    setOcupado(c.id)
    try {
      const { id: _id, usos: _usos, criadoEm: _criado, ...input } = c
      await fonte.salvarCupom({ ...input, ativo: !c.ativo }, c.id)
      alterou()
      show({ title: c.ativo ? 'Cupom desativado' : 'Cupom ativado', message: c.codigo, tone: 'success' })
    } catch (err) {
      show({ title: 'Não foi possível alterar o cupom', message: mensagemErro(err), tone: 'error' })
    } finally {
      setOcupado(null)
    }
  }

  async function confirmarExclusao() {
    if (!fonte.excluirCupom || !excluir) return
    setOcupado(excluir.id)
    try {
      await fonte.excluirCupom(excluir.id)
      alterou()
      show({ title: 'Cupom excluído', message: excluir.codigo, tone: 'success' })
      setExcluir(null)
    } catch (err) {
      show({ title: 'Não foi possível excluir', message: mensagemErro(err), tone: 'error' })
    } finally {
      setOcupado(null)
    }
  }

  const cabecalho = (
    <PageHeader
      titulo="Cupons de desconto"
      subtitulo="O cliente digita o código na sacola ou na finalização do pedido e o desconto é aplicado na hora. Códigos sempre em MAIÚSCULAS."
      acoes={
        suportado ? (
          <Botao variante="primario" icone={<Plus size={15} aria-hidden />} onClick={() => abrir('novo')}>
            Novo cupom
          </Botao>
        ) : undefined
      }
    />
  )

  if (!suportado) {
    return (
      <>
        {cabecalho}
        <EmptyState
          icone={<TicketPercent size={22} />}
          titulo="Disponível no modo banco na nuvem"
          texto="Os cupons ficam gravados no banco na nuvem, que também valida o desconto nos pedidos do site."
          acoes={
            <Botao variante="primario" to="/gestao/configuracoes">
              Ir para Configurações
            </Botao>
          }
        />
      </>
    )
  }

  if (carregando && !dados) return (<>{cabecalho}<Spinner rotulo="Carregando cupons…" /></>)
  if (erro && !dados) return (<>{cabecalho}<ErroBox mensagem={erro} onTentar={recarregar} /></>)

  const cupons = dados ?? []
  const hoje = hojeISO()
  const valorPrevia = numero(rascunho.valor)

  return (
    <>
      {cabecalho}

      <Card semEspaco>
        {!cupons.length ? (
          <EmptyState
            icone={<TicketPercent size={22} />}
            titulo="Nenhum cupom ainda"
            texto="Crie um cupom (ex.: BEMVINDO10 com 10% de desconto) e divulgue o código para seus clientes."
            acoes={
              <Botao variante="primario" icone={<Plus size={15} aria-hidden />} onClick={() => abrir('novo')}>
                Criar o primeiro cupom
              </Botao>
            }
          />
        ) : (
          <div className="gst-table-wrap">
            <table className="gst-table gst-table--stack">
              <caption className="sr-only">Cupons de desconto</caption>
              <thead>
                <tr>
                  <th scope="col">Cupom</th>
                  <th scope="col">Desconto</th>
                  <th scope="col">Compra mínima</th>
                  <th scope="col">Validade</th>
                  <th scope="col" className="gst-num">Usos</th>
                  <th scope="col">Situação</th>
                  <th scope="col" className="gst-actions-col"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {cupons.map((c) => {
                  const s = situacao(c, hoje)
                  return (
                    <tr key={c.id} className={s !== 'ativo' && s !== 'agendado' ? 'is-muted' : undefined}>
                      <td data-label="Cupom">
                        <code className="gst-cupom-codigo">{c.codigo}</code>
                        {c.descricao && <span className="gst-venda-sub gst-cupom-desc">{c.descricao}</span>}
                      </td>
                      <td data-label="Desconto"><strong>{textoDesconto(c)}</strong></td>
                      <td data-label="Compra mínima">{c.valorMinimo > 0 ? formatBRL(c.valorMinimo) : <span className="gst-muted">Sem mínimo</span>}</td>
                      <td data-label="Validade">{textoValidade(c)}</td>
                      <td data-label="Usos" className="gst-num">
                        {c.usos}
                        {c.limiteUsos != null && <span className="gst-muted"> / {c.limiteUsos}</span>}
                      </td>
                      <td data-label="Situação">
                        <StatusBadge tom={TOM_SITUACAO[s]}>{ROTULO_SITUACAO[s]}</StatusBadge>
                      </td>
                      <td className="gst-actions-col">
                        <div className="gst-row-actions">
                          <Botao tamanho="sm" variante="fantasma" icone={<Pencil size={14} aria-hidden />} onClick={() => abrir(c)} aria-label={`Editar ${c.codigo}`}>
                            Editar
                          </Botao>
                          <Botao tamanho="sm" variante="fantasma" carregando={ocupado === c.id} onClick={() => alternar(c)}>
                            {c.ativo ? 'Desativar' : 'Ativar'}
                          </Botao>
                          {c.usos === 0 && (
                            <Botao
                              tamanho="sm"
                              variante="fantasma"
                              icone={<Trash2 size={14} aria-hidden />}
                              disabled={ocupado === c.id}
                              onClick={() => setExcluir(c)}
                              aria-label={`Excluir ${c.codigo}`}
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

      <Modal
        aberto={editando !== null}
        titulo={editando === 'novo' ? 'Novo cupom' : `Editar ${editando?.codigo ?? ''}`}
        onFechar={() => setEditando(null)}
        bloquearFechar={salvando}
        rodape={
          <>
            <Botao variante="fantasma" onClick={() => setEditando(null)} disabled={salvando}>
              Cancelar
            </Botao>
            <Botao variante="primario" onClick={() => void salvar()} carregando={salvando}>
              {editando === 'novo' ? 'Criar cupom' : 'Salvar'}
            </Botao>
          </>
        }
      >
        <form className="gst-cupom-form" onSubmit={salvar} noValidate>
          <Campo
            rotulo="Código"
            obrigatorio
            value={rascunho.codigo}
            onChange={(e) => set('codigo', normalizarCodigo(e.target.value))}
            placeholder="BEMVINDO10"
            autoComplete="off"
            spellCheck={false}
            maxLength={20}
            className="gst-cupom-campo-codigo"
            erro={errosVisiveis.codigo}
            dica="Só letras e números, sem espaços. Fica em maiúsculas automaticamente."
            data-autofocus
          />
          <Campo
            rotulo="Descrição (opcional)"
            value={rascunho.descricao}
            onChange={(e) => set('descricao', e.target.value.slice(0, 120))}
            placeholder="Ex.: 10% na primeira compra"
          />

          <div className="gst-trocas-tipo" role="radiogroup" aria-label="Tipo de desconto">
            {(
              [
                ['percentual', 'Percentual', 'Ex.: 10% sobre o valor dos produtos.'],
                ['valor', 'Valor fixo', 'Ex.: R$ 20,00 de desconto.'],
              ] as const
            ).map(([valor, rotulo, texto]) => (
              <label key={valor} className={cx('gst-trocas-opcao', rascunho.tipo === valor && 'is-ativo')}>
                <input type="radio" name="tipoCupom" checked={rascunho.tipo === valor} onChange={() => set('tipo', valor)} />
                <span>
                  <strong>{rotulo}</strong>
                  <small>{texto}</small>
                </span>
              </label>
            ))}
          </div>

          <div className="gst-venda-grid2">
            <Campo
              rotulo={rascunho.tipo === 'percentual' ? 'Desconto (%)' : 'Desconto (R$)'}
              obrigatorio
              inputMode="decimal"
              value={rascunho.valor}
              onChange={(e) => set('valor', e.target.value.replace(/[^\d,.]/g, ''))}
              placeholder={rascunho.tipo === 'percentual' ? '10' : '20,00'}
              erro={errosVisiveis.valor}
            />
            <Campo
              rotulo="Compra mínima (R$)"
              inputMode="decimal"
              value={rascunho.valorMinimo}
              onChange={(e) => set('valorMinimo', e.target.value.replace(/[^\d,.]/g, ''))}
              placeholder="Sem mínimo"
              erro={errosVisiveis.valorMinimo}
            />
            <Campo rotulo="Válido a partir de" type="date" value={rascunho.inicio} onChange={(e) => set('inicio', e.target.value)} dica="Vazio = já vale." />
            <Campo rotulo="Válido até" type="date" value={rascunho.fim} min={rascunho.inicio || undefined} onChange={(e) => set('fim', e.target.value)} erro={errosVisiveis.fim} dica="Vazio = sem prazo." />
            <Campo
              rotulo="Limite de usos"
              inputMode="numeric"
              value={rascunho.limiteUsos}
              onChange={(e) => set('limiteUsos', e.target.value.replace(/\D/g, '').slice(0, 7))}
              placeholder="Ilimitado"
              erro={errosVisiveis.limiteUsos}
              dica={editando && editando !== 'novo' ? `Já usado ${editando.usos} ${editando.usos === 1 ? 'vez' : 'vezes'}.` : 'Total de pedidos que podem usar o cupom.'}
            />
          </div>
          <Interruptor rotulo="Cupom ativo" descricao="Desativado, o código deixa de funcionar no site." checked={rascunho.ativo} onChange={(v) => set('ativo', v)} />

          {/^[A-Z0-9]{3,20}$/.test(rascunho.codigo) && valorPrevia > 0 && (
            <p className="gst-cupom-previa">
              <TicketPercent size={15} aria-hidden /> Na sacola o cliente verá: <code className="gst-cupom-codigo">{rascunho.codigo}</code>{' '}
              <strong>{textoDesconto({ tipo: rascunho.tipo, valor: valorPrevia })}</strong>
              {numero(rascunho.valorMinimo) > 0 && ` em compras a partir de ${formatBRL(numero(rascunho.valorMinimo))}`}
            </p>
          )}
          {erroForm && <p className="gst-venda-erro" role="alert">{erroForm}</p>}
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
      </Modal>

      <ConfirmModal
        aberto={excluir !== null}
        titulo="Excluir cupom"
        mensagem={<>O cupom <strong>{excluir?.codigo}</strong> nunca foi usado e será excluído. Esta ação não pode ser desfeita.</>}
        rotuloConfirmar="Excluir"
        perigo
        ocupado={ocupado === excluir?.id}
        onConfirmar={() => void confirmarExclusao()}
        onFechar={() => setExcluir(null)}
      />
    </>
  )
}
