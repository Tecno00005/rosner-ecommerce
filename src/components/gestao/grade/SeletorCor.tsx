import { Check, Pipette } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Botao, Modal } from '@/components/gestao/ui'
import { cx } from '@/utils/format'
import {
  CORES_PADRAO,
  corPadraoMaisProxima,
  corPadraoPorNome,
  hexParaRgb,
  hslParaRgb,
  luminancia,
  normalizarHex,
  rgbParaHex,
  rgbParaHsl,
  type CorNomeada,
  type Hsl,
} from './cores'

/** API do conta-gotas (Chrome/Edge). */
interface EyeDropperCtor {
  new (): { open(): Promise<{ sRGBHex: string }> }
}
const EyeDropperApi = (globalThis as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper

type Aba = 'padrao' | 'personalizada'

/**
 * Escolha de cor da variação: grade de cores padrão (com nome) ou cor personalizada, num seletor
 * igual ao "Mais cores…" do Excel — quadro de tons, barra de luminosidade, campos Vermelho/Verde/Azul
 * e Hex, prévia Nova × Atual — e conta-gotas para copiar o tom de uma foto na tela.
 */
export default function SeletorCor({
  aberto,
  atual,
  nomesUsados,
  onEscolher,
  onFechar,
}: {
  aberto: boolean
  /** Cor atual da variação (null = cor nova) */
  atual: CorNomeada | null
  /** Nomes já usados por OUTRAS cores do produto (não pode repetir) */
  nomesUsados: string[]
  onEscolher: (cor: CorNomeada) => void
  onFechar: () => void
}) {
  const [aba, setAba] = useState<Aba>('padrao')
  const [hsl, setHsl] = useState<Hsl>({ h: 0, s: 0, l: 7 })
  const [hexTxt, setHexTxt] = useState('#111111')
  const [nome, setNome] = useState('')
  const [nomeEditado, setNomeEditado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const nomeId = useId()

  // ao abrir: começa na aba certa (cor fora da paleta = personalizada) com a cor atual carregada
  useEffect(() => {
    if (!aberto) return
    const base = atual ?? { nome: '', hex: '#111111' }
    const padrao = atual ? corPadraoPorNome(atual.nome) : undefined
    setAba(atual && (!padrao || padrao.hex !== atual.hex.toUpperCase()) ? 'personalizada' : 'padrao')
    setHsl(rgbParaHsl(hexParaRgb(base.hex)))
    setHexTxt(base.hex.toUpperCase())
    setNome(base.nome)
    setNomeEditado(!!atual)
    setErro(null)
  }, [aberto, atual])

  const hex = rgbParaHex(hslParaRgb(hsl))
  const rgb = hexParaRgb(hex)

  const usado = (n: string) => nomesUsados.some((u) => u.trim().toLowerCase() === n.trim().toLowerCase())

  function aplicarHex(novo: string, mexeuNoNome = false) {
    const h = normalizarHex(novo)
    if (!h) return
    setHsl(rgbParaHsl(hexParaRgb(h)))
    setHexTxt(h)
    // o nome acompanha a cor mais próxima até o usuário digitar um nome próprio
    if (!nomeEditado && !mexeuNoNome) setNome(corPadraoMaisProxima(h).nome)
  }

  function mudarHsl(novo: Hsl) {
    setHsl(novo)
    const h = rgbParaHex(hslParaRgb(novo))
    setHexTxt(h)
    if (!nomeEditado) setNome(corPadraoMaisProxima(h).nome)
  }

  function mudarCanal(canal: 'r' | 'g' | 'b', valor: string) {
    const n = Math.min(255, Math.max(0, Number(valor.replace(/\D/g, '')) || 0))
    aplicarHex(rgbParaHex({ ...rgb, [canal]: n }))
  }

  async function contaGotas() {
    if (!EyeDropperApi) return
    try {
      const r = await new EyeDropperApi().open()
      setAba('personalizada')
      aplicarHex(r.sRGBHex)
    } catch {
      /* cancelado (Esc) */
    }
  }

  function escolherPadrao(c: CorNomeada) {
    if (usado(c.nome) && c.nome.toLowerCase() !== atual?.nome.toLowerCase()) {
      setErro(`Este produto já tem a cor "${c.nome}".`)
      return
    }
    onEscolher(c)
  }

  function confirmarPersonalizada() {
    const n = nome.replace(/\s+/g, ' ').trim()
    if (!n) {
      setErro('Dê um nome para a cor (ex.: Azul petróleo).')
      document.getElementById(nomeId)?.focus()
      return
    }
    if (n.length > 30) {
      setErro('O nome da cor pode ter no máximo 30 caracteres.')
      return
    }
    if (/[;|]/.test(n)) {
      setErro('O nome da cor não pode ter ";" nem "|".')
      return
    }
    if (usado(n)) {
      setErro(`Este produto já tem a cor "${n}".`)
      return
    }
    onEscolher({ nome: n, hex })
  }

  return (
    <Modal
      aberto={aberto}
      titulo={atual ? 'Trocar cor' : 'Escolher cor'}
      descricao="Clique numa cor padrão ou crie o tom exato da peça em “Personalizada”."
      onFechar={onFechar}
      tamanho="md"
      rodape={
        <>
          {EyeDropperApi && (
            <Botao variante="fantasma" onClick={contaGotas} icone={<Pipette size={15} aria-hidden />} className="gst-cor__gotas">
              Conta-gotas
            </Botao>
          )}
          <Botao variante="fantasma" onClick={onFechar}>
            Cancelar
          </Botao>
          {aba === 'personalizada' && (
            <Botao variante="primario" onClick={confirmarPersonalizada} icone={<Check size={15} aria-hidden />}>
              Usar esta cor
            </Botao>
          )}
        </>
      }
    >
      <div className="gst-cor">
        <div className="gst-cor__abas" role="tablist" aria-label="Tipo de cor">
          <button type="button" role="tab" aria-selected={aba === 'padrao'} className={cx('gst-cor__aba', aba === 'padrao' && 'is-on')} onClick={() => setAba('padrao')}>
            Cores padrão
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === 'personalizada'}
            className={cx('gst-cor__aba', aba === 'personalizada' && 'is-on')}
            onClick={() => setAba('personalizada')}
          >
            Personalizada
          </button>
        </div>

        {erro && (
          <p className="gst-cor__erro" role="alert">
            {erro}
          </p>
        )}

        {aba === 'padrao' ? (
          <div className="gst-cor__paleta" role="listbox" aria-label="Cores padrão">
            {CORES_PADRAO.map((linha, i) => (
              <div key={i} className="gst-cor__linha">
                {linha.map((c) => {
                  const selecionada = atual?.hex.toUpperCase() === c.hex && atual?.nome.toLowerCase() === c.nome.toLowerCase()
                  const jaUsada = usado(c.nome) && !selecionada
                  return (
                    <button
                      key={c.nome}
                      type="button"
                      role="option"
                      aria-selected={selecionada}
                      className={cx('gst-cor__amostra', selecionada && 'is-on', jaUsada && 'is-usada')}
                      style={{ background: c.hex }}
                      title={jaUsada ? `${c.nome} (já cadastrada)` : c.nome}
                      aria-label={jaUsada ? `${c.nome}, já cadastrada neste produto` : c.nome}
                      onClick={() => escolherPadrao(c)}
                    >
                      {selecionada && <Check size={14} aria-hidden style={{ color: luminancia(c.hex) > 0.5 ? '#111' : '#fff' }} />}
                    </button>
                  )
                })}
              </div>
            ))}
            <button type="button" className="gst-link-btn gst-cor__mais" onClick={() => setAba('personalizada')}>
              Mais cores…
            </button>
          </div>
        ) : (
          <div className="gst-cor__custom">
            <div className="gst-cor__editor">
              <Espectro hsl={hsl} onMudar={mudarHsl} />
              <BarraLuz hsl={hsl} onMudar={mudarHsl} />
            </div>
            <div className="gst-cor__campos">
              <div className="gst-cor__previa" aria-hidden>
                <span>Nova</span>
                <div className="gst-cor__previa-par">
                  <i style={{ background: hex }} />
                  <i style={{ background: atual?.hex ?? hex }} />
                </div>
                <span>Atual</span>
              </div>
              <label className="gst-cor__campo">
                <span>Vermelho</span>
                <input className="gst-input gst-input--sm" inputMode="numeric" value={Math.round(rgb.r)} onChange={(e) => mudarCanal('r', e.target.value)} />
              </label>
              <label className="gst-cor__campo">
                <span>Verde</span>
                <input className="gst-input gst-input--sm" inputMode="numeric" value={Math.round(rgb.g)} onChange={(e) => mudarCanal('g', e.target.value)} />
              </label>
              <label className="gst-cor__campo">
                <span>Azul</span>
                <input className="gst-input gst-input--sm" inputMode="numeric" value={Math.round(rgb.b)} onChange={(e) => mudarCanal('b', e.target.value)} />
              </label>
              <label className="gst-cor__campo">
                <span>Hex</span>
                <input
                  className="gst-input gst-input--sm"
                  value={hexTxt}
                  maxLength={7}
                  spellCheck={false}
                  onChange={(e) => {
                    setHexTxt(e.target.value)
                    if (normalizarHex(e.target.value)?.length === 7 && e.target.value.replace('#', '').length === 6) aplicarHex(e.target.value)
                  }}
                  onBlur={() => setHexTxt(hex)}
                />
              </label>
              <label className="gst-cor__campo gst-cor__campo--nome" htmlFor={nomeId}>
                <span>Nome da cor</span>
                <input
                  id={nomeId}
                  className="gst-input gst-input--sm"
                  value={nome}
                  maxLength={30}
                  placeholder="Ex.: Azul petróleo"
                  onChange={(e) => {
                    setNome(e.target.value)
                    setNomeEditado(true)
                    setErro(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      confirmarPersonalizada()
                    }
                  }}
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

/* ───────────── Quadro de tons (x = matiz, y = saturação) ───────────── */

function useArraste(onPonto: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null)
  const mover = (e: PointerEvent<HTMLDivElement>) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    onPonto(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)))
  }
  return {
    ref,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      mover(e)
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) mover(e)
    },
  }
}

function Espectro({ hsl, onMudar }: { hsl: Hsl; onMudar: (h: Hsl) => void }) {
  // no quadro a luminosidade é a da barra; um tom muito escuro/claro ainda deixa escolher o matiz
  const arraste = useArraste((x, y) => onMudar({ h: x * 360, s: (1 - y) * 100, l: hsl.l === 0 || hsl.l === 100 ? 50 : hsl.l }))
  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    const passo = e.shiftKey ? 10 : 2
    const m: Record<string, Partial<Hsl>> = {
      ArrowLeft: { h: (hsl.h - passo + 360) % 360 },
      ArrowRight: { h: (hsl.h + passo) % 360 },
      ArrowUp: { s: Math.min(100, hsl.s + passo) },
      ArrowDown: { s: Math.max(0, hsl.s - passo) },
    }
    if (m[e.key]) {
      e.preventDefault()
      onMudar({ ...hsl, ...m[e.key] })
    }
  }
  return (
    <div
      className="gst-cor__espectro"
      role="slider"
      tabIndex={0}
      aria-label="Tom e saturação (setas mudam)"
      aria-valuetext={`Matiz ${Math.round(hsl.h)}°, saturação ${Math.round(hsl.s)}%`}
      onKeyDown={teclas}
      {...arraste}
    >
      <span className="gst-cor__mira" style={{ left: `${(hsl.h / 360) * 100}%`, top: `${100 - hsl.s}%` }} aria-hidden />
    </div>
  )
}

function BarraLuz({ hsl, onMudar }: { hsl: Hsl; onMudar: (h: Hsl) => void }) {
  const arraste = useArraste((_x, y) => onMudar({ ...hsl, l: (1 - y) * 100 }))
  const meio = rgbParaHex(hslParaRgb({ h: hsl.h, s: hsl.s, l: 50 }))
  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    const passo = e.shiftKey ? 10 : 2
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      onMudar({ ...hsl, l: Math.min(100, Math.max(0, hsl.l + (e.key === 'ArrowUp' ? passo : -passo))) })
    }
  }
  return (
    <div
      className="gst-cor__luz"
      role="slider"
      tabIndex={0}
      aria-label="Luminosidade"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(hsl.l)}
      style={{ background: `linear-gradient(to bottom, #fff, ${meio}, #000)` }}
      onKeyDown={teclas}
      {...arraste}
    >
      <span className="gst-cor__seta" style={{ top: `${100 - hsl.l}%` }} aria-hidden />
    </div>
  )
}
