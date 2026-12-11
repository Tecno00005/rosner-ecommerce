/**
 * Tipos da camada de dados da Gestão (Área do Cliente).
 * Fonte da verdade: CONTRATO DE INTEGRAÇÃO (seção 4.1). Não renomear.
 */

export type ModoFonte = 'crm' | 'local' | 'supabase'
export type Genero = 'masculino' | 'feminino' | 'unissex'
export type Canal = 'site' | 'loja_fisica' | 'whatsapp' | 'instagram' | 'outro'
/** 'crediario' só existe na Gestão (venda manual), nunca na loja virtual. */
export type Pagamento = 'pix' | 'credito' | 'debito' | 'dinheiro' | 'boleto' | 'crediario' | 'outro'
export type StatusVenda = 'concluida' | 'cancelada'
/** 'nuvem' = produto cadastrado no banco na nuvem (Supabase) */
export type OrigemProduto = 'crm' | 'publicado' | 'demonstrativo' | 'local' | 'nuvem'

export interface Classificacao {
  categoria: string
  subcategorias: string[]
}

export interface ProdutoGestao {
  /** 'crm-12' (CRM e nuvem) | 'rsn-012' | 'loc-3' */
  id: string
  nome: string
  /** Nome de exibição ("Óculos") */
  categoria: string
  subcategoria: string
  preco: number
  precoPromo: number | null
  estoque: number
  marca: string
  descricao: string
  ativo: boolean
  destaque: boolean
  novidade: boolean
  /** Selo "Últimas unidades" na vitrine (marcado manualmente no cadastro) */
  seloUltimas: boolean
  genero: Genero
  tamanhos: string[]
  cores: string[]
  slug: string
  /** URLs prontas para <img> */
  imagens: string[]
  /** Chaves para remover (mesma ordem de `imagens`) */
  arquivosImagem: string[]
  cadastradoEm: string
  atualizadoEm: string
  origem: OrigemProduto
  /** false p/ demonstrativos nos modos crm/supabase e p/ itens somente-leitura */
  editavel: boolean
  /**
   * Só banco na nuvem: grade de cores × tamanhos com estoque próprio (vazia = produto sem variação).
   * Com grade, `estoque` é a soma e `tamanhos`/`cores` são derivados pelo banco.
   */
  grade?: GradeCor[]
  /** Cor de cada imagem (mesma ordem de `imagens`; null = foto geral do produto) */
  corImagem?: Array<number | null>
}

export interface GradeTamanho {
  /** '' = tamanho único */
  tamanho: string
  estoque: number
}

export interface GradeCor {
  id: number
  nome: string
  /** '#RRGGBB' */
  hex: string
  /** URLs prontas para <img> (fotos desta cor, na ordem) */
  imagens: string[]
  /** Chaves das fotos (mesma ordem de `imagens`) */
  arquivosImagem: string[]
  tamanhos: GradeTamanho[]
}

/** Grade enviada para gravar. `estoque` ausente = mantém o valor atual no banco. */
export interface GradeCorInput {
  id?: number | null
  nome: string
  hex: string
  tamanhos: Array<{ tamanho: string; estoque?: number }>
}

/** Grade como vem do banco (vw_produtos.grade), com caminhos de imagem no bucket. */
export interface GradeCorCRM {
  id: number
  nome: string
  hex: string
  imagens: string[]
  tamanhos: Array<{ id?: number; tamanho: string; estoque: number }>
}

export interface ProdutoInput {
  nome: string
  categoria: string
  subcategoria: string
  preco: number
  precoPromo: number | null
  estoque: number
  marca: string
  descricao: string
  ativo: boolean
  destaque: boolean
  novidade: boolean
  /** Selo "Últimas unidades" (opcional: fontes sem a coluna ignoram) */
  seloUltimas?: boolean
  genero: Genero
  tamanhos: string[]
  cores: string[]
}

export interface Cliente {
  /** crm: número como string ('4'); local: 'loc-cli-4' */
  id: string
  nome: string
  email: string
  telefone: string
  cidade: string
  uf: string
  observacao: string
  cadastradoEm: string
  atualizadoEm: string
}
export type ClienteInput = Pick<Cliente, 'nome' | 'email' | 'telefone' | 'cidade' | 'uf' | 'observacao'>

export interface VendaItem {
  /** Nº do item na venda (1, 2, …) — usado por trocas/devoluções */
  item?: number
  /** id do ProdutoGestao ('crm-12', 'rsn-012', 'loc-3') */
  produtoId: string
  produtoNome: string
  categoria: string
  quantidade: number
  precoUnitario: number
  total: number
  tamanho: string
  cor: string
  /** Unidades já devolvidas por troca/devolução */
  qtdDevolvida?: number
}

export interface Venda {
  /** crm: número como string ('17'); local: 'loc-v-17' */
  id: string
  /** YYYY-MM-DD */
  data: string
  clienteId: string | null
  clienteNome: string
  canal: Canal
  pagamento: Pagamento
  status: StatusVenda
  subtotal: number
  desconto: number
  frete: number
  total: number
  pedidoSite: string
  observacao: string
  criadoEm: string
  atualizadoEm: string
  itens: VendaItem[]
  /** Crediário: data programada de recebimento (YYYY-MM-DD) */
  recebimentoPrevisto?: string | null
  /** false = valor ainda a receber (crediário ou ordem de pagamento de troca em aberto) */
  recebido?: boolean
  /** Valor já devolvido por trocas/devoluções (sai do faturamento) */
  valorDevolvido?: number
  /** Venda criada por uma troca: id da venda original */
  trocaOrigemId?: string | null
  /** Venda de troca: parte do total paga com o crédito dos itens devolvidos */
  creditoTroca?: number
  /** Cupom de desconto usado (o valor está em `desconto`) */
  cupom?: string | null
}

export interface VendaInput {
  data: string
  clienteId: string | null
  /** Cria/reaproveita (por email) quando clienteId é null */
  cliente?: ClienteInput
  canal: Canal
  pagamento: Pagamento
  desconto: number
  frete: number
  observacao: string
  pedidoSite?: string
  /** Obrigatório quando pagamento = 'crediario' (YYYY-MM-DD) */
  recebimentoPrevisto?: string
  itens: Array<{
    produtoId: string
    quantidade: number
    precoUnitario?: number
    produtoNome?: string
    categoria?: string
    tamanho?: string
    cor?: string
  }>
}

export interface Configuracoes {
  mostrarDemonstrativos: boolean
  estoqueMinimo: number
  ultimaPublicacao: string | null
}

export interface StatusFonte {
  modo: ModoFonte
  conectado: boolean
  titulo: string
  descricao: string
  url?: string
  podePublicar: boolean
  ultimaPublicacao: string | null
}

export interface ResultadoPublicacao {
  arquivo: string
  produtos: number
  imagens: number
  geradoEm: string
  /** Extensão opcional: avisos do CRM (ex.: imagem que não existe mais na pasta IMG) */
  avisos?: string[]
}

export interface GestaoDataSource {
  readonly modo: ModoFonte
  status(): Promise<StatusFonte>
  listarClassificacoes(): Promise<Classificacao[]>
  adicionarSubcategoria(categoria: string, subcategoria: string): Promise<Classificacao[]>
  listarProdutos(): Promise<ProdutoGestao[]>
  criarProduto(input: ProdutoInput): Promise<ProdutoGestao>
  atualizarProduto(id: string, input: Partial<ProdutoInput>): Promise<ProdutoGestao>
  excluirProduto(id: string): Promise<void>
  /** `corId` (só banco na nuvem): amarra a foto a uma cor da grade */
  enviarImagem(id: string, arquivo: Blob, corId?: number | null): Promise<ProdutoGestao>
  removerImagem(id: string, arquivo: string): Promise<ProdutoGestao>
  /** Só banco na nuvem: grava a grade inteira (cores, tamanhos, quantidades) numa transação */
  salvarGrade?(id: string, grade: GradeCorInput[]): Promise<ProdutoGestao>
  /** Só banco na nuvem: muda a cor de uma foto já enviada (null = foto geral) */
  definirCorImagem?(id: string, arquivo: string, corId: number | null): Promise<ProdutoGestao>
  listarClientes(): Promise<Cliente[]>
  criarCliente(input: ClienteInput): Promise<Cliente>
  atualizarCliente(id: string, input: ClienteInput): Promise<Cliente>
  excluirCliente(id: string): Promise<void>
  listarVendas(): Promise<Venda[]>
  registrarVenda(input: VendaInput): Promise<Venda>
  cancelarVenda(id: string): Promise<Venda>
  obterConfiguracoes(): Promise<Configuracoes>
  salvarConfiguracoes(
    c: Partial<Pick<Configuracoes, 'mostrarDemonstrativos' | 'estoqueMinimo'>>,
  ): Promise<Configuracoes>
  /** Só crm (na nuvem não existe: as alterações aparecem na hora para os visitantes) */
  publicarCatalogo?(): Promise<ResultadoPublicacao>
  /** Só local */
  gerarDadosExemplo?(): Promise<{ vendas: number; clientes: number }>
  /** Só local */
  limparDadosLocais?(): Promise<void>
  /** Só banco na nuvem: trocas e devoluções */
  listarTrocas?(): Promise<TrocaDevolucao[]>
  registrarTrocaDevolucao?(input: TrocaInput): Promise<ResultadoTroca>
  /** Só banco na nuvem: crediário/ordem de pagamento recebidos */
  marcarRecebido?(vendaId: string, pagamento?: Pagamento): Promise<Venda>
  listarVales?(): Promise<Vale[]>
  alterarVale?(id: string, status: StatusVale): Promise<Vale>
  /** Só banco na nuvem: cupons de desconto da loja virtual */
  listarCupons?(): Promise<Cupom[]>
  salvarCupom?(input: CupomInput, id?: string): Promise<Cupom>
  excluirCupom?(id: string): Promise<void>
}

/* ───────────── Cupons de desconto (banco na nuvem) ───────────── */

export type TipoCupom = 'percentual' | 'valor'

export interface Cupom {
  id: string
  /** Sempre em maiúsculas: A-Z e 0-9, de 3 a 20 caracteres */
  codigo: string
  descricao: string
  tipo: TipoCupom
  /** percentual: 1 a 100 (%); valor: reais */
  valor: number
  /** compra mínima (0 = sem mínimo) */
  valorMinimo: number
  /** validade (YYYY-MM-DD) ou null = sem limite */
  inicio: string | null
  fim: string | null
  /** null = usos ilimitados */
  limiteUsos: number | null
  usos: number
  ativo: boolean
  criadoEm: string
}

export type CupomInput = Omit<Cupom, 'id' | 'usos' | 'criadoEm'>

/* ───────────── Trocas e devoluções (banco na nuvem) ───────────── */

export type TipoTroca = 'devolucao' | 'troca'
export type ResolucaoTroca = 'reembolso' | 'vale_presente' | 'desconto' | 'pagamento_pendente' | 'pago' | 'sem_diferenca'
export type StatusVale = 'ativo' | 'usado' | 'cancelado'
/** Como o dinheiro volta ao cliente num reembolso */
export type FormaReembolso = 'pix' | 'dinheiro' | 'credito' | 'debito' | 'outro'

export interface ItemDevolvido {
  item: number
  produtoId: string
  produtoNome: string
  quantidade: number
  precoUnitario: number
  total: number
  tamanho: string
  cor: string
}

export interface TrocaDevolucao {
  id: string
  tipo: TipoTroca
  data: string
  vendaId: string
  vendaNovaId: string | null
  clienteNome: string
  valorDevolvido: number
  valorNovo: number
  /** valorNovo − valorDevolvido (> 0: cliente paga; < 0: crédito do cliente) */
  diferenca: number
  resolucao: ResolucaoTroca
  /** reembolso: forma usada para devolver o dinheiro (null se não informada) */
  formaReembolso: FormaReembolso | null
  valeId: string | null
  itens: ItemDevolvido[]
  motivo: string
  criadoEm: string
}

export interface Vale {
  id: string
  codigo: string
  tipo: 'vale_presente' | 'desconto'
  valor: number
  status: StatusVale
  clienteNome: string
  vendaOrigemId: string | null
  observacao: string
  usadoEm: string | null
  criadoEm: string
}

export interface TrocaInput {
  tipo: TipoTroca
  vendaId: string
  itens: Array<{ item: number; quantidade: number }>
  motivo: string
  /** devolução: reembolso | vale_presente; troca com crédito sobrando: reembolso | vale_presente | desconto */
  resolucao?: 'reembolso' | 'vale_presente' | 'desconto'
  /** reembolso: como o dinheiro volta ao cliente */
  formaReembolso?: FormaReembolso
  novos?: VendaInput['itens']
  /** troca com diferença a pagar: 'pendente' = ordem de pagamento em aberto */
  pagamentoDiferenca?: Pagamento | 'pendente'
  recebimentoPrevisto?: string
}

export interface ResultadoTroca {
  troca: TrocaDevolucao
  venda: Venda
  vendaNova: Venda | null
  vale: Vale | null
}

/** Erro "amigável" da camada de dados: `message` já pode ser exibida ao usuário. */
export class ErroGestao extends Error {
  status: number
  constructor(mensagem: string, status = 0) {
    super(mensagem)
    this.name = 'ErroGestao'
    this.status = status
  }
}

/* ───────────── JSON do CRM (seção 3.3) — usado pelos mapeadores ───────────── */

export interface ProdutoCRM {
  id: number
  nome: string
  categoria: string
  subcategoria: string
  preco: number
  estoque: number
  imagens: string[]
  cadastradoEm: string
  atualizadoEm: string
  marca: string
  descricao: string
  precoPromo: number | null
  ativo: boolean
  destaque: boolean
  novidade: boolean
  /** Só banco na nuvem (ausente no CRM/catalogo.json = false) */
  seloUltimas?: boolean
  genero: Genero
  tamanhos: string[]
  cores: string[]
  slug: string
  /** Só banco na nuvem (ausente no CRM/catalogo.json) */
  grade?: GradeCorCRM[]
}

export interface ClienteCRM {
  id: number
  nome: string
  email: string
  telefone: string
  cidade: string
  uf: string
  observacao: string
  cadastradoEm: string
  atualizadoEm: string
}

export interface VendaItemCRM {
  item: number
  produtoId: string
  produtoNome: string
  categoria: string
  quantidade: number
  precoUnitario: number
  total: number
  tamanho: string
  cor: string
  qtdDevolvida?: number
}

export interface VendaCRM {
  id: number
  data: string
  clienteId: number | null
  clienteNome: string
  canal: Canal
  pagamento: Pagamento
  status: StatusVenda
  subtotal: number
  desconto: number
  frete: number
  total: number
  pedidoSite: string
  observacao: string
  criadoEm: string
  atualizadoEm: string
  itens: VendaItemCRM[]
  /** Só banco na nuvem */
  recebimentoPrevisto?: string | null
  recebido?: boolean
  valorDevolvido?: number
  trocaOrigemId?: number | null
  creditoTroca?: number
  cupom?: string | null
}

export interface CatalogoPublico {
  versao: 1
  geradoEm: string | null
  configuracoes: { mostrarDemonstrativos: boolean }
  produtos: ProdutoCRM[]
}
