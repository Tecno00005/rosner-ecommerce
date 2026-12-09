import { AlertTriangle, ImagePlus, Palette, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { sized } from '@/data/images'
import { cx } from '@/utils/format'
import { luminancia, type CorNomeada } from './cores'
import SeletorCor from './SeletorCor'

/* ───────────── Modelo de edição ───────────── */

export interface TamanhoEdit {
  chave: string
  /** maiúsculo; '' = tamanho único */
  tamanho: string
  /** texto do campo (só dígitos) */
  estoque: string
  /** quantidade que veio do banco (null = tamanho novo) — só reenvia se mudou */
  original: number | null
}

export interface CorEdit {
  chave: string
  /** id no banco (null = cor nova, ainda não salva) */
  id: number | null
  nome: string
  hex: string
  tamanhos: TamanhoEdit[]
}

/** Foto da fila de envio (mesma estrutura da página do produto). */
export interface FotoFila {
  chave: string
  arquivo: File
  preview: string
  estado: 'fila' | 'enviando' | 'erro'
  erro?: string
  podeTentar: boolean
}

export interface FotoSalva {
  src: string
  arquivo: string
}

let seq = 0
export const novaChave = (prefixo: string) => `${prefixo}-${++seq}`

export const PRESETS_TAMANHO: Array<{ rotulo: string; tamanhos: string[] }> = [
  { rotulo: 'P ao GG', tamanhos: ['P', 'M', 'G', 'GG'] },
  { rotulo: 'PP ao XG', tamanhos: ['PP', 'P', 'M', 'G', 'GG', 'XG'] },
  { rotulo: '38 ao 46', tamanhos: ['38', '40', '42', '44', '46'] },
  { rotulo: 'Único', tamanhos: ['ÚNICO'] },
]

export const MAX_CORES = 20
export const MAX_TAMANHOS = 30
export const MAX_QTD = 99999

export const totalGrade = (grade: CorEdit[]): number =>
  grade.reduce((s, c) => s + c.tamanhos.reduce((t, x) => t + (Number(x.estoque) || 0), 0), 0)

/** Erros por cor/tamanho. Chaves: 'grade', cor.chave, `${cor.chave}:${tam.chave}`. */
export function validarGrade(grade: CorEdit[]): Record<string, string> {
  const erros: Record<string, string> = {}
  if (!grade.length) erros.grade = 'Adicione pelo menos uma cor (ou desligue “Tem cores e tamanhos”).'
  if (grade.length > MAX_CORES) erros.grade = `Máximo de ${MAX_CORES} cores por produto.`
  const nomes = new Set<string>()
  for (const c of grade) {
    const nome = c.nome.trim().toLowerCase()
    if (!nome) erros[c.chave] = 'Escolha a cor.'
    else if (nomes.has(nome)) erros[c.chave] = `A cor “${c.nome}” está repetida.`
    nomes.add(nome)
    if (!c.tamanhos.length) erros[c.chave] = erros[c.chave] ?? 'Adicione pelo menos um tamanho a esta cor.'
    if (c.tamanhos.length > MAX_TAMANHOS) erros[c.chave] = `Máximo de ${MAX_TAMANHOS} tamanhos por cor.`
    const vistos = new Set<string>()
    for (const t of c.tamanhos) {
      if (vistos.has(t.tamanho)) erros[`${c.chave}:${t.chave}`] = 'Tamanho repetido.'
      vistos.add(t.tamanho)
      if (!/^\d+$/.test(t.estoque) || Number(t.estoque) > MAX_QTD) erros[`${c.chave}:${t.chave}`] = 'Quantidade inválida.'
    }
  }
  return erros
}

const rotuloTamanho = (t: string) => t || 'Único'

/* ───────────── Editor ───────────── */

export default function GradeEditor({
  grade,
  onChange,
  erros,
  bloqueado,
  fotosSalvas,
  fila,
  produtoSalvo,
  onAdicionarFotos,
  onRemoverFoto,
  onDescartarFoto,
  onTentarFoto,
  enviando,
}: {
  grade: CorEdit[]
  onChange: (g: CorEdit[]) => void
  erros: Record<string, string>
  bloqueado: boolean
  fotosSalvas: (cor: CorEdit) => FotoSalva[]
  /** fila de fotos de cada cor (pela chave da cor) */
  fila: (cor: CorEdit) => FotoFila[]
  /** o produto já existe no banco (senão as fotos sobem ao salvar) */
  produtoSalvo: boolean
  onAdicionarFotos: (cor: CorEdit, arquivos: File[]) => void
  onRemoverFoto: (foto: FotoSalva, cor: CorEdit) => void
  onDescartarFoto: (chave: string) => void
  onTentarFoto: (item: FotoFila, cor: CorEdit) => void
  enviando: boolean
}) {
  const [seletor, setSeletor] = useState<{ chave: string | null } | null>(null)
  const corDoSeletor = seletor?.chave ? grade.find((c) => c.chave === seletor.chave) ?? null : null

  const atualizar = (chave: string, mudar: (c: CorEdit) => CorEdit) =>
    onChange(grade.map((c) => (c.chave === chave ? mudar(c) : c)))

  function escolherCor(cor: CorNomeada) {
    if (seletor?.chave) {
      atualizar(seletor.chave, (c) => ({ ...c, nome: cor.nome, hex: cor.hex }))
    } else {
      // cor nova já vem com os tamanhos da última cor (o mais comum é repetir a grade)
      const modelo = grade[grade.length - 1]
      const tamanhos: TamanhoEdit[] = (modelo?.tamanhos.map((t) => t.tamanho) ?? ['P', 'M', 'G', 'GG']).map((t) => ({
        chave: novaChave('t'),
        tamanho: t,
        estoque: '0',
        original: null,
      }))
      onChange([...grade, { chave: novaChave('c'), id: null, nome: cor.nome, hex: cor.hex, tamanhos }])
    }
    setSeletor(null)
  }

  const total = totalGrade(grade)

  return (
    <div className="gst-grade">
      {erros.grade && (
        <p className="gst-grade__erro" role="alert">
          <AlertTriangle size={14} aria-hidden /> {erros.grade}
        </p>
      )}

      {grade.map((cor) => (
        <CartaoCor
          key={cor.chave}
          cor={cor}
          erros={erros}
          bloqueado={bloqueado}
          onTrocarCor={() => setSeletor({ chave: cor.chave })}
          onMudar={(c) => atualizar(cor.chave, () => c)}
          onRemover={() => onChange(grade.filter((c) => c.chave !== cor.chave))}
          fotos={fotosSalvas(cor)}
          fila={fila(cor)}
          produtoSalvo={produtoSalvo}
          onAdicionarFotos={(arqs) => onAdicionarFotos(cor, arqs)}
          onRemoverFoto={(f) => onRemoverFoto(f, cor)}
          onDescartarFoto={onDescartarFoto}
          onTentarFoto={(item) => onTentarFoto(item, cor)}
          enviando={enviando}
        />
      ))}

      <div className="gst-grade__rodape">
        <button
          type="button"
          className="gst-grade__add"
          onClick={() => setSeletor({ chave: null })}
          disabled={bloqueado || grade.length >= MAX_CORES}
        >
          <Plus size={16} aria-hidden /> Adicionar cor
        </button>
        <p className="gst-grade__total" aria-live="polite">
          Total: <strong>{total}</strong> {total === 1 ? 'peça' : 'peças'} em {grade.length}{' '}
          {grade.length === 1 ? 'cor' : 'cores'}
        </p>
      </div>

      <SeletorCor
        aberto={!!seletor}
        atual={corDoSeletor ? { nome: corDoSeletor.nome, hex: corDoSeletor.hex } : null}
        nomesUsados={grade.filter((c) => c.chave !== seletor?.chave).map((c) => c.nome)}
        onEscolher={escolherCor}
        onFechar={() => setSeletor(null)}
      />
    </div>
  )
}

/* ───────────── Cartão de uma cor ───────────── */

function CartaoCor({
  cor,
  erros,
  bloqueado,
  onTrocarCor,
  onMudar,
  onRemover,
  fotos,
  fila,
  produtoSalvo,
  onAdicionarFotos,
  onRemoverFoto,
  onDescartarFoto,
  onTentarFoto,
  enviando,
}: {
  cor: CorEdit
  erros: Record<string, string>
  bloqueado: boolean
  onTrocarCor: () => void
  onMudar: (c: CorEdit) => void
  onRemover: () => void
  fotos: FotoSalva[]
  fila: FotoFila[]
  produtoSalvo: boolean
  onAdicionarFotos: (arquivos: File[]) => void
  onRemoverFoto: (f: FotoSalva) => void
  onDescartarFoto: (chave: string) => void
  onTentarFoto: (item: FotoFila) => void
  enviando: boolean
}) {
  const [outro, setOutro] = useState('')
  const [arrastando, setArrastando] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const subtotal = cor.tamanhos.reduce((s, t) => s + (Number(t.estoque) || 0), 0)
  const claro = luminancia(cor.hex) > 0.75

  function adicionarTamanhos(lista: string[]) {
    const novos = [...cor.tamanhos]
    for (const bruto of lista) {
      const t = bruto.replace(/\s+/g, ' ').replace(/[;|]/g, '').trim().toUpperCase().slice(0, 30)
      const final = t === 'ÚNICO' || t === 'UNICO' || t === 'U' ? 'ÚNICO' : t
      if (!final || novos.some((x) => x.tamanho === final) || novos.length >= MAX_TAMANHOS) continue
      novos.push({ chave: novaChave('t'), tamanho: final, estoque: '0', original: null })
    }
    onMudar({ ...cor, tamanhos: novos })
  }

  const mudarQtd = (chave: string, valor: string) =>
    onMudar({
      ...cor,
      tamanhos: cor.tamanhos.map((t) => (t.chave === chave ? { ...t, estoque: valor.replace(/\D/g, '').slice(0, 5) } : t)),
    })

  const soltar = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setArrastando(false)
    if (!bloqueado) onAdicionarFotos(Array.from(e.dataTransfer.files))
  }

  return (
    <section className={cx('gst-gcor', erros[cor.chave] && 'has-error')} aria-label={`Cor ${cor.nome || 'sem nome'}`}>
      <header className="gst-gcor__topo">
        <button
          type="button"
          className={cx('gst-gcor__amostra', claro && 'is-clara')}
          style={{ background: cor.hex }}
          onClick={onTrocarCor}
          disabled={bloqueado}
          aria-label={`Trocar a cor ${cor.nome}`}
          title="Trocar cor"
        >
          <Palette size={15} aria-hidden style={{ color: luminancia(cor.hex) > 0.5 ? '#111' : '#fff' }} />
        </button>
        <div className="gst-gcor__nome">
          <label className="sr-only" htmlFor={`nome-${cor.chave}`}>
            Nome da cor
          </label>
          <input
            id={`nome-${cor.chave}`}
            className="gst-input gst-input--sm"
            value={cor.nome}
            maxLength={30}
            disabled={bloqueado}
            onChange={(e) => onMudar({ ...cor, nome: e.target.value.replace(/[;|]/g, '') })}
          />
          <span className="gst-gcor__hex">{cor.hex}</span>
        </div>
        <span className="gst-gcor__sub">
          {subtotal} {subtotal === 1 ? 'peça' : 'peças'}
        </span>
        <button
          type="button"
          className="gst-gcor__remover"
          onClick={onRemover}
          disabled={bloqueado}
          aria-label={`Remover a cor ${cor.nome}`}
          title="Remover cor"
        >
          <Trash2 size={15} aria-hidden />
        </button>
      </header>

      {erros[cor.chave] && (
        <p className="gst-grade__erro" role="alert">
          <AlertTriangle size={13} aria-hidden /> {erros[cor.chave]}
        </p>
      )}

      <div className="gst-gcor__corpo">
        <div className="gst-gcor__tamanhos">
          <p className="gst-gcor__titulo">Quantidade por tamanho</p>
          {cor.tamanhos.length > 0 ? (
            <ul className="gst-gtam">
              {cor.tamanhos.map((t) => {
                const erro = erros[`${cor.chave}:${t.chave}`]
                return (
                  <li key={t.chave} className={cx('gst-gtam__item', erro && 'has-error', t.estoque === '0' && 'is-zero')}>
                    <label htmlFor={`qtd-${t.chave}`} className="gst-gtam__rotulo">
                      {rotuloTamanho(t.tamanho)}
                    </label>
                    <input
                      id={`qtd-${t.chave}`}
                      className="gst-input gst-input--sm gst-gtam__qtd"
                      inputMode="numeric"
                      value={t.estoque}
                      disabled={bloqueado}
                      aria-invalid={erro ? true : undefined}
                      aria-label={`Quantidade de ${cor.nome} tamanho ${rotuloTamanho(t.tamanho)}`}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => mudarQtd(t.chave, e.target.value)}
                      onBlur={() => !t.estoque && mudarQtd(t.chave, '0')}
                    />
                    <button
                      type="button"
                      className="gst-gtam__x"
                      onClick={() => onMudar({ ...cor, tamanhos: cor.tamanhos.filter((x) => x.chave !== t.chave) })}
                      disabled={bloqueado}
                      aria-label={`Remover o tamanho ${rotuloTamanho(t.tamanho)} de ${cor.nome}`}
                      title="Remover tamanho"
                    >
                      <X size={12} aria-hidden />
                    </button>
                    {erro && <span className="gst-gtam__erro">{erro}</span>}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="gst-muted gst-gcor__vazio">Nenhum tamanho. Use um atalho abaixo ou digite.</p>
          )}
          <div className="gst-gcor__atalhos">
            {PRESETS_TAMANHO.map((p) => (
              <button
                key={p.rotulo}
                type="button"
                className="gst-chip-btn"
                onClick={() => adicionarTamanhos(p.tamanhos)}
                disabled={bloqueado}
              >
                + {p.rotulo}
              </button>
            ))}
            <span className="gst-gcor__outro">
              <label className="sr-only" htmlFor={`outro-${cor.chave}`}>
                Outro tamanho para {cor.nome}
              </label>
              <input
                id={`outro-${cor.chave}`}
                className="gst-input gst-input--sm"
                placeholder="Outro (ex.: 48)"
                value={outro}
                maxLength={30}
                disabled={bloqueado}
                onChange={(e) => setOutro(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    adicionarTamanhos(outro.split(/[,;]/))
                    setOutro('')
                  }
                }}
              />
              <button
                type="button"
                className="gst-chip-btn"
                disabled={bloqueado || !outro.trim()}
                onClick={() => {
                  adicionarTamanhos(outro.split(/[,;]/))
                  setOutro('')
                }}
              >
                Adicionar
              </button>
            </span>
          </div>
        </div>

        <div
          className={cx('gst-gcor__fotos', arrastando && 'is-over')}
          onDragEnter={(e) => {
            e.preventDefault()
            if (!bloqueado) setArrastando(true)
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false)
          }}
          onDrop={soltar}
        >
          <p className="gst-gcor__titulo">Fotos desta cor</p>
          <ul className="gst-gfotos">
            {fotos.map((f, i) => (
              <li key={f.arquivo} className="gst-gfoto">
                <img src={sized(f.src, 240, 70)} alt={`Foto ${i + 1} da cor ${cor.nome}`} loading="lazy" />
                {i === 0 && <span className="gst-gfoto__tag">Capa</span>}
                <button
                  type="button"
                  className="gst-gfoto__btn"
                  onClick={() => onRemoverFoto(f)}
                  disabled={bloqueado || enviando}
                  aria-label={`Remover foto ${i + 1} da cor ${cor.nome}`}
                >
                  <Trash2 size={13} aria-hidden />
                </button>
              </li>
            ))}
            {fila.map((item) => (
              <li key={item.chave} className={cx('gst-gfoto', 'is-pending', item.estado === 'erro' && 'is-error')}>
                {item.preview && <img src={item.preview} alt={`Pré-visualização de ${item.arquivo.name}`} />}
                <span className="gst-gfoto__status">
                  {item.estado === 'fila' && (produtoSalvo && cor.id ? 'Na fila' : 'Sobe ao salvar')}
                  {item.estado === 'enviando' && 'Enviando…'}
                  {item.estado === 'erro' && (
                    <>
                      <AlertTriangle size={12} aria-hidden /> {item.erro}
                    </>
                  )}
                </span>
                <span className="gst-gfoto__acoes">
                  {item.estado === 'erro' && item.podeTentar && produtoSalvo && cor.id && (
                    <button type="button" className="gst-gfoto__btn" onClick={() => onTentarFoto(item)} aria-label="Tentar de novo">
                      <RotateCcw size={13} aria-hidden />
                    </button>
                  )}
                  {item.estado !== 'enviando' && (
                    <button type="button" className="gst-gfoto__btn" onClick={() => onDescartarFoto(item.chave)} aria-label={`Descartar ${item.arquivo.name}`}>
                      <X size={13} aria-hidden />
                    </button>
                  )}
                </span>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="gst-gfoto gst-gfoto--add"
                onClick={() => input.current?.click()}
                disabled={bloqueado}
                aria-label={`Enviar fotos da cor ${cor.nome}`}
              >
                <ImagePlus size={20} aria-hidden />
                <span>Enviar fotos</span>
              </button>
            </li>
          </ul>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            hidden
            tabIndex={-1}
            onChange={(e) => {
              if (e.target.files) onAdicionarFotos(Array.from(e.target.files))
              e.target.value = ''
            }}
          />
          <p className="gst-field__hint">A 1ª foto é a capa da cor na loja. Arraste arquivos para cá.</p>
        </div>
      </div>
    </section>
  )
}
