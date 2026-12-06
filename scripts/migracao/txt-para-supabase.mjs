#!/usr/bin/env node
/**
 * txt-para-supabase.mjs — conversor SOMENTE LEITURA do "banco" TXT do CRM para arquivos de
 * importação no Supabase (CSV + SQL) e relatório de validação.
 *
 * GARANTIAS
 *  - Só LÊ a pasta de origem (padrão C:\CRM_ECOMMERCE). Nunca grava, renomeia nem apaga nada nela.
 *  - Só GRAVA na pasta de saída (padrão ./migracao-saida, ignorada pelo Git). Recusa rodar se a
 *    saída estiver dentro da origem (ou vice-versa).
 *  - Não usa rede: nenhum módulo http/https/net, nenhum fetch. Não conecta no Supabase.
 *  - Não lê o token_acesso.txt (só registra se ele existe; o token é substituído pelo Supabase Auth).
 *  - Sem dependências: só módulos nativos do Node.js (>= 18).
 *
 * USO
 *   node scripts/migracao/txt-para-supabase.mjs [--origem C:\CRM_ECOMMERCE] [--saida ./migracao-saida]
 *        [--fuso -03:00] [--copiar-imagens]
 *
 *   --origem          pasta do CRM com os TXT e a pasta IMG (somente leitura)
 *   --saida           pasta onde os arquivos gerados são gravados
 *   --fuso            deslocamento das datas "hora local" do CRM (padrão -03:00, Brasília, sem horário de verão)
 *   --copiar-imagens  copia as imagens válidas para <saida>/imagens/<id_produto>/<arquivo> (pronto para upload)
 *
 * SAÍDA
 *   csv/*.csv                       uma planilha por tabela (cabeçalho = colunas do banco)
 *   importacao.sql                  INSERTs com IDs preservados + ajuste das sequências (setval)
 *   validacao-pos-importacao.sql    consultas para conferir contagens, somas, FKs e imagens no banco
 *   imagens-para-upload.csv         arquivo local -> caminho no bucket "produtos"
 *   relatorio-validacao.md / .json  contagens, linhas rejeitadas, avisos, imagens ausentes
 *
 * CÓDIGO DE SAÍDA: 0 = sem erros (pode haver avisos) · 1 = há linhas rejeitadas · 2 = falha de uso/leitura.
 *
 * As regras de leitura espelham o servidor do CRM (C:\CRM_ECOMMERCE\servidor.js: analisarTabela,
 * converterProduto, converterCliente, converterVenda, converterItem, lerClassificacoes, lerConfig) e as
 * constraints de supabase/migrations/20261206000000_schema_inicial.sql.
 */

import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const VERSAO_SCRIPT = '1.0.0'

/* ============================================================================ argumentos */

function sair(codigo, mensagem) {
  if (mensagem) (codigo === 0 ? console.log : console.error)(mensagem)
  process.exit(codigo)
}

function lerArgumentos(argv) {
  const op = { origem: 'C:\\CRM_ECOMMERCE', saida: './migracao-saida', fuso: '-03:00', copiarImagens: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const [chave, embutido] = arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined]
    const valor = () => {
      if (embutido !== undefined) return embutido
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) sair(2, `Falta o valor de ${chave}.`)
      return v
    }
    if (chave === '--origem') op.origem = valor()
    else if (chave === '--saida') op.saida = valor()
    else if (chave === '--fuso') op.fuso = valor()
    else if (chave === '--copiar-imagens') op.copiarImagens = true
    else if (chave === '--ajuda' || chave === '-h' || chave === '--help') {
      sair(0, 'Uso: node scripts/migracao/txt-para-supabase.mjs [--origem C:\\CRM_ECOMMERCE] [--saida ./migracao-saida] [--fuso -03:00] [--copiar-imagens]')
    } else sair(2, `Opção desconhecida: ${arg} (use --ajuda).`)
  }
  if (!/^[+-]\d{2}:\d{2}$/.test(op.fuso)) sair(2, `--fuso inválido: ${op.fuso} (ex.: -03:00).`)
  op.origem = path.resolve(op.origem)
  op.saida = path.resolve(op.saida)
  return op
}

const OP = lerArgumentos(process.argv.slice(2))

/* ============================================================================ segurança de caminhos */

const normalizarCaminho = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p))
function dentroDe(filho, pai) {
  const rel = path.relative(normalizarCaminho(pai), normalizarCaminho(filho))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

if (!fs.existsSync(OP.origem) || !fs.statSync(OP.origem).isDirectory()) sair(2, `Pasta de origem não encontrada: ${OP.origem}`)
if (dentroDe(OP.saida, OP.origem)) sair(2, `Recusado: a pasta de saída (${OP.saida}) fica dentro da origem (${OP.origem}). A origem é somente leitura.`)
if (dentroDe(OP.origem, OP.saida)) sair(2, `Recusado: a origem (${OP.origem}) fica dentro da pasta de saída (${OP.saida}).`)

const arqOrigem = (nome) => path.join(OP.origem, nome)
if (!fs.existsSync(arqOrigem('produtos.txt')) && !fs.existsSync(arqOrigem('classificacoes.txt'))) {
  sair(2, `A pasta ${OP.origem} não parece ser o CRM (faltam produtos.txt e classificacoes.txt).`)
}

/** Única porta de gravação do script: só aceita caminhos dentro da pasta de saída. */
function gravar(relativo, conteudo) {
  const destino = path.join(OP.saida, relativo)
  if (!dentroDe(destino, OP.saida) || dentroDe(destino, OP.origem)) throw new Error(`Gravação fora da saída bloqueada: ${destino}`)
  fs.mkdirSync(path.dirname(destino), { recursive: true })
  fs.writeFileSync(destino, conteudo, 'utf8')
}
function copiar(origem, relativo) {
  const destino = path.join(OP.saida, relativo)
  if (!dentroDe(destino, OP.saida) || dentroDe(destino, OP.origem)) throw new Error(`Cópia fora da saída bloqueada: ${destino}`)
  fs.mkdirSync(path.dirname(destino), { recursive: true })
  fs.copyFileSync(origem, destino) // lê da origem, grava só na saída
}

/* ============================================================================ relatório */

const relatorio = {
  script: `txt-para-supabase.mjs ${VERSAO_SCRIPT}`,
  geradoEm: new Date().toISOString(),
  origem: OP.origem,
  saida: OP.saida,
  fuso: OP.fuso,
  arquivos: {},
  erros: [],
  avisos: [],
  info: [],
  totais: {},
}
const erro = (arquivo, linha, mensagem) => relatorio.erros.push({ arquivo, linha, mensagem })
const aviso = (arquivo, linha, mensagem) => relatorio.avisos.push({ arquivo, linha, mensagem })
const info = (mensagem) => relatorio.info.push(mensagem)

/* ============================================================================ utilidades (espelham o CRM) */

const lerTexto = (arq) => fs.readFileSync(arq, 'utf8').replace(/^\uFEFF/, '')
const AGORA_ISO = (() => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
})()

function slugify(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
function gerarSlug(nome, id) {
  const base = slugify(nome).slice(0, 80).replace(/-+$/, '')
  return base ? `${base}-${id}` : `produto-${id}`
}
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
const listaTxt = (s) => (s ? s.split(';').map((x) => x.trim()).filter(Boolean) : [])
const bitTxt = (s, padrao) => (s === '1' ? true : s === '0' ? false : padrao)
const GENEROS = ['masculino', 'feminino', 'unissex']
const CANAIS = ['site', 'loja_fisica', 'whatsapp', 'instagram', 'outro']
const PAGAMENTOS = ['pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro']
const STATUS = ['concluida', 'cancelada']
const EXT_IMAGEM = /\.(jpe?g|png|webp|gif)$/i
const NOME_ARQUIVO_RE = /^[\w.\-]+$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const CODIGO_RE = /^[\w.\-]{1,60}$/
const MAX_VALOR_CENTAVOS = 9999999900
const MAX_IMAGENS = 10

/** "YYYY-MM-DDTHH:MM:SS" (hora local do CRM) -> "YYYY-MM-DDTHH:MM:SS-03:00" ou null. */
function dataHora(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(String(s ?? '').trim())
  if (!m) return null
  const [a, me, d, h, mi, se] = m.slice(1).map(Number)
  const t = new Date(Date.UTC(a, me - 1, d, h, mi, se))
  if (t.getUTCFullYear() !== a || t.getUTCMonth() !== me - 1 || t.getUTCDate() !== d || h > 23 || mi > 59 || se > 59) return null
  return `${m[0]}${OP.fuso}`
}
/** dataValida() do CRM (servidor.js): AAAA-MM-DD existente. */
function dataValida(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
}
/** Número do TXT -> centavos inteiros (null se não for número finito). */
function centavos(s) {
  if (s == null || String(s).trim() === '') return null
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  return Math.round((n + (n >= 0 ? Number.EPSILON : -Number.EPSILON)) * 100)
}
const temMaisDe2Casas = (s) => /\.\d{3,}/.test(String(s).trim())
const fmtCentavos = (c) => `${c < 0 ? '-' : ''}${Math.trunc(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`
const tam = (s) => [...String(s ?? '')].length

/** normalizar_lista do banco / listaCampo do CRM. Lança Error com mensagem amigável. */
function normalizarLista(lista, rotulo) {
  const saida = []
  for (const bruto of lista) {
    const v = String(bruto).replace(/;/g, ' ').trim()
    if (!v) continue
    if (tam(v) > 30) throw new Error(`${rotulo}: item "${v.slice(0, 40)}" tem mais de 30 caracteres`)
    if (!saida.some((x) => x.toLowerCase() === v.toLowerCase())) saida.push(v)
  }
  if (saida.length > 30) throw new Error(`${rotulo}: mais de 30 itens`)
  return saida
}

/**
 * analisarTabela() do CRM: lê um TXT "|" com cabeçalho opcional. Linhas com menos colunas que o
 * mínimo são inválidas (o CRM as preserva no arquivo, mas não as mostra; aqui são rejeitadas e
 * listadas no relatório — sem copiar o conteúdo, que pode ter dados pessoais).
 */
function lerTabela(nome, campos, minColunas) {
  const arq = arqOrigem(nome)
  const est = { arquivo: nome, existe: fs.existsSync(arq), linhasLidas: 0, validas: 0, rejeitadas: 0, legadas: 0 }
  relatorio.arquivos[nome] = est
  if (!est.existe) {
    info(`${nome}: não existe na origem (CRM antigo ou servidor v2 ainda não iniciado) — 0 registros.`)
    return []
  }
  const linhas = lerTexto(arq).split(/\r?\n/)
  const temCabecalho = Boolean(linhas[0] && linhas[0].startsWith(campos[0] + '|'))
  est.cabecalho = temCabecalho ? linhas[0].split('|').length + ' colunas' : 'ausente'
  const registros = []
  for (let i = temCabecalho ? 1 : 0; i < linhas.length; i++) {
    if (!linhas[i].trim()) continue
    est.linhasLidas++
    const c = linhas[i].split('|')
    if (c.length < minColunas) {
      est.rejeitadas++
      erro(nome, i + 1, `linha com ${c.length} coluna(s); o mínimo é ${minColunas} (o CRM também a ignora).`)
      continue
    }
    registros.push({ linha: i + 1, c })
  }
  return registros
}
const rejeitar = (nome, linha, motivo) => {
  relatorio.arquivos[nome].rejeitadas++
  erro(nome, linha, motivo)
}

/* ============================================================================ 1. classificacoes.txt */

const categorias = [] // { id, slug, nome, ordem, subs: [{ id, nome, ordem }] }
const subcategorias = [] // { id, categoria_id, nome, ordem }
let proxCategoria = 1
let proxSub = 1
const NOME_CLASSIF_RE = /[,:|]/

function novaCategoria(nome, origem, linha) {
  const n = nome.trim()
  if (!n || tam(n) > 40 || NOME_CLASSIF_RE.test(n)) throw new Error(`categoria "${n.slice(0, 50)}" inválida (1 a 40 caracteres, sem , : |)`)
  let slug = slugify(n).slice(0, 40).replace(/-+$/, '') || `categoria-${proxCategoria}`
  if (categorias.some((c) => c.slug === slug)) slug = `${slug.slice(0, 36)}-${proxCategoria}`
  const cat = { id: proxCategoria++, slug, nome: n, ordem: categorias.length + 1, subs: [] }
  categorias.push(cat)
  if (origem !== 'classificacoes.txt') aviso(origem, linha, `categoria "${n}" não está no classificacoes.txt; será criada (slug "${slug}").`)
  return cat
}
function novaSub(cat, nome, origem, linha) {
  const n = nome.trim()
  if (!n || tam(n) > 40 || NOME_CLASSIF_RE.test(n)) throw new Error(`subcategoria "${n.slice(0, 50)}" inválida (1 a 40 caracteres, sem , : |)`)
  const sub = { id: proxSub++, categoria_id: cat.id, nome: n, ordem: cat.subs.length + 1 }
  cat.subs.push(sub)
  subcategorias.push(sub)
  if (origem !== 'classificacoes.txt') aviso(origem, linha, `subcategoria "${n}" não existe em "${cat.nome}" no classificacoes.txt; será criada.`)
  return sub
}
const acharCategoria = (nome) => categorias.find((c) => c.nome.toLowerCase() === String(nome).trim().toLowerCase())
const acharSub = (cat, nome) => cat.subs.find((s) => s.nome.toLowerCase() === String(nome).trim().toLowerCase())

{
  const nome = 'classificacoes.txt'
  const est = { arquivo: nome, existe: fs.existsSync(arqOrigem(nome)), linhasLidas: 0, validas: 0, rejeitadas: 0 }
  relatorio.arquivos[nome] = est
  if (!est.existe) {
    aviso(nome, 0, 'arquivo não existe; categorias serão criadas a partir dos produtos.')
  } else {
    lerTexto(arqOrigem(nome)).split(/\r?\n/).forEach((bruta, i) => {
      const l = bruta.trim()
      if (!l || l.startsWith('#')) return
      est.linhasLidas++
      const p = l.indexOf(':')
      const nomeCat = (p < 0 ? l : l.slice(0, p)).trim()
      const subs = p < 0 ? [] : l.slice(p + 1).split(',').map((s) => s.trim()).filter(Boolean)
      try {
        let cat = acharCategoria(nomeCat)
        if (cat) aviso(nome, i + 1, `categoria "${nomeCat}" repetida; subcategorias foram somadas à primeira ocorrência.`)
        else cat = novaCategoria(nomeCat, nome, i + 1)
        for (const s of subs) {
          if (acharSub(cat, s)) aviso(nome, i + 1, `subcategoria "${s}" repetida em "${cat.nome}" (ignorada).`)
          else novaSub(cat, s, nome, i + 1)
        }
        est.validas++
      } catch (e) {
        rejeitar(nome, i + 1, e.message)
      }
    })
  }
}

/* ============================================================================ 2. produtos.txt + IMG\ */

const CAMPOS_PRODUTO_LEGADO = 9
const CAMPOS_PRODUTO = 19
const produtos = [] // registros prontos para o banco
const imagens = [] // { produto_id, caminho, ordem, arquivo, local, bytes }
const idsProdutoTxt = new Set()
let maxIdProdutoTxt = 0
const dirImg = arqOrigem('IMG')
const arquivosImg = new Map() // nome minúsculo -> nome real
if (fs.existsSync(dirImg) && fs.statSync(dirImg).isDirectory()) {
  for (const n of fs.readdirSync(dirImg)) if (fs.statSync(path.join(dirImg, n)).isFile()) arquivosImg.set(n.toLowerCase(), n)
} else {
  aviso('IMG', 0, 'pasta IMG não existe na origem.')
}
const imagensReferenciadas = new Set()

for (const { linha, c } of lerTabela('produtos.txt', ['ID'], CAMPOS_PRODUTO_LEGADO)) {
  const A = 'produtos.txt'
  const est = relatorio.arquivos[A]
  // ---- converterProduto() do CRM
  if (!/^\d+$/.test(c[0])) { rejeitar(A, linha, `ID "${c[0].slice(0, 20)}" não é número inteiro.`); continue }
  const id = Number(c[0])
  maxIdProdutoTxt = Math.max(maxIdProdutoTxt, id)
  const precoC = c[4] === '' ? null : centavos(c[4])
  const estoque = c[5] === '' ? NaN : Number(c[5])
  if (precoC === null || !Number.isInteger(estoque)) { rejeitar(A, linha, `produto #${id}: PRECO ou ESTOQUE inválido (o CRM também ignora esta linha).`); continue }
  if (idsProdutoTxt.has(id)) { rejeitar(A, linha, `produto #${id}: ID repetido (chave primária).`); continue }
  idsProdutoTxt.add(id)
  if (c.length < CAMPOS_PRODUTO) est.legadas++
  if (c.length > CAMPOS_PRODUTO) aviso(A, linha, `produto #${id}: ${c.length - CAMPOS_PRODUTO} coluna(s) extra(s) além das 19 conhecidas NÃO serão migradas.`)
  const v = (i) => (c[i] == null ? '' : c[i].trim())

  const problemas = []
  const nome = c[1]
  if (tam(nome.trim()) < 1 || tam(nome.trim()) > 120) problemas.push('NOME deve ter de 1 a 120 caracteres')
  if (precoC < 0 || precoC > MAX_VALOR_CENTAVOS) problemas.push('PRECO fora de 0 a 99.999.999')
  if (temMaisDe2Casas(c[4])) aviso(A, linha, `produto #${id}: PRECO com mais de 2 casas será arredondado.`)
  if (estoque < 0 || estoque > 9999999) problemas.push(`ESTOQUE ${estoque} fora de 0 a 9.999.999`)
  const marca = v(9) || 'ROSNER'
  if (tam(marca) > 60) problemas.push('MARCA com mais de 60 caracteres')
  const descricao = c[10] == null ? '' : c[10]
  if (tam(descricao) > 1000) problemas.push('DESCRICAO com mais de 1000 caracteres')
  const promoBruto = v(11)
  const promoC = promoBruto === '' ? null : centavos(promoBruto)
  const precoPromo = promoC !== null && promoC > 0 && promoC < precoC ? promoC : null
  if (promoBruto !== '' && precoPromo === null) aviso(A, linha, `produto #${id}: PRECO_PROMO "${promoBruto}" inválido ou >= PRECO; importado como "sem promoção" (mesma regra do CRM).`)
  for (const [i, rot] of [[12, 'ATIVO'], [13, 'DESTAQUE'], [14, 'NOVIDADE']]) {
    if (v(i) !== '' && v(i) !== '0' && v(i) !== '1') aviso(A, linha, `produto #${id}: ${rot} "${v(i)}" não é 0/1; usado o padrão.`)
  }
  const generoBruto = v(15).toLowerCase()
  const genero = GENEROS.includes(generoBruto) ? generoBruto : 'masculino'
  if (generoBruto && genero !== generoBruto) aviso(A, linha, `produto #${id}: GENERO "${v(15)}" inválido; usado "masculino" (padrão do CRM).`)
  let tamanhos = []
  let cores = []
  try { tamanhos = normalizarLista(listaTxt(v(16)), 'TAMANHOS') } catch (e) { problemas.push(e.message) }
  try { cores = normalizarLista(listaTxt(v(17)), 'CORES') } catch (e) { problemas.push(e.message) }

  let slug = v(18)
  if (!slug) slug = gerarSlug(nome, id)
  else if (!SLUG_RE.test(slug) || slug.length > 120) {
    aviso(A, linha, `produto #${id}: SLUG "${slug.slice(0, 60)}" fora do padrão [a-z0-9-]; regenerado.`)
    slug = gerarSlug(nome, id)
  }
  if (produtos.some((p) => p.slug === slug)) {
    const novo = gerarSlug(nome, id)
    aviso(A, linha, `produto #${id}: SLUG "${slug}" repetido; usado "${novo}".`)
    slug = novo
    if (produtos.some((p) => p.slug === slug)) problemas.push(`SLUG "${slug}" repetido`)
  }

  const cadastrado = dataHora(c[7])
  const atualizado = dataHora(c[8])
  if (!cadastrado) aviso(A, linha, `produto #${id}: CADASTRADO_EM "${String(c[7]).slice(0, 25)}" inválido; usado ${atualizado ? 'ATUALIZADO_EM' : 'o momento da conversão'}.`)
  if (!atualizado) aviso(A, linha, `produto #${id}: ATUALIZADO_EM "${String(c[8]).slice(0, 25)}" inválido; usado ${cadastrado ? 'CADASTRADO_EM' : 'o momento da conversão'}.`)

  // classificação: aceita o que está gravado (como o CRM); cria categoria/subcategoria ausente
  let cat
  let sub = null
  try {
    cat = acharCategoria(c[2]) || novaCategoria(c[2], A, linha)
    if (c[3].trim()) sub = acharSub(cat, c[3]) || novaSub(cat, c[3], A, linha)
  } catch (e) {
    problemas.push(e.message)
  }

  if (problemas.length) { rejeitar(A, linha, `produto #${id}: ${problemas.join('; ')}.`); continue }

  // imagens (coluna IMAGENS): valida nome, existência na pasta IMG e limite de 10
  const arquivos = c[6] ? c[6].split(';').filter(Boolean) : []
  const aceitas = []
  for (const arq of arquivos) {
    imagensReferenciadas.add(arq.toLowerCase())
    if (!NOME_ARQUIVO_RE.test(arq) || !EXT_IMAGEM.test(arq)) { aviso(A, linha, `produto #${id}: imagem "${arq.slice(0, 60)}" com nome inválido (ignorada).`); continue }
    const real = arquivosImg.get(arq.toLowerCase())
    if (!real) { aviso(A, linha, `produto #${id}: imagem ${arq} não existe na pasta IMG (ignorada — imagem ausente).`); continue }
    if (aceitas.some((x) => x.arquivo.toLowerCase() === arq.toLowerCase())) { aviso(A, linha, `produto #${id}: imagem ${arq} repetida (ignorada).`); continue }
    if (aceitas.length >= MAX_IMAGENS) { aviso(A, linha, `produto #${id}: imagem ${arq} passa do limite de ${MAX_IMAGENS} (ignorada).`); continue }
    const local = path.join(dirImg, real)
    aceitas.push({ arquivo: real, local, bytes: fs.statSync(local).size })
  }
  aceitas.forEach((img, ordem) =>
    imagens.push({ produto_id: id, caminho: `${id}/${img.arquivo}`, ordem, arquivo: img.arquivo, local: img.local, bytes: img.bytes }),
  )

  produtos.push({
    id,
    nome,
    slug,
    categoria_id: cat.id,
    subcategoria_id: sub ? sub.id : null,
    marca,
    descricao,
    preco: precoC,
    preco_promo: precoPromo,
    estoque,
    ativo: bitTxt(v(12), true),
    destaque: bitTxt(v(13), false),
    novidade: bitTxt(v(14), false),
    genero,
    tamanhos,
    cores,
    cadastrado_em: cadastrado || atualizado || `${AGORA_ISO}${OP.fuso}`,
    atualizado_em: atualizado || cadastrado || `${AGORA_ISO}${OP.fuso}`,
  })
  est.validas++
}
for (const [minusculo, real] of arquivosImg) {
  if (!imagensReferenciadas.has(minusculo)) aviso('IMG', 0, `arquivo ${real} não pertence a nenhum produto (órfão; não será enviado ao Storage).`)
}

/* ============================================================================ 3. clientes.txt */

const CAMPOS_CLIENTES = 9
const clientes = []
const clientesPorId = new Map()
let maxIdClienteTxt = 0
for (const { linha, c } of lerTabela('clientes.txt', ['ID'], CAMPOS_CLIENTES)) {
  const A = 'clientes.txt'
  if (!/^\d+$/.test(c[0])) { rejeitar(A, linha, `ID "${c[0].slice(0, 20)}" não é número inteiro.`); continue }
  const id = Number(c[0])
  maxIdClienteTxt = Math.max(maxIdClienteTxt, id)
  if (clientesPorId.has(id)) { rejeitar(A, linha, `cliente #${id}: ID repetido.`); continue }
  const problemas = []
  const nome = c[1]
  if (tam(nome.trim()) < 1 || tam(nome.trim()) > 120) problemas.push('NOME deve ter de 1 a 120 caracteres')
  const email = c[2].trim().toLowerCase() || null
  if (email && (tam(email) > 120 || !EMAIL_RE.test(email))) problemas.push('EMAIL inválido')
  if (email && clientes.some((x) => x.email === email)) problemas.push('EMAIL repetido (deve ser único)')
  if (tam(c[3]) > 30) problemas.push('TELEFONE com mais de 30 caracteres')
  if (tam(c[4]) > 60) problemas.push('CIDADE com mais de 60 caracteres')
  const uf = c[5].trim().toUpperCase()
  if (uf && !/^[A-Z]{2}$/.test(uf)) problemas.push(`UF "${c[5].slice(0, 5)}" inválida`)
  if (tam(c[6]) > 300) problemas.push('OBSERVACAO com mais de 300 caracteres')
  if (problemas.length) { rejeitar(A, linha, `cliente #${id}: ${problemas.join('; ')}.`); continue }
  const cadastrado = dataHora(c[7])
  const atualizado = dataHora(c[8])
  if (!cadastrado || !atualizado) aviso(A, linha, `cliente #${id}: data de cadastro/atualização inválida; usada a outra data ou o momento da conversão.`)
  const reg = {
    id, nome, email, telefone: c[3], cidade: c[4], uf, observacao: c[6],
    cadastrado_em: cadastrado || atualizado || `${AGORA_ISO}${OP.fuso}`,
    atualizado_em: atualizado || cadastrado || `${AGORA_ISO}${OP.fuso}`,
  }
  clientes.push(reg)
  clientesPorId.set(id, reg)
  relatorio.arquivos[A].validas++
}

/* ============================================================================ 4. vendas.txt */

const CAMPOS_VENDAS = 15
const vendas = []
const vendasPorId = new Map()
const idsVendaTxt = new Set()
let maxIdVendaTxt = 0
for (const { linha, c } of lerTabela('vendas.txt', ['ID'], CAMPOS_VENDAS)) {
  const A = 'vendas.txt'
  if (!/^\d+$/.test(c[0])) { rejeitar(A, linha, `ID "${c[0].slice(0, 20)}" não é número inteiro.`); continue }
  const id = Number(c[0])
  maxIdVendaTxt = Math.max(maxIdVendaTxt, id)
  const [sub, desc, fre, tot] = [7, 8, 9, 10].map((i) => centavos(c[i]))
  if ([sub, desc, fre, tot].some((x) => x === null)) { rejeitar(A, linha, `venda #${id}: SUBTOTAL/DESCONTO/FRETE/TOTAL não numérico (o CRM também ignora).`); continue }
  if (idsVendaTxt.has(id)) { rejeitar(A, linha, `venda #${id}: ID repetido.`); continue }
  idsVendaTxt.add(id)
  const problemas = []
  if (!dataValida(c[1])) problemas.push(`DATA "${c[1].slice(0, 12)}" inválida`)
  const canal = c[4].trim().toLowerCase()
  const pagamento = c[5].trim().toLowerCase()
  const status = c[6].trim().toLowerCase()
  if (!CANAIS.includes(canal)) problemas.push(`CANAL "${c[4].slice(0, 20)}" inválido`)
  if (!PAGAMENTOS.includes(pagamento)) problemas.push(`PAGAMENTO "${c[5].slice(0, 20)}" inválido`)
  if (!STATUS.includes(status)) problemas.push(`STATUS "${c[6].slice(0, 20)}" inválido`)
  if (sub < 0 || desc < 0 || fre < 0 || fre > MAX_VALOR_CENTAVOS) problemas.push('valores negativos ou fora do limite')
  if (desc > sub) problemas.push('DESCONTO maior que SUBTOTAL')
  if (tot !== sub - desc + fre) problemas.push(`TOTAL ${fmtCentavos(tot)} ≠ SUBTOTAL − DESCONTO + FRETE (${fmtCentavos(sub - desc + fre)})`)
  for (const i of [7, 8, 9, 10]) if (temMaisDe2Casas(c[i])) aviso(A, linha, `venda #${id}: valor "${c[i]}" com mais de 2 casas será arredondado.`)
  const pedido = c[11].trim() || null
  if (pedido && !/^[A-Za-z0-9_.\-]{1,40}$/.test(pedido)) problemas.push('PEDIDO_SITE fora do formato')
  if (pedido && vendas.some((x) => x.pedido_site === pedido)) problemas.push(`PEDIDO_SITE ${pedido} repetido (deve ser único)`)
  if (tam(c[3]) > 120) problemas.push('CLIENTE_NOME com mais de 120 caracteres')
  if (tam(c[12]) > 300) problemas.push('OBSERVACAO com mais de 300 caracteres')
  if (problemas.length) { rejeitar(A, linha, `venda #${id}: ${problemas.join('; ')}.`); continue }
  let clienteId = /^\d+$/.test(c[2]) ? Number(c[2]) : null
  if (c[2].trim() && clienteId === null) aviso(A, linha, `venda #${id}: CLIENTE_ID "${c[2].slice(0, 20)}" não numérico; importada sem cliente.`)
  if (clienteId !== null && !clientesPorId.has(clienteId)) {
    aviso(A, linha, `venda #${id}: cliente #${clienteId} não existe (ou foi rejeitado); importada sem cliente, mantendo CLIENTE_NOME.`)
    clienteId = null
  }
  const criado = dataHora(c[13])
  const atualizado = dataHora(c[14])
  if (!criado || !atualizado) aviso(A, linha, `venda #${id}: CRIADO_EM/ATUALIZADO_EM inválido; usada a outra data ou a DATA da venda.`)
  const reg = {
    id, data: c[1], cliente_id: clienteId, cliente_nome: c[3], canal, pagamento, status,
    subtotal: sub, desconto: desc, frete: fre, total: tot, pedido_site: pedido, observacao: c[12],
    criado_em: criado || atualizado || `${c[1]}T12:00:00${OP.fuso}`,
    atualizado_em: atualizado || criado || `${c[1]}T12:00:00${OP.fuso}`,
    itens: [],
  }
  vendas.push(reg)
  vendasPorId.set(id, reg)
  relatorio.arquivos[A].validas++
}

/* ============================================================================ 5. venda_itens.txt */

const CAMPOS_ITENS = 10
const itens = []
const produtosPorId = new Map(produtos.map((p) => [p.id, p]))
for (const { linha, c } of lerTabela('venda_itens.txt', ['VENDA_ID'], CAMPOS_ITENS)) {
  const A = 'venda_itens.txt'
  if (!/^\d+$/.test(c[0]) || !/^\d+$/.test(c[1])) { rejeitar(A, linha, 'VENDA_ID/ITEM não numérico (o CRM também ignora).'); continue }
  const vendaId = Number(c[0])
  const item = Number(c[1])
  maxIdVendaTxt = Math.max(maxIdVendaTxt, vendaId) // o CRM gera o próximo id olhando vendas E itens
  const quantidade = Number(c[5])
  const precoC = centavos(c[6])
  const totalC = centavos(c[7])
  if (!Number.isInteger(quantidade) || precoC === null || totalC === null) { rejeitar(A, linha, `item ${vendaId}/${item}: QUANTIDADE/PRECO/TOTAL inválido (o CRM também ignora).`); continue }
  const venda = vendasPorId.get(vendaId)
  if (!venda) {
    rejeitar(A, linha, `item ${vendaId}/${item}: venda #${vendaId} não existe ou foi rejeitada (item órfão).`)
    continue
  }
  const problemas = []
  if (item < 1 || item > 100) problemas.push('ITEM fora de 1 a 100')
  if (venda.itens.some((x) => x.item === item)) problemas.push('ITEM repetido na mesma venda')
  const codigo = c[2].trim()
  if (!CODIGO_RE.test(codigo)) problemas.push(`PRODUTO_ID "${codigo.slice(0, 30)}" fora do formato`)
  if (tam(c[3].trim()) < 1 || tam(c[3].trim()) > 120) problemas.push('PRODUTO_NOME deve ter de 1 a 120 caracteres')
  if (tam(c[4]) > 40) problemas.push('CATEGORIA com mais de 40 caracteres')
  if (quantidade < 1 || quantidade > 9999) problemas.push('QUANTIDADE fora de 1 a 9999')
  if (precoC < 0 || precoC > MAX_VALOR_CENTAVOS) problemas.push('PRECO_UNITARIO fora do limite')
  if (totalC !== quantidade * precoC) problemas.push(`TOTAL ${fmtCentavos(totalC)} ≠ QUANTIDADE × PRECO_UNITARIO (${fmtCentavos(quantidade * precoC)})`)
  if (tam(c[8]) > 30 || tam(c[9]) > 30) problemas.push('TAMANHO/COR com mais de 30 caracteres')
  if (problemas.length) { rejeitar(A, linha, `item ${vendaId}/${item}: ${problemas.join('; ')}.`); continue }
  let produtoId = null
  if (/^\d+$/.test(codigo)) {
    if (produtosPorId.has(Number(codigo))) produtoId = Number(codigo)
    else aviso(A, linha, `item ${vendaId}/${item}: produto #${codigo} não existe mais (ou foi rejeitado); item mantido sem vínculo (produto_id NULL).`)
  }
  const reg = {
    venda_id: vendaId, item, produto_id: produtoId, produto_codigo: codigo, produto_nome: c[3], categoria: c[4],
    quantidade, preco_unitario: precoC, total: totalC, tamanho: c[8], cor: c[9],
  }
  venda.itens.push(reg)
  itens.push(reg)
  relatorio.arquivos[A].validas++
}
for (const v of vendas) {
  if (!v.itens.length) aviso('vendas.txt', 0, `venda #${v.id} não tem itens válidos.`)
  const soma = v.itens.reduce((s, i) => s + i.total, 0)
  if (v.itens.length && soma !== v.subtotal) aviso('vendas.txt', 0, `venda #${v.id}: soma dos itens (${fmtCentavos(soma)}) ≠ SUBTOTAL (${fmtCentavos(v.subtotal)}).`)
}

/* ============================================================================ 6. configuracoes.txt (+ token, só existência) */

const configuracoes = { mostrar_demonstrativos: true, estoque_minimo: 5, ultima_publicacao: null }
{
  const nome = 'configuracoes.txt'
  const existe = fs.existsSync(arqOrigem(nome))
  relatorio.arquivos[nome] = { arquivo: nome, existe, chaves: [] }
  if (!existe) info(`${nome}: não existe; usados os padrões (mostrar_demonstrativos=1, estoque_minimo=5).`)
  else {
    const mapa = {}
    lerTexto(arqOrigem(nome)).split(/\r?\n/).forEach((linha) => {
      const s = linha.trim()
      if (!s || s.startsWith('#')) return
      const i = s.indexOf('=')
      if (i <= 0) return
      mapa[s.slice(0, i).trim().toLowerCase()] = s.slice(i + 1).trim()
    })
    relatorio.arquivos[nome].chaves = Object.keys(mapa)
    const mostrar = String(mapa.mostrar_demonstrativos ?? '1').toLowerCase()
    configuracoes.mostrar_demonstrativos = !['0', 'false', 'nao', 'não', 'n'].includes(mostrar)
    const minimo = Number(mapa.estoque_minimo)
    if (mapa.estoque_minimo !== undefined && !(Number.isInteger(minimo) && minimo >= 0 && minimo <= 9999)) {
      aviso(nome, 0, `estoque_minimo "${mapa.estoque_minimo}" inválido; usado 5 (padrão do CRM).`)
    }
    configuracoes.estoque_minimo = Number.isInteger(minimo) && minimo >= 0 && minimo <= 9999 ? minimo : 5
    if (mapa.ultima_publicacao) {
      configuracoes.ultima_publicacao = dataHora(mapa.ultima_publicacao)
      if (!configuracoes.ultima_publicacao) aviso(nome, 0, 'ultima_publicacao com formato inválido; não migrada.')
    }
    if ('site_dir' in mapa) info(`${nome}: "site_dir" NÃO é migrado (caminho local do Windows; sem uso no Supabase).`)
    for (const k of Object.keys(mapa)) {
      if (!['mostrar_demonstrativos', 'estoque_minimo', 'ultima_publicacao', 'site_dir'].includes(k)) aviso(nome, 0, `chave desconhecida "${k}" não será migrada.`)
    }
  }
  const temToken = fs.existsSync(arqOrigem('token_acesso.txt'))
  relatorio.arquivos['token_acesso.txt'] = { arquivo: 'token_acesso.txt', existe: temToken, lido: false }
  if (temToken) info('token_acesso.txt: existe, NÃO foi lido e NÃO é migrado (substituído pelo Supabase Auth + perfis.admin).')
  for (const n of ['produtos.txt.bak', 'clientes.txt.bak', 'vendas.txt.bak', 'venda_itens.txt.bak', 'configuracoes.txt.bak', 'classificacoes.txt.bak']) {
    if (fs.existsSync(arqOrigem(n))) info(`${n}: cópia de segurança do CRM encontrada (não é importada; guarde junto do backup).`)
  }
}

/* ============================================================================ 7. totais */

// relatório ordenado por arquivo (ordem de leitura) e número da linha
const ordemArquivos = [...Object.keys(relatorio.arquivos), 'IMG']
const porArquivoELinha = (a, b) => ordemArquivos.indexOf(a.arquivo) - ordemArquivos.indexOf(b.arquivo) || a.linha - b.linha
relatorio.erros.sort(porArquivoELinha)
relatorio.avisos.sort(porArquivoELinha)

const somar = (lista, f) => lista.reduce((s, x) => s + f(x), 0)
const vendasConcluidas = vendas.filter((v) => v.status === 'concluida')
relatorio.totais = {
  categorias: categorias.length,
  subcategorias: subcategorias.length,
  produtos: produtos.length,
  produtosAtivos: produtos.filter((p) => p.ativo).length,
  somaEstoque: somar(produtos, (p) => p.estoque),
  imagens: imagens.length,
  bytesImagens: somar(imagens, (i) => i.bytes),
  clientes: clientes.length,
  vendas: vendas.length,
  vendasConcluidas: vendasConcluidas.length,
  vendasCanceladas: vendas.length - vendasConcluidas.length,
  somaTotalVendasConcluidas: fmtCentavos(somar(vendasConcluidas, (v) => v.total)),
  somaTotalTodasVendas: fmtCentavos(somar(vendas, (v) => v.total)),
  itens: itens.length,
  somaQuantidadeItens: somar(itens, (i) => i.quantidade),
  somaTotalItens: fmtCentavos(somar(itens, (i) => i.total)),
  maxIdTxt: { produtos: maxIdProdutoTxt, clientes: maxIdClienteTxt, vendas: maxIdVendaTxt },
  erros: relatorio.erros.length,
  avisos: relatorio.avisos.length,
}

/* ============================================================================ 8. CSV */

function celulaCsv(v) {
  if (v === null || v === undefined) return ''
  let s
  if (Array.isArray(v)) s = '{' + v.map((x) => '"' + String(x).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"').join(',') + '}'
  else if (typeof v === 'boolean') s = v ? 'true' : 'false'
  else s = String(v)
  return /[",\r\n]/.test(s) || s !== s.trim() ? '"' + s.replace(/"/g, '""') + '"' : s
}
function csv(colunas, linhas) {
  return '\uFEFF' + [colunas.join(','), ...linhas.map((l) => colunas.map((k) => celulaCsv(l[k])).join(','))].join('\r\n') + '\r\n'
}
const dinheiroObj = (o, chaves) => {
  const r = { ...o }
  for (const k of chaves) if (r[k] !== null && r[k] !== undefined) r[k] = fmtCentavos(r[k])
  return r
}

const COLS = {
  categorias: ['id', 'slug', 'nome', 'ordem'],
  subcategorias: ['id', 'categoria_id', 'nome', 'ordem'],
  produtos: ['id', 'nome', 'slug', 'categoria_id', 'subcategoria_id', 'marca', 'descricao', 'preco', 'preco_promo', 'estoque',
    'ativo', 'destaque', 'novidade', 'genero', 'tamanhos', 'cores', 'cadastrado_em', 'atualizado_em'],
  produto_imagens: ['produto_id', 'caminho', 'ordem'],
  clientes: ['id', 'nome', 'email', 'telefone', 'cidade', 'uf', 'observacao', 'cadastrado_em', 'atualizado_em'],
  vendas: ['id', 'data', 'cliente_id', 'cliente_nome', 'canal', 'pagamento', 'status', 'subtotal', 'desconto', 'frete', 'total',
    'pedido_site', 'observacao', 'criado_em', 'atualizado_em'],
  venda_itens: ['venda_id', 'item', 'produto_id', 'produto_codigo', 'produto_nome', 'categoria', 'quantidade', 'preco_unitario',
    'total', 'tamanho', 'cor'],
  configuracoes: ['id', 'mostrar_demonstrativos', 'estoque_minimo', 'ultima_publicacao'],
}
const DADOS = {
  categorias,
  subcategorias,
  produtos: produtos.map((p) => dinheiroObj(p, ['preco', 'preco_promo'])),
  produto_imagens: imagens,
  clientes,
  vendas: vendas.map((v) => dinheiroObj(v, ['subtotal', 'desconto', 'frete', 'total'])),
  venda_itens: itens.map((i) => dinheiroObj(i, ['preco_unitario', 'total'])),
  configuracoes: [{ id: true, ...configuracoes }],
}

/* ============================================================================ 9. SQL de importação */

function sqlValor(v) {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.length ? `array[${v.map(sqlValor).join(', ')}]::text[]` : `'{}'::text[]`
  return `'${String(v).replace(/\u0000/g, '').replace(/'/g, "''")}'`
}
const sqlDinheiro = (c) => (c === null || c === undefined ? 'null' : fmtCentavos(c))

function blocoInsert(tabela, colunas, linhas, conversor, conflito = 'on conflict do nothing') {
  if (!linhas.length) return `-- ${tabela}: nenhum registro.\n`
  const partes = []
  for (let i = 0; i < linhas.length; i += 500) {
    const lote = linhas.slice(i, i + 500)
    partes.push(
      `insert into public.${tabela} (${colunas.join(', ')}) values\n` +
        lote.map((l) => '  (' + conversor(l).join(', ') + ')').join(',\n') +
        `\n${conflito};`,
    )
  }
  return `-- ${tabela}: ${linhas.length} registro(s)\n${partes.join('\n')}\n`
}

const sql = []
sql.push(`-- =====================================================================================
-- IMPORTAÇÃO TXT -> SUPABASE — gerado por ${relatorio.script} em ${relatorio.geradoEm}
-- Origem (somente leitura): ${OP.origem}
--
-- NÃO FOI EXECUTADO. Rode no SQL Editor do Supabase SOMENTE depois de aplicar
-- supabase/migrations/20261206000000_schema_inicial.sql e revisar relatorio-validacao.md.
-- - IDs do CRM preservados; sequências ajustadas com setval (próximo id = maior id do TXT + 1).
-- - Idempotente: ON CONFLICT DO NOTHING (rodar de novo não duplica). Sem DELETE/TRUNCATE/DROP.
-- - Datas "hora local" do CRM gravadas com fuso ${OP.fuso}.
-- - Tudo numa transação: se algo falhar, nada fica gravado.
-- =====================================================================================
begin;

-- evita que o gatilho de imagens sobrescreva produtos.atualizado_em com a hora da importação
set local rosner.importacao = 'on';
`)
sql.push(blocoInsert('categorias', COLS.categorias, categorias, (c) => [c.id, sqlValor(c.slug), sqlValor(c.nome), c.ordem]))
sql.push(blocoInsert('subcategorias', COLS.subcategorias, subcategorias, (s) => [s.id, s.categoria_id, sqlValor(s.nome), s.ordem]))
sql.push(blocoInsert('produtos', COLS.produtos, produtos, (p) => [
  p.id, sqlValor(p.nome), sqlValor(p.slug), p.categoria_id, sqlValor(p.subcategoria_id), sqlValor(p.marca), sqlValor(p.descricao),
  sqlDinheiro(p.preco), sqlDinheiro(p.preco_promo), p.estoque, sqlValor(p.ativo), sqlValor(p.destaque), sqlValor(p.novidade),
  sqlValor(p.genero), sqlValor(p.tamanhos), sqlValor(p.cores), sqlValor(p.cadastrado_em), sqlValor(p.atualizado_em),
]))
sql.push(blocoInsert('produto_imagens', COLS.produto_imagens, imagens, (i) => [i.produto_id, sqlValor(i.caminho), i.ordem]))
sql.push(blocoInsert('clientes', COLS.clientes, clientes, (c) => [
  c.id, sqlValor(c.nome), sqlValor(c.email), sqlValor(c.telefone), sqlValor(c.cidade), sqlValor(c.uf), sqlValor(c.observacao),
  sqlValor(c.cadastrado_em), sqlValor(c.atualizado_em),
]))
sql.push(blocoInsert('vendas', COLS.vendas, vendas, (v) => [
  v.id, sqlValor(v.data), sqlValor(v.cliente_id), sqlValor(v.cliente_nome), sqlValor(v.canal), sqlValor(v.pagamento), sqlValor(v.status),
  sqlDinheiro(v.subtotal), sqlDinheiro(v.desconto), sqlDinheiro(v.frete), sqlDinheiro(v.total), sqlValor(v.pedido_site),
  sqlValor(v.observacao), sqlValor(v.criado_em), sqlValor(v.atualizado_em),
]))
sql.push(blocoInsert('venda_itens', COLS.venda_itens, itens, (i) => [
  i.venda_id, i.item, sqlValor(i.produto_id), sqlValor(i.produto_codigo), sqlValor(i.produto_nome), sqlValor(i.categoria),
  i.quantidade, sqlDinheiro(i.preco_unitario), sqlDinheiro(i.total), sqlValor(i.tamanho), sqlValor(i.cor),
]))
sql.push(blocoInsert('configuracoes', COLS.configuracoes, DADOS.configuracoes, (c) => [
  'true', sqlValor(c.mostrar_demonstrativos), c.estoque_minimo, sqlValor(c.ultima_publicacao),
], 'on conflict (id) do update set mostrar_demonstrativos = excluded.mostrar_demonstrativos,\n  estoque_minimo = excluded.estoque_minimo, ultima_publicacao = excluded.ultima_publicacao'))

const seq = (tabela, maxTxt) =>
  `select setval(pg_get_serial_sequence('public.${tabela}', 'id'), greatest(coalesce((select max(id) from public.${tabela}), 0), ${maxTxt}) + 1, false);`
sql.push(`-- sequências: o próximo id nunca reaproveita um id que existiu no TXT (inclusive linhas rejeitadas)
${seq('categorias', proxCategoria - 1)}
${seq('subcategorias', proxSub - 1)}
${seq('produtos', maxIdProdutoTxt)}
${seq('produto_imagens', 0)}
${seq('clientes', maxIdClienteTxt)}
${seq('vendas', maxIdVendaTxt)}

commit;
`)

/* ============================================================================ 10. SQL de validação pós-importação */

const T = relatorio.totais
const linhaCheck = (nome, expr, esperado) => `select '${nome}' as verificacao, (${expr})::text as no_banco, '${esperado}' as esperado, ((${expr})::text = '${esperado}') as ok`
const checks = [
  linhaCheck('categorias', 'select count(*) from public.categorias', T.categorias),
  linhaCheck('subcategorias', 'select count(*) from public.subcategorias', T.subcategorias),
  linhaCheck('produtos', 'select count(*) from public.produtos', T.produtos),
  linhaCheck('produtos_ativos', 'select count(*) from public.produtos where ativo', T.produtosAtivos),
  linhaCheck('soma_estoque', 'select coalesce(sum(estoque), 0) from public.produtos', T.somaEstoque),
  linhaCheck('produto_imagens', 'select count(*) from public.produto_imagens', T.imagens),
  linhaCheck('clientes', 'select count(*) from public.clientes', T.clientes),
  linhaCheck('vendas', 'select count(*) from public.vendas', T.vendas),
  linhaCheck('vendas_canceladas', "select count(*) from public.vendas where status = 'cancelada'", T.vendasCanceladas),
  linhaCheck('soma_total_vendas_concluidas', "select coalesce(sum(total), 0)::numeric(14,2) from public.vendas where status = 'concluida'", T.somaTotalVendasConcluidas),
  linhaCheck('venda_itens', 'select count(*) from public.venda_itens', T.itens),
  linhaCheck('soma_quantidade_itens', 'select coalesce(sum(quantidade), 0) from public.venda_itens', T.somaQuantidadeItens),
  linhaCheck('soma_total_itens', 'select coalesce(sum(total), 0)::numeric(14,2) from public.venda_itens', T.somaTotalItens),
  linhaCheck('itens_sem_venda', 'select count(*) from public.venda_itens i left join public.vendas v on v.id = i.venda_id where v.id is null', 0),
  linhaCheck('vendas_com_cliente_inexistente', 'select count(*) from public.vendas v left join public.clientes c on c.id = v.cliente_id where v.cliente_id is not null and c.id is null', 0),
  linhaCheck('produtos_sem_categoria', 'select count(*) from public.produtos p left join public.categorias c on c.id = p.categoria_id where c.id is null', 0),
  linhaCheck('proximo_id_produtos_ok', `select (select last_value from public.produtos_id_seq) >= ${maxIdProdutoTxt}`, 'true'),
]
gravar('validacao-pos-importacao.sql', `-- Conferência pós-importação (gerado por ${relatorio.script} em ${relatorio.geradoEm}).
-- Somente leitura (SELECT). Rode no SQL Editor depois de importacao.sql: todas as linhas devem ter ok = true.
-- Obs.: se o nome da sequência de produtos for outro, ajuste "produtos_id_seq" (veja pg_get_serial_sequence).
${checks.join('\nunion all\n')};

-- Depois de enviar as imagens ao Storage (bucket "produtos"), deve voltar ZERO linhas:
select i.caminho as imagem_sem_arquivo_no_storage
from public.produto_imagens i
left join storage.objects o on o.bucket_id = 'produtos' and o.name = i.caminho
where o.id is null;

-- Arquivos no bucket sem registro em produto_imagens (lixo a revisar manualmente; não apague sem conferir):
select o.name as arquivo_sem_registro
from storage.objects o
left join public.produto_imagens i on i.caminho = o.name
where o.bucket_id = 'produtos' and i.id is null;
`)

/* ============================================================================ 11. gravação */

for (const [tabela, colunas] of Object.entries(COLS)) gravar(path.join('csv', `${tabela}.csv`), csv(colunas, DADOS[tabela]))
gravar('importacao.sql', sql.join('\n'))
gravar('imagens-para-upload.csv', csv(['arquivo_local', 'bucket', 'caminho_storage', 'bytes'],
  imagens.map((i) => ({ arquivo_local: i.local, bucket: 'produtos', caminho_storage: i.caminho, bytes: i.bytes }))))
if (OP.copiarImagens) {
  for (const i of imagens) copiar(i.local, path.join('imagens', String(i.produto_id), i.arquivo))
  info(`${imagens.length} imagem(ns) copiada(s) para ${path.join(OP.saida, 'imagens')} (estrutura = caminho no bucket "produtos").`)
}

const md = []
const ok = relatorio.erros.length === 0
md.push(`# Relatório de validação — TXT → Supabase

- Gerado em: ${relatorio.geradoEm} por \`${relatorio.script}\`
- Origem (somente leitura): \`${OP.origem}\`
- Saída: \`${OP.saida}\`
- Fuso aplicado às datas do CRM: \`${OP.fuso}\`
- Resultado: **${ok ? 'SEM ERROS' : `${relatorio.erros.length} ERRO(S) — linhas rejeitadas não entram no SQL`}**, ${relatorio.avisos.length} aviso(s)

> Nada foi enviado ao Supabase. Este relatório não copia o conteúdo das linhas (podem conter dados pessoais): use o número da linha para conferir no TXT.

## Arquivos lidos

| arquivo | existe | linhas lidas | válidas | rejeitadas | observação |
|---|---|---:|---:|---:|---|
${Object.values(relatorio.arquivos).map((a) => `| ${a.arquivo} | ${a.existe ? 'sim' : 'não'} | ${a.linhasLidas ?? '—'} | ${a.validas ?? '—'} | ${a.rejeitadas ?? '—'} | ${[
    a.cabecalho ? `cabeçalho: ${a.cabecalho}` : '',
    a.legadas ? `${a.legadas} linha(s) legada(s) de 9 colunas (padrões aplicados)` : '',
    a.chaves ? `chaves: ${a.chaves.join(', ') || '—'}` : '',
    a.lido === false && a.existe ? 'não lido (segredo)' : '',
  ].filter(Boolean).join('; ')} |`).join('\n')}

## Totais que irão para o banco

| item | valor |
|---|---:|
${Object.entries(T).filter(([, v]) => typeof v !== 'object').map(([k, v]) => `| ${k} | ${v} |`).join('\n')}
| maior id no TXT (produtos / clientes / vendas) | ${T.maxIdTxt.produtos} / ${T.maxIdTxt.clientes} / ${T.maxIdTxt.vendas} |

## Erros (linhas rejeitadas)

${relatorio.erros.length ? relatorio.erros.map((e) => `- \`${e.arquivo}\`${e.linha ? ` linha ${e.linha}` : ''}: ${e.mensagem}`).join('\n') : 'Nenhum.'}

## Avisos (importados com ajuste, ou itens ignorados)

${relatorio.avisos.length ? relatorio.avisos.map((e) => `- \`${e.arquivo}\`${e.linha ? ` linha ${e.linha}` : ''}: ${e.mensagem}`).join('\n') : 'Nenhum.'}

## Informações

${relatorio.info.length ? relatorio.info.map((m) => `- ${m}`).join('\n') : '—'}

## Próximos passos

1. Corrija os erros numa CÓPIA dos TXT (ou no CRM) e rode o script de novo até não haver erros.
2. Aplique \`supabase/migrations/20261206000000_schema_inicial.sql\` num projeto Supabase novo.
3. Rode \`importacao.sql\` no SQL Editor.
4. Envie as imagens listadas em \`imagens-para-upload.csv\` para o bucket \`produtos\` (use \`--copiar-imagens\` para ter a pasta pronta).
5. Rode \`validacao-pos-importacao.sql\`: todas as linhas com \`ok = true\` e as listas de imagens vazias.
`)
gravar('relatorio-validacao.md', md.join('\n'))
gravar('relatorio-validacao.json', JSON.stringify(relatorio, null, 2) + '\n')

console.log(`\nTXT -> Supabase (${relatorio.script})`)
console.log(`  origem (somente leitura): ${OP.origem}`)
console.log(`  saída:                    ${OP.saida}`)
console.log(`  categorias ${T.categorias} · subcategorias ${T.subcategorias} · produtos ${T.produtos} · imagens ${T.imagens}`)
console.log(`  clientes ${T.clientes} · vendas ${T.vendas} · itens ${T.itens} · total concluído R$ ${T.somaTotalVendasConcluidas}`)
console.log(`  erros ${relatorio.erros.length} · avisos ${relatorio.avisos.length}  ->  ${path.join(OP.saida, 'relatorio-validacao.md')}\n`)
process.exit(ok ? 0 : 1)
