import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  ImagePlus,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Botao,
  Campo,
  Card,
  ConfirmModal,
  EmptyState,
  ErroBox,
  formatBRL,
  Interruptor,
  PageHeader,
  Spinner,
  StatusBadge,
} from '@/components/gestao/ui'
import GradeEditor, {
  novaChave,
  totalGrade,
  validarGrade,
  type CorEdit,
  type FotoSalva,
} from '@/components/gestao/grade/GradeEditor'
import { useToast } from '@/context/ToastContext'
import { sized } from '@/data/images'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { formatarDataHoraBR, GENEROS, ROTULO_GENERO, ROTULO_ORIGEM } from '@/gestao/data/format'
import type { Classificacao, Genero, GradeCorInput, ProdutoGestao, ProdutoInput } from '@/gestao/data/types'
import { cx } from '@/utils/format'

/* ───────────── Regras (as mesmas do servidor do CRM) ───────────── */

const MAX_NOME = 120
const MAX_MARCA = 60
const MAX_DESCRICAO = 1000
const MAX_PRECO = 99999999
const MAX_ESTOQUE = 9999999
const MAX_ITEM_LISTA = 30
const MAX_ITENS_LISTA = 30
const MAX_BYTES_IMAGEM = 15 * 1024 * 1024
const LIMITE_IMAGENS = { crm: 10, local: 4, supabase: 40 } as const
/** Categorias que normalmente têm cor e tamanho (produto novo já começa com a grade ligada). */
const CATEGORIAS_COM_GRADE = ['roupas', 'bones', 'bonés']
const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const EXT_IMAGEM = /\.(jpe?g|png|webp|gif)$/i

interface Formulario {
  nome: string
  marca: string
  categoria: string
  subcategoria: string
  preco: string
  precoPromo: string
  estoque: string
  descricao: string
  genero: Genero
  tamanhos: string
  cores: string
  ativo: boolean
  destaque: boolean
  novidade: boolean
  seloUltimas: boolean
}
type Erros = Partial<Record<keyof Formulario, string>>

const VAZIO: Formulario = {
  nome: '',
  marca: '',
  categoria: '',
  subcategoria: '',
  preco: '',
  precoPromo: '',
  estoque: '0',
  descricao: '',
  genero: 'masculino',
  tamanhos: '',
  cores: '',
  ativo: true,
  destaque: false,
  novidade: false,
  seloUltimas: false,
}

/** Ordem dos campos na tela (para focar o primeiro com erro). */
const ORDEM_CAMPOS: Array<keyof Formulario> = [
  'nome', 'marca', 'categoria', 'subcategoria', 'genero', 'descricao', 'preco', 'precoPromo', 'estoque', 'tamanhos', 'cores',
]

const idCampo = (k: keyof Formulario) => `pf-${k}`

const paraTexto = (n: number) => n.toFixed(2).replace('.', ',')

/** Aceita "1299,90", "1.299,90", "1299.90" e "R$ 1.299". NaN se inválido. */
function lerNumero(txt: string): number {
  let s = txt.replace(/\s|R\$/gi, '')
  if (!s) return NaN
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '') // "1.299" = mil duzentos e noventa e nove
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN
}

/** "P; M, G" → ['P', 'M', 'G'] (sem repetidos, ignorando maiúsculas). */
function lerLista(txt: string): string[] {
  const saida: string[] = []
  for (const parte of txt.split(/[;,\n]/)) {
    const s = parte.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()
    if (s && !saida.some((x) => x.toLowerCase() === s.toLowerCase())) saida.push(s)
  }
  return saida
}

function doProduto(p: ProdutoGestao): Formulario {
  return {
    nome: p.nome,
    marca: p.marca,
    categoria: p.categoria,
    subcategoria: p.subcategoria,
    preco: paraTexto(p.preco),
    precoPromo: p.precoPromo != null ? paraTexto(p.precoPromo) : '',
    estoque: String(p.estoque),
    descricao: p.descricao,
    genero: p.genero,
    tamanhos: p.tamanhos.join('; '),
    cores: p.cores.join('; '),
    ativo: p.ativo,
    destaque: p.destaque,
    novidade: p.novidade,
    seloUltimas: p.seloUltimas,
  }
}

function validar(f: Formulario, classificacoes: Classificacao[]): { erros: Erros; input?: ProdutoInput } {
  const erros: Erros = {}
  const nome = f.nome.trim()
  if (!nome) erros.nome = 'Informe o nome do produto.'
  else if (nome.length > MAX_NOME) erros.nome = `Máximo de ${MAX_NOME} caracteres.`

  if (!f.marca.trim()) erros.marca = 'Informe a marca (ex.: Nike, Lacoste, ROSNER).'
  else if (f.marca.trim().length > MAX_MARCA) erros.marca = `Máximo de ${MAX_MARCA} caracteres.`

  const cat = classificacoes.find((c) => c.categoria.toLowerCase() === f.categoria.toLowerCase())
  if (!f.categoria) erros.categoria = 'Escolha a categoria.'
  else if (!cat && classificacoes.length) erros.categoria = 'Categoria inválida.'
  if (cat?.subcategorias.length && !cat.subcategorias.some((s) => s.toLowerCase() === f.subcategoria.toLowerCase())) {
    erros.subcategoria = 'Escolha a subcategoria.'
  }

  if (f.descricao.trim().length > MAX_DESCRICAO) erros.descricao = `Máximo de ${MAX_DESCRICAO} caracteres.`

  const preco = lerNumero(f.preco)
  if (!Number.isFinite(preco) || preco < 0 || preco > MAX_PRECO) erros.preco = 'Informe um preço válido (ex.: 349,90).'

  let precoPromo: number | null = null
  if (f.precoPromo.trim()) {
    const promo = lerNumero(f.precoPromo)
    if (!Number.isFinite(promo) || promo < 0 || promo > MAX_PRECO) erros.precoPromo = 'Preço promocional inválido.'
    else if (promo > 0) {
      if (Number.isFinite(preco) && promo >= preco) erros.precoPromo = 'O preço promocional deve ser menor que o preço.'
      else precoPromo = Math.round(promo * 100) / 100
    }
  }

  const estoqueTxt = f.estoque.trim()
  const estoque = Number(estoqueTxt)
  if (!/^\d+$/.test(estoqueTxt) || estoque > MAX_ESTOQUE) erros.estoque = 'Use um número inteiro (0 ou mais).'

  const tamanhos = lerLista(f.tamanhos)
  const cores = lerLista(f.cores)
  for (const [k, lista] of [['tamanhos', tamanhos], ['cores', cores]] as const) {
    if (lista.length > MAX_ITENS_LISTA) erros[k] = `Máximo de ${MAX_ITENS_LISTA} itens.`
    else if (lista.some((s) => s.length > MAX_ITEM_LISTA)) erros[k] = `Cada item pode ter no máximo ${MAX_ITEM_LISTA} caracteres.`
  }

  if (Object.keys(erros).length) return { erros }
  return {
    erros,
    input: {
      nome,
      categoria: cat?.categoria ?? f.categoria,
      subcategoria: cat?.subcategorias.length ? f.subcategoria : '',
      preco: Math.round(preco * 100) / 100,
      precoPromo,
      estoque,
      marca: f.marca.trim(),
      descricao: f.descricao.replace(/\s*\n\s*/g, ' ').trim(),
      ativo: f.ativo,
      destaque: f.destaque,
      novidade: f.novidade,
      seloUltimas: f.seloUltimas,
      genero: f.genero,
      tamanhos,
      cores,
    },
  }
}

/** Grade do banco → modelo de edição. */
function gradeDoProduto(p: ProdutoGestao): CorEdit[] {
  return (p.grade ?? []).map((c) => ({
    chave: `cor-${c.id}`,
    id: c.id,
    nome: c.nome,
    hex: c.hex,
    tamanhos: c.tamanhos.map((t) => ({
      chave: novaChave('t'),
      tamanho: t.tamanho,
      estoque: String(t.estoque),
      original: t.estoque,
    })),
  }))
}

/** Modelo de edição → grade para gravar (quantidade só vai quando mudou ou é tamanho novo). */
function gradeParaEnvio(grade: CorEdit[]): GradeCorInput[] {
  return grade.map((c) => ({
    id: c.id,
    nome: c.nome.replace(/\s+/g, ' ').trim(),
    hex: c.hex,
    tamanhos: c.tamanhos.map((t) => {
      const qtd = Number(t.estoque) || 0
      return t.original === qtd ? { tamanho: t.tamanho } : { tamanho: t.tamanho, estoque: qtd }
    }),
  }))
}

/* ───────────── Fila de imagens ───────────── */

interface ItemFila {
  chave: string
  arquivo: File
  /** object URL para pré-visualização ('' se o arquivo não é imagem) */
  preview: string
  estado: 'fila' | 'enviando' | 'erro'
  erro?: string
  /** false para erros que não se resolvem tentando de novo (formato/tamanho) */
  podeTentar: boolean
  /** foto de uma cor da grade (chave do cartão da cor); ausente = foto geral */
  corChave?: string
}

let contadorFila = 0

function ImagemSalva({ src, indice }: { src: string; indice: number }) {
  const [falhou, setFalhou] = useState(false)
  if (falhou) {
    return (
      <span className="gst-img__broken">
        <AlertTriangle size={16} aria-hidden /> Imagem indisponível
      </span>
    )
  }
  return <img src={sized(src, 360, 72)} alt={`Imagem ${indice + 1} do produto`} loading="lazy" onError={() => setFalhou(true)} />
}

/* ───────────── Página ───────────── */

export default function ProdutoFormPage() {
  const { id: idRota } = useParams()
  const navigate = useNavigate()
  const { fonte, alterou } = useGestao()
  const { show } = useToast()

  // Produto novo: depois de criado, a página passa a editar o id recebido (sem trocar de rota,
  // para não perder a fila de imagens que ainda está sendo enviada).
  const [idCriado, setIdCriado] = useState<string | null>(null)
  const id = idRota ?? idCriado
  const limite = LIMITE_IMAGENS[fonte.modo]

  const { dados, erro, recarregar } = useDadosGestao(
    async (f) => {
      const [classificacoes, produtos] = await Promise.all([f.listarClassificacoes(), f.listarProdutos()])
      const marcas = Array.from(new Set(produtos.map((p) => p.marca.trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR'),
      )
      return { classificacoes, marcas, produto: id ? (produtos.find((p) => p.id === id) ?? null) : null }
    },
    [id],
  )

  const [form, setForm] = useState<Formulario>(VAZIO)
  const [erros, setErros] = useState<Erros>({})
  const [erroGeral, setErroGeral] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [produto, setProduto] = useState<ProdutoGestao | null>(null)
  const [classificacoes, setClassificacoes] = useState<Classificacao[]>([])
  const iniciado = useRef<string | null>(null)
  /**
   * Estoque que estava no banco quando o formulário foi preenchido. No modo banco na nuvem o checkout
   * baixa o estoque a qualquer momento: se o campo não foi mexido, o estoque NÃO é reenviado (senão
   * o valor antigo desfaria as vendas feitas enquanto o produto estava aberto).
   */
  const estoqueCarregado = useRef<number | null>(null)

  /* ── Grade de cores × tamanhos (só banco na nuvem) ── */
  const gradeDisponivel = fonte.modo === 'supabase' && !!fonte.salvarGrade
  const [usarGrade, setUsarGrade] = useState(false)
  const [grade, setGrade] = useState<CorEdit[]>([])
  const [errosGrade, setErrosGrade] = useState<Record<string, string>>({})
  const gradeRef = useRef(grade)
  useEffect(() => {
    gradeRef.current = grade
  }, [grade])
  const mudarGrade = (g: CorEdit[]) => {
    setGrade(g)
    if (Object.keys(errosGrade).length) setErrosGrade({})
  }

  // Sincroniza com os dados carregados; o formulário só é preenchido uma vez por produto
  // (recargas posteriores atualizam imagens/estado sem apagar o que está sendo digitado).
  useEffect(() => {
    if (!dados) return
    setClassificacoes(dados.classificacoes)
    if (dados.produto) {
      setProduto(dados.produto)
      if (iniciado.current !== dados.produto.id) {
        iniciado.current = dados.produto.id
        estoqueCarregado.current = dados.produto.estoque
        setForm(doProduto(dados.produto))
        const g = gradeDoProduto(dados.produto)
        setGrade(g)
        setUsarGrade(gradeDisponivel && g.length > 0)
      }
    } else if (!id && iniciado.current !== 'novo') {
      iniciado.current = 'novo'
      const primeira = dados.classificacoes[0]
      setForm({ ...VAZIO, categoria: primeira?.categoria ?? '', subcategoria: '' })
      setGrade([])
      setUsarGrade(gradeDisponivel && CATEGORIAS_COM_GRADE.includes((primeira?.categoria ?? '').toLowerCase()))
    }
  }, [dados, id, gradeDisponivel])

  const somenteLeitura = !!produto && !produto.editavel
  const bloqueado = somenteLeitura || salvando

  const definir = <K extends keyof Formulario>(k: K, v: Formulario[K]) => {
    setForm((f) => ({ ...f, [k]: v }))
    if (erros[k]) setErros((e) => ({ ...e, [k]: undefined }))
  }

  const catAtual = classificacoes.find((c) => c.categoria.toLowerCase() === form.categoria.toLowerCase())
  const opcoesCategoria = useMemo(() => {
    const lista = classificacoes.map((c) => c.categoria)
    if (form.categoria && !lista.some((c) => c.toLowerCase() === form.categoria.toLowerCase())) lista.push(form.categoria)
    return lista
  }, [classificacoes, form.categoria])
  const opcoesSub = useMemo(() => {
    const lista = [...(catAtual?.subcategorias ?? [])]
    if (form.subcategoria && !lista.some((s) => s.toLowerCase() === form.subcategoria.toLowerCase())) lista.push(form.subcategoria)
    return lista
  }, [catAtual, form.subcategoria])

  /* ── Subcategoria nova ── */
  const [novaSub, setNovaSub] = useState<string | null>(null)
  const [criandoSub, setCriandoSub] = useState(false)
  async function adicionarSub() {
    const nome = (novaSub ?? '').trim()
    if (!nome || !form.categoria) return
    setCriandoSub(true)
    try {
      const lista = await fonte.adicionarSubcategoria(form.categoria, nome)
      setClassificacoes(lista)
      const cat = lista.find((c) => c.categoria.toLowerCase() === form.categoria.toLowerCase())
      definir('subcategoria', cat?.subcategorias.find((s) => s.toLowerCase() === nome.toLowerCase()) ?? nome)
      setNovaSub(null)
      alterou()
      show({ title: 'Subcategoria adicionada', message: `${form.categoria} / ${nome}` })
    } catch (e) {
      show({ title: 'Não foi possível adicionar', message: mensagemErro(e), tone: 'error' })
    } finally {
      setCriandoSub(false)
    }
  }

  /* ── Imagens ── */
  const [fila, setFila] = useState<ItemFila[]>([])
  const filaRef = useRef(fila)
  useEffect(() => {
    filaRef.current = fila
  }, [fila])
  useEffect(() => () => filaRef.current.forEach((i) => i.preview && URL.revokeObjectURL(i.preview)), [])

  const [envio, setEnvio] = useState<{ atual: number; total: number } | null>(null)
  const enviando = useRef(false)
  const [arrastando, setArrastando] = useState(false)
  const inputArquivos = useRef<HTMLInputElement>(null)
  const [removerImg, setRemoverImg] = useState<{ arquivo: string; indice: number } | null>(null)
  const [removendoImg, setRemovendoImg] = useState(false)

  const imagensSalvas = produto?.imagens ?? []
  const vagas = Math.max(0, limite - imagensSalvas.length - fila.filter((i) => i.estado !== 'erro' || i.podeTentar).length)
  /** índices das fotos gerais (sem cor) — com a grade ligada, as fotos de cor aparecem em cada cor */
  const indicesGerais = imagensSalvas
    .map((_, i) => i)
    .filter((i) => !usarGrade || produto?.corImagem?.[i] == null)
  const filaGeral = fila.filter((i) => !usarGrade || !i.corChave)

  const tirarDaFila = (chave: string) =>
    setFila((atual) => {
      const item = atual.find((i) => i.chave === chave)
      if (item?.preview) URL.revokeObjectURL(item.preview)
      return atual.filter((i) => i.chave !== chave)
    })
  const mudarItem = (chave: string, mudanca: Partial<ItemFila>) =>
    setFila((atual) => atual.map((i) => (i.chave === chave ? { ...i, ...mudanca } : i)))

  /**
   * Envia os itens em sequência (um por vez: o CRM grava em disco e o modo local redimensiona no
   * navegador). Arquivos adicionados durante o envio entram no fim da mesma rodada.
   * Devolve quantos falharam.
   */
  async function enviarFila(idProduto: string, itens: ItemFila[]): Promise<number> {
    let falhas = 0
    let enviados = 0
    const vistos = new Set<string>()
    const pendentes = [...itens]
    let total = pendentes.length
    let n = 0
    enviando.current = true
    while (pendentes.length) {
      const item = pendentes.shift() as ItemFila
      vistos.add(item.chave)
      // foto de cor ainda não salva: espera o "Salvar" (a cor ganha id no banco)
      const corId = item.corChave ? (gradeRef.current.find((c) => c.chave === item.corChave)?.id ?? null) : null
      if (item.corChave && !corId) {
        total--
        continue
      }
      setEnvio({ atual: ++n, total })
      mudarItem(item.chave, { estado: 'enviando', erro: undefined })
      try {
        // No modo local a própria fonte redimensiona a imagem; aqui só vai o arquivo original.
        const atualizado = await fonte.enviarImagem(idProduto, item.arquivo, corId)
        setProduto(atualizado)
        tirarDaFila(item.chave)
        enviados++
      } catch (e) {
        falhas++
        mudarItem(item.chave, { estado: 'erro', erro: mensagemErro(e), podeTentar: true })
      }
      if (!pendentes.length) {
        const extras = filaRef.current.filter((i) => i.estado === 'fila' && !vistos.has(i.chave))
        pendentes.push(...extras)
        total += extras.length
      }
    }
    enviando.current = false
    setEnvio(null)
    if (enviados) alterou()
    return falhas
  }

  function adicionarArquivos(lista: FileList | File[], corChave?: string) {
    if (somenteLeitura) return
    const arquivos = Array.from(lista)
    if (!arquivos.length) return
    let livres = vagas
    const novos: ItemFila[] = arquivos.map((arquivo) => {
      const ehImagem = TIPOS_IMAGEM.includes(arquivo.type) || (!arquivo.type && EXT_IMAGEM.test(arquivo.name))
      let erroItem: string | undefined
      let podeTentar = true
      if (!ehImagem) {
        erroItem = 'Formato não suportado (use JPG, PNG, WEBP ou GIF).'
        podeTentar = false
      } else if (arquivo.size > MAX_BYTES_IMAGEM) {
        erroItem = 'Arquivo maior que 15 MB.'
        podeTentar = false
      } else if (livres <= 0) {
        erroItem = `Limite de ${limite} imagens por produto${fonte.modo === 'local' ? ' no modo demonstração' : ''}.`
        podeTentar = false
      } else {
        livres--
      }
      return {
        chave: `img-${++contadorFila}`,
        arquivo,
        preview: ehImagem ? URL.createObjectURL(arquivo) : '',
        estado: erroItem ? 'erro' : 'fila',
        erro: erroItem,
        podeTentar,
        ...(corChave ? { corChave } : {}),
      }
    })
    setFila((atual) => [...atual, ...novos])
    // Produto já existe: envia na hora. Produto novo: envia depois de criar (ao salvar).
    const validos = novos.filter((i) => i.estado === 'fila')
    if (id && validos.length && !enviando.current) void enviarFila(id, validos)
  }

  function tentarDeNovo(item: ItemFila) {
    if (!id || enviando.current) return
    void enviarFila(id, [item])
  }

  async function moverFotoParaCor(arquivo: string, corId: number | null) {
    if (!id || !fonte.definirCorImagem) return
    try {
      const atualizado = await fonte.definirCorImagem(id, arquivo, corId)
      setProduto(atualizado)
      alterou()
    } catch (e) {
      show({ title: 'Não foi possível mover a foto', message: mensagemErro(e), tone: 'error' })
    }
  }

  async function confirmarRemocaoImagem() {
    if (!removerImg || !id) return
    setRemovendoImg(true)
    try {
      const atualizado = await fonte.removerImagem(id, removerImg.arquivo)
      setProduto(atualizado)
      setRemoverImg(null)
      alterou()
      show({ title: 'Imagem removida' })
    } catch (e) {
      show({ title: 'Não foi possível remover a imagem', message: mensagemErro(e), tone: 'error' })
    } finally {
      setRemovendoImg(false)
    }
  }

  const aoSoltar = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setArrastando(false)
    if (bloqueado) return
    adicionarArquivos(e.dataTransfer.files)
  }

  /* ── Excluir produto ── */
  const [confirmarExclusao, setConfirmarExclusao] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  async function excluirProduto() {
    if (!id || !produto) return
    setExcluindo(true)
    try {
      await fonte.excluirProduto(id)
      alterou()
      show({ title: 'Produto excluído', message: produto.nome })
      navigate('/gestao/produtos')
    } catch (e) {
      show({ title: 'Não foi possível excluir', message: mensagemErro(e), tone: 'error' })
      setExcluindo(false)
    }
  }

  /* ── Salvar ── */
  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (bloqueado) return
    setErroGeral(null)
    const { erros: encontrados, input } = validar(form, classificacoes)
    setErros(encontrados)
    if (!input) {
      const primeiro = ORDEM_CAMPOS.find((k) => encontrados[k])
      if (primeiro) document.getElementById(idCampo(primeiro))?.focus()
      return
    }
    const comGrade = gradeDisponivel && usarGrade
    if (comGrade) {
      const eg = validarGrade(grade)
      setErrosGrade(eg)
      if (Object.keys(eg).length) {
        document.getElementById('pf-grade')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
    }
    // com grade, total e listas vêm do banco (soma das variações)
    const base: Partial<ProdutoInput> = { ...input }
    if (gradeDisponivel) {
      delete base.tamanhos
      delete base.cores
      if (comGrade) delete base.estoque
    }

    /** grava a grade e atualiza ids/quantidades do formulário com o que o banco devolveu */
    const gravarGrade = async (idProduto: string): Promise<ProdutoGestao> => {
      const salvo = await (fonte.salvarGrade as NonNullable<typeof fonte.salvarGrade>)(
        idProduto,
        comGrade ? gradeParaEnvio(grade) : [],
      )
      const doBanco = salvo.grade ?? []
      // o banco devolve as cores na mesma ordem: mantém as chaves (fotos na fila continuam ligadas)
      const atual = gradeRef.current
      const nova: CorEdit[] = doBanco.map((c, i) => ({
        chave: atual[i]?.chave ?? `cor-${c.id}`,
        id: c.id,
        nome: c.nome,
        hex: c.hex,
        tamanhos: c.tamanhos.map((t) => ({
          chave: atual[i]?.tamanhos.find((x) => x.tamanho === t.tamanho)?.chave ?? novaChave('t'),
          tamanho: t.tamanho,
          estoque: String(t.estoque),
          original: t.estoque,
        })),
      }))
      gradeRef.current = nova
      setGrade(nova)
      return salvo
    }

    setSalvando(true)
    try {
      if (id) {
        const envio: Partial<ProdutoInput> = { ...base }
        if (fonte.modo === 'supabase' && input.estoque === estoqueCarregado.current) delete envio.estoque
        // desligou a grade: primeiro esvazia (o estoque volta a ser editável), depois grava o resto
        const tinhaGrade = (produto?.grade?.length ?? 0) > 0
        if (gradeDisponivel && !comGrade && tinhaGrade) {
          await gravarGrade(id)
          envio.estoque = input.estoque
        }
        let salvo = await fonte.atualizarProduto(id, envio)
        if (comGrade) salvo = await gravarGrade(id)
        setProduto(salvo)
        estoqueCarregado.current = salvo.estoque
        setForm(doProduto(salvo))
        alterou()
        // fotos de cores novas esperavam o id da cor
        const pendentes = filaRef.current.filter((i) => i.estado === 'fila')
        const falhas = pendentes.length && !enviando.current ? await enviarFila(id, pendentes) : 0
        if (falhas) {
          show({ title: 'Produto salvo, mas há fotos com erro', message: `${falhas} foto(s) não foram enviadas.`, tone: 'error', duration: 7000 })
        } else {
          show({ title: 'Produto salvo', message: salvo.nome })
        }
      } else {
        // 1) cria o produto; 2) grava a grade; 3) envia as imagens da fila para o id recebido
        // com grade o estoque nasce 0 e vira a soma das variações ao gravar a grade
        let criado = await fonte.criarProduto({ ...base, estoque: comGrade ? 0 : input.estoque } as ProdutoInput)
        if (comGrade) {
          try {
            criado = await gravarGrade(criado.id)
          } catch (eGrade) {
            // o produto já existe: passa a editar ele (o usuário corrige a grade e salva de novo)
            iniciado.current = criado.id
            setProduto(criado)
            setIdCriado(criado.id)
            alterou()
            throw eGrade
          }
        }
        iniciado.current = criado.id
        setProduto(criado)
        estoqueCarregado.current = criado.estoque
        setForm(doProduto(criado))
        setIdCriado(criado.id)
        alterou()
        const pendentes = filaRef.current.filter((i) => i.estado === 'fila')
        const falhas = pendentes.length ? await enviarFila(criado.id, pendentes) : 0
        if (!falhas) {
          show({ title: 'Produto cadastrado', message: criado.nome })
          navigate('/gestao/produtos')
        } else {
          show({
            title: 'Produto cadastrado, mas há imagens com erro',
            message: `${falhas} imagem(ns) não foram enviadas. Veja os detalhes e tente de novo.`,
            tone: 'error',
            duration: 7000,
          })
        }
      }
    } catch (err) {
      const msg = mensagemErro(err)
      setErroGeral(msg)
      show({ title: 'Não foi possível salvar', message: msg, tone: 'error' })
    } finally {
      setSalvando(false)
    }
  }

  /* ── Render ── */

  if (erro && !dados) return <ErroBox mensagem={erro} onTentar={recarregar} />
  if (!dados) return <Spinner rotulo="Carregando produto…" />
  if (id && !dados.produto && !produto) {
    return (
      <EmptyState
        titulo="Produto não encontrado"
        texto={
          fonte.modo === 'supabase'
            ? 'Ele pode ter sido excluído ou pertencer a outra fonte de dados (banco na nuvem ou modo local).'
            : 'Ele pode ter sido excluído ou pertencer a outra fonte de dados (CRM ou modo local).'
        }
        acoes={
          <Botao variante="primario" to="/gestao/produtos" icone={<ArrowLeft size={16} aria-hidden />}>
            Voltar para produtos
          </Botao>
        }
      />
    )
  }

  const titulo = !id ? 'Novo produto' : somenteLeitura ? 'Produto (somente leitura)' : 'Editar produto'
  const descLen = form.descricao.length
  const promoNum = lerNumero(form.precoPromo)
  const precoNum = lerNumero(form.preco)

  return (
    <>
      <PageHeader
        titulo={titulo}
        subtitulo={produto ? produto.nome : 'Preencha os dados e salve. As imagens são enviadas logo após o cadastro.'}
        acoes={
          <>
            <Botao variante="fantasma" to="/gestao/produtos" icone={<ArrowLeft size={16} aria-hidden />}>
              Produtos
            </Botao>
            {produto?.ativo && (
              <Botao variante="secundario" to={`/produto/${produto.slug}`} icone={<ExternalLink size={15} aria-hidden />}>
                Ver na loja
              </Botao>
            )}
          </>
        }
      />

      {somenteLeitura && (
        <div className="gst-notice" role="note">
          <Lock size={16} aria-hidden />
          <div>
            <strong>Produto de exemplo da vitrine. Somente leitura.</strong>
            <p>
              {fonte.modo === 'supabase'
                ? 'No banco na nuvem, os produtos de exemplo não fazem parte do cadastro e não podem ser editados aqui.'
                : 'No modo CRM, os produtos de exemplo não fazem parte do cadastro TXT e não podem ser editados aqui.'}{' '}
              Para vender algo semelhante, cadastre um produto novo. Para escondê-los da loja, desligue “Exibir produtos
              de exemplo” em <Link to="/gestao/configuracoes">Configurações</Link>.
            </p>
          </div>
        </div>
      )}

      {erro && <ErroBox mensagem={erro} onTentar={recarregar} />}

      <form className="gst-form-layout" onSubmit={salvar} noValidate aria-busy={salvando}>
        <div className="gst-form-main">
          <fieldset className="gst-fieldset" disabled={bloqueado}>
            <Card titulo="Informações">
              <div className="gst-grid">
                <Campo
                  rotulo="Nome"
                  obrigatorio
                  className="gst-span-2"
                  id={idCampo('nome')}
                  value={form.nome}
                  maxLength={MAX_NOME}
                  onChange={(e) => definir('nome', e.target.value)}
                  erro={erros.nome}
                  autoComplete="off"
                />
                <Campo
                  rotulo="Marca"
                  obrigatorio
                  id={idCampo('marca')}
                  value={form.marca}
                  maxLength={MAX_MARCA}
                  onChange={(e) => definir('marca', e.target.value)}
                  erro={erros.marca}
                  dica="A marca do fabricante (Nike, Lacoste…). Use ROSNER só para a linha própria."
                  autoComplete="off"
                  list="pf-marcas"
                />
                <datalist id="pf-marcas">
                  {(dados?.marcas ?? []).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
                <Campo rotulo="Gênero" erro={erros.genero}>
                  <select
                    id={idCampo('genero')}
                    className="gst-select"
                    value={form.genero}
                    onChange={(e) => definir('genero', e.target.value as Genero)}
                  >
                    {GENEROS.map((g) => (
                      <option key={g} value={g}>
                        {ROTULO_GENERO[g]}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo rotulo="Categoria" obrigatorio erro={erros.categoria}>
                  <select
                    id={idCampo('categoria')}
                    className="gst-select"
                    value={form.categoria}
                    onChange={(e) => {
                      definir('categoria', e.target.value)
                      definir('subcategoria', '')
                      setNovaSub(null)
                      // produto novo sem cores ainda: liga/desliga a grade conforme a categoria
                      if (!id && gradeDisponivel && !grade.length) {
                        setUsarGrade(CATEGORIAS_COM_GRADE.includes(e.target.value.toLowerCase()))
                      }
                    }}
                  >
                    {!form.categoria && <option value="">Escolha…</option>}
                    {opcoesCategoria.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Campo>
                <div className="gst-field-stack">
                  <Campo
                    rotulo="Subcategoria"
                    obrigatorio={!!catAtual?.subcategorias.length}
                    erro={erros.subcategoria}
                  >
                    <select
                      id={idCampo('subcategoria')}
                      className="gst-select"
                      value={form.subcategoria}
                      disabled={!opcoesSub.length}
                      onChange={(e) => definir('subcategoria', e.target.value)}
                    >
                      <option value="">{opcoesSub.length ? 'Escolha…' : 'Sem subcategorias'}</option>
                      {opcoesSub.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  {!somenteLeitura && form.categoria && catAtual && (
                    novaSub === null ? (
                      <button type="button" className="gst-link-btn" onClick={() => setNovaSub('')}>
                        <Plus size={13} aria-hidden /> Nova subcategoria
                      </button>
                    ) : (
                      <div className="gst-inline-add">
                        <label className="sr-only" htmlFor="pf-nova-sub">
                          Nome da nova subcategoria de {form.categoria}
                        </label>
                        <input
                          id="pf-nova-sub"
                          className="gst-input gst-input--sm"
                          placeholder={`Nova subcategoria de ${form.categoria}`}
                          value={novaSub}
                          maxLength={40}
                          autoFocus
                          onChange={(e) => setNovaSub(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void adicionarSub()
                            } else if (e.key === 'Escape') {
                              e.preventDefault()
                              setNovaSub(null)
                            }
                          }}
                        />
                        <Botao tamanho="sm" variante="secundario" onClick={adicionarSub} carregando={criandoSub} disabled={!novaSub.trim()}>
                          Adicionar
                        </Botao>
                        <Botao
                          tamanho="sm"
                          variante="fantasma"
                          icone={<X size={14} aria-hidden />}
                          onClick={() => setNovaSub(null)}
                          aria-label="Cancelar nova subcategoria"
                        />
                      </div>
                    )
                  )}
                </div>
                <Campo
                  rotulo="Descrição"
                  className="gst-span-2"
                  erro={erros.descricao}
                  dica={`${descLen}/${MAX_DESCRICAO} caracteres. Quebras de linha viram espaço.`}
                >
                  <textarea
                    id={idCampo('descricao')}
                    className="gst-textarea"
                    rows={4}
                    maxLength={MAX_DESCRICAO}
                    value={form.descricao}
                    onChange={(e) => definir('descricao', e.target.value)}
                  />
                </Campo>
              </div>
            </Card>

            <Card titulo="Preço e estoque">
              <div className="gst-grid gst-grid--3">
                <Campo
                  rotulo="Preço (R$)"
                  obrigatorio
                  id={idCampo('preco')}
                  inputMode="decimal"
                  placeholder="0,00"
                  value={form.preco}
                  onChange={(e) => definir('preco', e.target.value)}
                  onBlur={() => {
                    const n = lerNumero(form.preco)
                    if (Number.isFinite(n)) definir('preco', paraTexto(n))
                  }}
                  erro={erros.preco}
                  autoComplete="off"
                />
                <Campo
                  rotulo="Preço promocional (R$)"
                  id={idCampo('precoPromo')}
                  inputMode="decimal"
                  placeholder="Sem promoção"
                  value={form.precoPromo}
                  onChange={(e) => definir('precoPromo', e.target.value)}
                  onBlur={() => {
                    const n = lerNumero(form.precoPromo)
                    if (Number.isFinite(n)) definir('precoPromo', n > 0 ? paraTexto(n) : '')
                  }}
                  erro={erros.precoPromo}
                  dica={
                    Number.isFinite(promoNum) && Number.isFinite(precoNum) && promoNum > 0 && promoNum < precoNum
                      ? `${Math.round((1 - promoNum / precoNum) * 100)}% de desconto na vitrine`
                      : 'Vazio = sem promoção'
                  }
                  autoComplete="off"
                />
                {gradeDisponivel && usarGrade ? (
                  <Campo
                    rotulo="Estoque (unidades)"
                    id={idCampo('estoque')}
                    value={String(totalGrade(grade))}
                    readOnly
                    dica="Soma das quantidades por cor e tamanho."
                  />
                ) : (
                  <Campo
                    rotulo="Estoque (unidades)"
                    obrigatorio
                    id={idCampo('estoque')}
                    inputMode="numeric"
                    value={form.estoque}
                    onChange={(e) => definir('estoque', e.target.value.replace(/[^\d]/g, ''))}
                    erro={erros.estoque}
                    autoComplete="off"
                  />
                )}
              </div>
            </Card>

            {gradeDisponivel ? (
              <div id="pf-grade">
                <Card
                  titulo="Cores e tamanhos"
                  subtitulo="Cada cor tem suas fotos e a quantidade de cada tamanho. O estoque total é a soma."
                >
                  <Interruptor
                    rotulo="Este produto tem cores e tamanhos"
                    descricao={
                      usarGrade
                        ? 'O cliente escolhe a cor e o tamanho na loja; cada combinação tem seu próprio estoque.'
                        : 'Desligado = produto sem variação (perfume, relógio…), com um estoque único.'
                    }
                    checked={usarGrade}
                    onChange={(v) => {
                      setUsarGrade(v)
                      setErrosGrade({})
                    }}
                    disabled={bloqueado}
                  />
                  {usarGrade ? (
                    <GradeEditor
                      grade={grade}
                      onChange={mudarGrade}
                      erros={errosGrade}
                      bloqueado={bloqueado}
                      produtoSalvo={!!id}
                      enviando={!!envio}
                      fotosSalvas={(cor) => {
                        const c = cor.id ? produto?.grade?.find((x) => x.id === cor.id) : undefined
                        return (c?.imagens ?? []).map((src, i): FotoSalva => ({ src, arquivo: c?.arquivosImagem[i] ?? src }))
                      }}
                      fila={(cor) => fila.filter((i) => i.corChave === cor.chave)}
                      onAdicionarFotos={(cor, arqs) => adicionarArquivos(arqs, cor.chave)}
                      onRemoverFoto={(f) => {
                        const i = produto?.arquivosImagem.indexOf(f.arquivo) ?? -1
                        setRemoverImg({ arquivo: f.arquivo, indice: Math.max(0, i) })
                      }}
                      onDescartarFoto={tirarDaFila}
                      onTentarFoto={(item) => tentarDeNovo(item)}
                    />
                  ) : (
                    (produto?.grade?.length ?? 0) > 0 && (
                      <p className="gst-grade__aviso" role="note">
                        <AlertTriangle size={14} aria-hidden /> Ao salvar, as cores e tamanhos cadastrados serão
                        removidos e o produto passa a ter só o estoque único (as fotos continuam no produto).
                      </p>
                    )
                  )}
                </Card>
              </div>
            ) : (
            <Card titulo="Variações" subtitulo="Separe por ponto e vírgula ou vírgula. Opcional.">
              <div className="gst-grid">
                <Campo
                  rotulo="Tamanhos"
                  id={idCampo('tamanhos')}
                  placeholder="P; M; G; GG"
                  value={form.tamanhos}
                  onChange={(e) => definir('tamanhos', e.target.value)}
                  erro={erros.tamanhos}
                  autoComplete="off"
                />
                <Campo
                  rotulo="Cores"
                  id={idCampo('cores')}
                  placeholder="Preto; Dourado"
                  value={form.cores}
                  onChange={(e) => definir('cores', e.target.value)}
                  erro={erros.cores}
                  autoComplete="off"
                />
              </div>
            </Card>
            )}
          </fieldset>

          <Card
            titulo={gradeDisponivel && usarGrade ? 'Fotos gerais (todas as cores)' : 'Imagens'}
            subtitulo={
              gradeDisponivel && usarGrade
                ? 'Opcional: fotos que valem para qualquer cor (detalhe da etiqueta, tecido…). As fotos de cada cor ficam no cartão da cor, acima.'
                : fonte.modo === 'local'
                ? `Até ${limite} por produto. No modo demonstração as imagens são reduzidas (lado maior 900 px) e guardadas só neste navegador.`
                : fonte.modo === 'supabase'
                  ? `Até ${limite} por produto, JPG, PNG, WEBP ou GIF de até 15 MB. Ficam guardadas no banco na nuvem.`
                  : `Até ${limite} por produto, JPG, PNG, WEBP ou GIF de até 15 MB. Ficam na pasta IMG do CRM.`
            }
          >
            {(indicesGerais.length > 0 || filaGeral.length > 0) && (
              <ul className="gst-imgs" aria-label="Imagens do produto">
                {indicesGerais.map((i) => (
                  <li key={`${produto?.arquivosImagem[i] ?? imagensSalvas[i]}-${i}`} className="gst-img">
                    <ImagemSalva src={imagensSalvas[i]} indice={i} />
                    {i === 0 && <span className="gst-img__tag">Capa</span>}
                    {gradeDisponivel && usarGrade && !somenteLeitura && produto?.arquivosImagem[i] && grade.some((c) => c.id) && (
                      <select
                        className="gst-img__cor"
                        value=""
                        aria-label={`Amarrar a imagem ${i + 1} a uma cor`}
                        disabled={!!envio || salvando}
                        onChange={(e) => {
                          if (e.target.value) void moverFotoParaCor(produto.arquivosImagem[i], Number(e.target.value))
                        }}
                      >
                        <option value="">Amarrar à cor…</option>
                        {grade
                          .filter((c) => c.id)
                          .map((c) => (
                            <option key={c.chave} value={String(c.id)}>
                              {c.nome}
                            </option>
                          ))}
                      </select>
                    )}
                    {!somenteLeitura && produto?.arquivosImagem[i] && (
                      <button
                        type="button"
                        className="gst-img__remove"
                        onClick={() => setRemoverImg({ arquivo: produto.arquivosImagem[i], indice: i })}
                        disabled={!!envio}
                        aria-label={`Remover imagem ${i + 1}`}
                      >
                        <Trash2 size={14} aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
                {filaGeral.map((item) => (
                  <li key={item.chave} className={cx('gst-img', 'is-pending', item.estado === 'erro' && 'is-error')}>
                    {item.preview ? <img src={item.preview} alt={`Pré-visualização de ${item.arquivo.name}`} /> : null}
                    <div className="gst-img__status">
                      {item.estado === 'fila' && <span>{id ? 'Na fila' : 'Será enviada ao salvar'}</span>}
                      {item.estado === 'enviando' && (
                        <span>
                          <span className="gst-spin gst-spin--btn" aria-hidden /> Enviando…
                        </span>
                      )}
                      {item.estado === 'erro' && (
                        <span className="gst-img__error">
                          <AlertTriangle size={13} aria-hidden /> {item.erro}
                        </span>
                      )}
                      <span className="gst-img__name" title={item.arquivo.name}>
                        {item.arquivo.name}
                      </span>
                    </div>
                    <div className="gst-img__actions">
                      {item.estado === 'erro' && item.podeTentar && id && (
                        <button
                          type="button"
                          className="gst-img__btn"
                          onClick={() => tentarDeNovo(item)}
                          disabled={!!envio}
                          aria-label={`Tentar enviar ${item.arquivo.name} de novo`}
                          title="Tentar de novo"
                        >
                          <RotateCcw size={14} aria-hidden />
                        </button>
                      )}
                      {item.estado !== 'enviando' && (
                        <button
                          type="button"
                          className="gst-img__btn"
                          onClick={() => tirarDaFila(item.chave)}
                          disabled={salvando && item.estado === 'fila'}
                          aria-label={`Descartar ${item.arquivo.name}`}
                          title="Descartar"
                        >
                          <X size={14} aria-hidden />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <p className="gst-sr-status" aria-live="polite">
              {envio ? `Enviando imagem ${envio.atual} de ${envio.total}…` : ''}
            </p>
            {envio && (
              <div className="gst-progress" aria-hidden>
                <span style={{ width: `${Math.round(((envio.atual - 1) / envio.total) * 100)}%` }} />
              </div>
            )}

            {!somenteLeitura && (
              <div
                className={cx('gst-drop', arrastando && 'is-over', (vagas <= 0 || salvando) && 'is-disabled')}
                onDragEnter={(e) => {
                  e.preventDefault()
                  if (!bloqueado) setArrastando(true)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = bloqueado ? 'none' : 'copy'
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false)
                }}
                onDrop={aoSoltar}
              >
                <ImagePlus size={22} aria-hidden className="gst-drop__icon" />
                <p className="gst-drop__text">
                  {vagas > 0 ? (
                    <>
                      Arraste imagens para cá ou{' '}
                      <button
                        type="button"
                        className="gst-link-btn"
                        onClick={() => inputArquivos.current?.click()}
                        disabled={bloqueado}
                      >
                        escolha no computador
                      </button>
                      <span className="gst-drop__hint">
                        {' '}
                        · {vagas} vaga{vagas === 1 ? '' : 's'} restante{vagas === 1 ? '' : 's'}
                        {!id && ' · enviadas após o cadastro'}
                      </span>
                    </>
                  ) : (
                    `Limite de ${limite} imagens atingido. Remova uma para adicionar outra.`
                  )}
                </p>
                <input
                  ref={inputArquivos}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  hidden
                  tabIndex={-1}
                  onChange={(e) => {
                    if (e.target.files) adicionarArquivos(e.target.files)
                    e.target.value = ''
                  }}
                />
              </div>
            )}
          </Card>
        </div>

        <aside className="gst-form-side" aria-label="Publicação do produto">
          <Card titulo="Na vitrine">
            <div className="gst-switches">
              <Interruptor
                rotulo="Ativo"
                descricao="Inativo = some da loja, mas continua no cadastro."
                checked={form.ativo}
                onChange={(v) => definir('ativo', v)}
                disabled={bloqueado}
              />
              <Interruptor
                rotulo="Destaque"
                descricao="Aparece na seleção da página inicial."
                checked={form.destaque}
                onChange={(v) => definir('destaque', v)}
                disabled={bloqueado}
              />
              <Interruptor
                rotulo="Novidade"
                descricao="Recebe o selo “Novo” e entra em Novidades."
                checked={form.novidade}
                onChange={(v) => definir('novidade', v)}
                disabled={bloqueado}
              />
              {/* o CRM em TXT não tem esta coluna: o selo só existe no banco na nuvem e no modo demonstração */}
              {fonte.modo !== 'crm' && (
                <Interruptor
                  rotulo="Últimas unidades"
                  descricao="Mostra o selo “Últimas unidades” na loja. Liga e desliga manualmente."
                  checked={form.seloUltimas}
                  onChange={(v) => definir('seloUltimas', v)}
                  disabled={bloqueado}
                />
              )}
            </div>
          </Card>

          {produto && (
            <Card titulo="Detalhes">
              <dl className="gst-dl">
                <div>
                  <dt>ID</dt>
                  <dd>
                    <code>{produto.id}</code>
                  </dd>
                </div>
                <div>
                  <dt>Origem</dt>
                  <dd>
                    <StatusBadge tom={produto.origem === 'demonstrativo' ? 'neutro' : 'ouro'}>
                      {ROTULO_ORIGEM[produto.origem]}
                    </StatusBadge>
                  </dd>
                </div>
                <div>
                  <dt>Preço atual</dt>
                  <dd>{formatBRL(produto.precoPromo ?? produto.preco)}</dd>
                </div>
                <div>
                  <dt>Cadastrado em</dt>
                  <dd>{formatarDataHoraBR(produto.cadastradoEm)}</dd>
                </div>
                <div>
                  <dt>Atualizado em</dt>
                  <dd>{formatarDataHoraBR(produto.atualizadoEm)}</dd>
                </div>
              </dl>
              {!somenteLeitura && (
                <Botao
                  variante="perigo"
                  tamanho="sm"
                  icone={<Trash2 size={14} aria-hidden />}
                  onClick={() => setConfirmarExclusao(true)}
                  disabled={salvando || !!envio}
                  className="gst-mt"
                >
                  Excluir produto
                </Botao>
              )}
            </Card>
          )}
        </aside>

        {!somenteLeitura && (
          <div className="gst-form-actions">
            {erroGeral && (
              <p className="gst-form-actions__error" role="alert">
                <AlertTriangle size={15} aria-hidden /> {erroGeral}
              </p>
            )}
            <Botao variante="fantasma" to="/gestao/produtos">
              {idCriado ? 'Concluir' : 'Cancelar'}
            </Botao>
            <Botao
              type="submit"
              variante="primario"
              carregando={salvando}
              disabled={!!envio}
              icone={<Save size={16} aria-hidden />}
            >
              {salvando ? (id ? 'Salvando…' : 'Cadastrando…') : id ? 'Salvar alterações' : 'Cadastrar produto'}
            </Botao>
          </div>
        )}
      </form>

      <ConfirmModal
        aberto={!!removerImg}
        titulo="Remover imagem?"
        perigo
        rotuloConfirmar="Remover"
        ocupado={removendoImg}
        onFechar={() => setRemoverImg(null)}
        onConfirmar={confirmarRemocaoImagem}
        mensagem={
          <p>
            A imagem {removerImg ? removerImg.indice + 1 : ''} será removida deste produto
            {fonte.modo === 'crm'
              ? ' e apagada da pasta IMG do CRM. Esta ação não pode ser desfeita.'
              : fonte.modo === 'supabase'
                ? ' e apagada do banco na nuvem. Esta ação não pode ser desfeita.'
                : '.'}
          </p>
        }
      />

      <ConfirmModal
        aberto={confirmarExclusao}
        titulo="Excluir produto?"
        perigo
        rotuloConfirmar="Excluir"
        ocupado={excluindo}
        onFechar={() => setConfirmarExclusao(false)}
        onConfirmar={excluirProduto}
        mensagem={
          <>
            <p>
              <strong>{produto?.nome}</strong> será removido do cadastro e da vitrine.
            </p>
            <p>
              {fonte.modo === 'crm'
                ? 'As imagens também são apagadas do CRM. Esta ação não pode ser desfeita. Vendas já registradas mantêm o nome do produto.'
                : fonte.modo === 'supabase'
                  ? 'As imagens também são apagadas do banco na nuvem. Esta ação não pode ser desfeita. Vendas já registradas mantêm o nome do produto.'
                  : 'No modo demonstração a alteração vale apenas para este navegador.'}
            </p>
            <p className="gst-muted">Se quiser só tirar da vitrine, prefira desligar “Ativo”.</p>
          </>
        }
      />
    </>
  )
}
