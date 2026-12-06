# Integração — ROSNER site ↔ CRM (TXT) ↔ Gestão

Especificação técnica da integração entre a vitrine, o sistema de gestão (/gestao) e o CRM local em TXT.
Detalhes de implementação posteriores (ex.: ajustes de estoque do modo local como diferença em
`produtos.ajustesEstoque`, pedidos da vitrine com produtos demonstrativos registrados como item avulso e
a chave `proximo_produto_id` do CRM) estão no código e na auditoria (docs/AUDITORIA_MIGRACAO_SUPABASE.md).

Caminhos:
- SITE = `C:\...\rosner-ecommerce` (React 19 + Vite 8 + TS + React Router 7 + Framer Motion; alias `@` → `src`; base `/rosner-ecommerce/`; publicado no GitHub Pages).
- CRM = `C:\CRM_ECOMMERCE` (Node puro, sem dependências; `servidor.js` em 127.0.0.1:8080; "banco" em TXT).

Regras gerais (do usuário):
- Não remover componentes nem funcionalidades existentes; não alterar o layout da vitrine além do pedido (link "Área do Cliente" no rodapé).
- Nunca apagar arquivos TXT. Nenhum segredo no frontend. Nada de .env no git.
- Sem novas dependências npm (gráficos em SVG próprio). Sem novas plataformas de hospedagem.
- Honestidade: o modo local é DEMONSTRAÇÃO (dados só no navegador) e deve dizer isso; nada de login falso.
- Dados de clientes e vendas NUNCA são publicados no GitHub (só o catálogo de produtos ativos).

---------------------------------------------------------------------------------------------------

## 1. Visão geral

```
                ┌──────────────────────── navegador ────────────────────────┐
 Vitrine (/, /loja, /produto…)  ← catálogo (src/catalog/store) ← loader ──┐  │
 Gestão (/gestao/…, "Área do Cliente")  ← GestaoDataSource ───────────────┤  │
                                                                         │  │
   modo "crm"  → CrmSource  ── fetch HTTP (CORS + token) ─→ CRM servidor.js → TXT + IMG/
   modo "local"→ LocalSource ── localStorage (demonstração)                │
                                                                         │
 GitHub Pages: /rosner-ecommerce/catalogo/catalogo.json + catalogo/img/*  ←┘ (gerado pelo CRM: "Publicar no site")
```

- Modo **crm**: a gestão e a vitrine falam com o CRM local (http://127.0.0.1:8080). Funciona em
  `localhost:5173` (dev) e também no site publicado (https://tecno00005.github.io) no MESMO computador
  onde o CRM roda (o navegador pode pedir permissão de "acesso à rede local").
- Modo **local** (padrão para qualquer visitante): catálogo publicado (`catalogo.json`) + produtos
  demonstrativos; edições, vendas e clientes ficam no localStorage do navegador (demonstração).
- Publicação: o CRM gera `catalogo.json` + imagens dentro de `SITE/public/catalogo/`; o arquivo
  `PUBLICAR_SITE.bat` (no CRM) faz `git add public/catalogo && git commit && git push`, e o GitHub
  Actions republica o site.

---------------------------------------------------------------------------------------------------

## 2. CRM — formatos TXT (todos UTF-8, CRLF, separador `|`, gravação atômica .tmp + .bak já existente)

### 2.1 produtos.txt (ESTENDIDO, compatível com o legado)
Cabeçalho novo (19 colunas):
```
ID|NOME|CATEGORIA|SUBCATEGORIA|PRECO|ESTOQUE|IMAGENS|CADASTRADO_EM|ATUALIZADO_EM|MARCA|DESCRICAO|PRECO_PROMO|ATIVO|DESTAQUE|NOVIDADE|GENERO|TAMANHOS|CORES|SLUG
```
- Linhas legadas com 9 colunas continuam válidas: colunas ausentes assumem os padrões abaixo.
  O cabeçalho é reescrito para 19 colunas na próxima gravação (nunca perder dados).
- Padrões: MARCA `ROSNER`; DESCRICAO vazio; PRECO_PROMO vazio (= sem promoção); ATIVO `1`;
  DESTAQUE `0`; NOVIDADE `0`; GENERO `masculino`; TAMANHOS vazio; CORES vazio; SLUG gerado
  (`slugify(nome) + '-' + id`, minúsculo, sem acento, [a-z0-9-]).
- Listas (IMAGENS, TAMANHOS, CORES) separadas por `;`. Booleanos `1`/`0`. Preços com 2 casas.
- DESCRICAO até 1000 caracteres (`|`→`/`, quebras de linha → espaço, como `limparTexto`).
- GENERO ∈ `masculino|feminino|unissex`.
- PRECO_PROMO: vazio ou número 0 < promo < preco (se ≥ preco, gravar vazio).

### 2.2 clientes.txt (NOVO)
```
ID|NOME|EMAIL|TELEFONE|CIDADE|UF|OBSERVACAO|CADASTRADO_EM|ATUALIZADO_EM
```
ID inteiro sequencial. NOME obrigatório (≤120). EMAIL opcional (≤120, minúsculo, único quando
presente). TELEFONE ≤30. CIDADE ≤60. UF 2 letras maiúsculas ou vazio. OBSERVACAO ≤300.

### 2.3 vendas.txt (NOVO) — cabeçalho da venda
```
ID|DATA|CLIENTE_ID|CLIENTE_NOME|CANAL|PAGAMENTO|STATUS|SUBTOTAL|DESCONTO|FRETE|TOTAL|PEDIDO_SITE|OBSERVACAO|CRIADO_EM|ATUALIZADO_EM
```
- DATA `YYYY-MM-DD` (data da venda). CLIENTE_ID vazio = consumidor não identificado.
- CANAL ∈ `site|loja_fisica|whatsapp|instagram|outro`.
- PAGAMENTO ∈ `pix|credito|debito|dinheiro|boleto|outro`.
- STATUS ∈ `concluida|cancelada`.
- TOTAL = SUBTOTAL − DESCONTO + FRETE (servidor recalcula; nunca confia no cliente).
- PEDIDO_SITE: número do pedido da vitrine (ex.: `RSN-2026-123456`) ou vazio. Idempotência: um
  POST com PEDIDO_SITE já existente devolve a venda existente (200) sem duplicar nem baixar estoque.

### 2.4 venda_itens.txt (NOVO)
```
VENDA_ID|ITEM|PRODUTO_ID|PRODUTO_NOME|CATEGORIA|QUANTIDADE|PRECO_UNITARIO|TOTAL|TAMANHO|COR
```
- PRODUTO_ID: id numérico do CRM (ex.: `12`) ou id externo (ex.: `rsn-012`, produto demonstrativo da
  vitrine — "item avulso": registrado sem movimentar estoque).
- PRODUTO_NOME e CATEGORIA são cópias no momento da venda (histórico não muda se o produto mudar).

### 2.5 configuracoes.txt (NOVO) — `chave=valor`, uma por linha, `#` comenta
```
mostrar_demonstrativos=1
estoque_minimo=5
site_dir=C:\...\rosner-ecommerce
ultima_publicacao=
```

### 2.6 token_acesso.txt (NOVO, gerado no 1º start; NÃO publicar; NÃO está no repositório do site)
Uma linha com o código de acesso (`crypto.randomBytes(18).toString('base64url')`). Pode ser
regenerado apagando o arquivo (único arquivo que o usuário pode apagar; documentar no LEIAME).

---------------------------------------------------------------------------------------------------

## 3. CRM — API HTTP (JSON). Todas as respostas de erro: `{ "erro": "mensagem" }`

### 3.1 Segurança / CORS
- Mantém a checagem de Host: só `localhost:PORT` e `127.0.0.1:PORT` (proteção contra DNS rebinding).
- Origens permitidas além da própria: `http://localhost:5173`, `http://127.0.0.1:5173`,
  `http://localhost:4173`, `http://127.0.0.1:4173`, `https://tecno00005.github.io`, mais as da
  variável de ambiente `ROSNER_ORIGENS` (lista separada por vírgula).
- Pré-voo `OPTIONS` de origem permitida → 204 com `Access-Control-Allow-Origin: <origem>`,
  `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS`,
  `Access-Control-Allow-Headers: Content-Type, X-Rosner-Token`, `Access-Control-Max-Age: 600`,
  `Vary: Origin` e, se o pedido trouxer `Access-Control-Request-Private-Network: true`,
  `Access-Control-Allow-Private-Network: true`.
- Toda resposta para origem permitida leva `Access-Control-Allow-Origin: <origem>` e `Vary: Origin`.
- Requisição de origem externa permitida precisa do cabeçalho `X-Rosner-Token` igual ao
  token_acesso.txt (comparação em tempo constante) → senão 401 `{erro:"Código de acesso inválido."}`.
  Exceções sem token: `GET /api/status` e `GET /api/catalogo` (dados públicos).
- Requisições da própria página do CRM (sem Origin ou Origin = própria) continuam sem token (a UI
  antiga do CRM segue funcionando sem mudanças obrigatórias).
- Imagens `/img/*` continuam servidas (tags <img> não mandam Origin). Adicionar
  `Cross-Origin-Resource-Policy: cross-origin` nelas.

### 3.2 Endpoints
Existentes (comportamento preservado; respostas agora incluem os campos estendidos):
- `GET /api/status` → `{ ok, pasta, produtos, versao: 2, recursos: ["produtos","vendas","clientes","configuracoes","publicar"] }`
- `GET|POST /api/classificacoes` (igual).
- `GET /api/produtos` → `{ produtos: ProdutoCRM[] }`
- `POST /api/produtos` (campos legados obrigatórios; estendidos opcionais) → 201 ProdutoCRM
- `PUT /api/produtos/:id` → MESCLA: campos estendidos ausentes no corpo preservam o valor atual
  (a UI antiga só manda nome/categoria/subcategoria/preco/estoque). → 200 ProdutoCRM
- `DELETE /api/produtos/:id` (igual; apaga imagens do produto como hoje).
- `POST /api/produtos/:id/imagens` (corpo binário, igual) e `DELETE /api/produtos/:id/imagens/:arquivo` (igual).

Novos:
- `GET /api/acesso` → `{ token }` SOMENTE para a própria página do CRM (sem Origin ou Origin própria);
  origem externa → 403. (A UI do CRM mostra o código para o usuário copiar para o site.)
- `GET /api/catalogo` → `CatalogoPublico` (produtos ATIVOS apenas; sem token).
- `GET /api/clientes` → `{ clientes: ClienteCRM[] }`; `POST /api/clientes` → 201; `PUT /api/clientes/:id` → 200;
  `DELETE /api/clientes/:id` → 200 `{ok:true}` (409 se o cliente tiver vendas: "Cliente possui vendas registradas.").
- `GET /api/vendas` → `{ vendas: VendaCRM[] }` (cada venda com `itens`), ordenadas da mais recente.
- `POST /api/vendas` → 201 VendaCRM (ou 200 se PEDIDO_SITE repetido). Regras:
  - `itens` 1..100; quantidade inteira 1..9999; precoUnitario ≥ 0 (se ausente usa o preço vigente:
    precoPromo se houver, senão preco).
  - Para itens de produto CRM (`produtoId` `12` ou `crm-12`): valida existência e estoque
    (409 `"Estoque insuficiente para <nome> (disponível: N)."`) e baixa o estoque — tudo validado
    ANTES de gravar qualquer arquivo.
  - Itens com outro id (ex.: `rsn-012`): exigem `produtoNome`; sem baixa de estoque.
  - `cliente` (objeto ClienteInput) opcional: se vier sem `clienteId`, procura por email
    (case-insensitive) e reaproveita; senão cria. `clienteNome` fica copiado na venda.
  - Ordem de gravação: produtos.txt (estoque) → clientes.txt (se novo) → venda_itens.txt → vendas.txt.
- `POST /api/vendas/:id/cancelar` → 200 VendaCRM (status `cancelada`, devolve estoque dos itens CRM; 409 se já cancelada).
- `GET /api/configuracoes` → `Configuracoes`; `PUT /api/configuracoes` → mescla `mostrarDemonstrativos`
  (bool) e `estoqueMinimo` (int 0..9999) → 200 Configuracoes. (`site_dir` só por edição manual do TXT.)
- `POST /api/publicar` → gera `<site_dir>\public\catalogo\catalogo.json` + copia as imagens dos produtos
  ativos para `<site_dir>\public\catalogo\img\` (remove dessa pasta só arquivos `*.jpg|png|webp|gif`
  que não pertencem mais a produtos ativos) → 200 `{ ok, arquivo, produtos, imagens, geradoEm }`.
  Valida que `site_dir` existe e contém `package.json` e `vite.config.ts` (senão 400 explicando).
  Grava `ultima_publicacao` em configuracoes.txt. NUNCA inclui clientes/vendas.

### 3.3 JSON do CRM
```ts
ProdutoCRM = { id: number, nome, categoria /* nome de exibição: "Óculos" */, subcategoria,
  preco: number, estoque: number, imagens: string[] /* nomes de arquivo em IMG/ */,
  cadastradoEm, atualizadoEm /* "YYYY-MM-DDTHH:MM:SS" hora local */,
  marca, descricao, precoPromo: number|null, ativo: boolean, destaque: boolean, novidade: boolean,
  genero: 'masculino'|'feminino'|'unissex', tamanhos: string[], cores: string[], slug }
ClienteCRM = { id: number, nome, email, telefone, cidade, uf, observacao, cadastradoEm, atualizadoEm }
VendaCRM = { id: number, data, clienteId: number|null, clienteNome, canal, pagamento, status,
  subtotal, desconto, frete, total, pedidoSite, observacao, criadoEm, atualizadoEm,
  itens: Array<{ item: number, produtoId: string /* "12" ou "rsn-012" */, produtoNome, categoria,
  quantidade, precoUnitario, total, tamanho, cor }> }
Configuracoes = { mostrarDemonstrativos: boolean, estoqueMinimo: number, ultimaPublicacao: string|null }
CatalogoPublico = { versao: 1, geradoEm: string, configuracoes: { mostrarDemonstrativos: boolean },
  produtos: ProdutoCRM[] /* só ativos */ }
```
`POST/PUT /api/vendas` corpo: `{ data?, clienteId?, cliente?, canal, pagamento, desconto?, frete?,
observacao?, pedidoSite?, itens: [{ produtoId, quantidade, precoUnitario?, produtoNome?, categoria?, tamanho?, cor? }] }`.

---------------------------------------------------------------------------------------------------

## 4. SITE — camada de dados (`src/gestao/data/`) — dono: implementador "dados"

### 4.1 `src/gestao/data/types.ts` (exatamente estes nomes)
```ts
export type ModoFonte = 'crm' | 'local'
export type Genero = 'masculino' | 'feminino' | 'unissex'
export type Canal = 'site' | 'loja_fisica' | 'whatsapp' | 'instagram' | 'outro'
export type Pagamento = 'pix' | 'credito' | 'debito' | 'dinheiro' | 'boleto' | 'outro'
export type StatusVenda = 'concluida' | 'cancelada'
export type OrigemProduto = 'crm' | 'publicado' | 'demonstrativo' | 'local'

export interface Classificacao { categoria: string; subcategorias: string[] }

export interface ProdutoGestao {
  id: string                 // 'crm-12' | 'rsn-012' | 'loc-3'
  nome: string
  categoria: string          // nome de exibição ("Óculos")
  subcategoria: string
  preco: number
  precoPromo: number | null
  estoque: number
  marca: string
  descricao: string
  ativo: boolean
  destaque: boolean
  novidade: boolean
  genero: Genero
  tamanhos: string[]
  cores: string[]
  slug: string
  imagens: string[]          // URLs prontas para <img>
  arquivosImagem: string[]   // chaves para remover (mesma ordem de imagens)
  cadastradoEm: string
  atualizadoEm: string
  origem: OrigemProduto
  editavel: boolean          // false p/ demonstrativos no modo crm e p/ itens somente-leitura
}

export interface ProdutoInput {
  nome: string; categoria: string; subcategoria: string; preco: number; precoPromo: number | null
  estoque: number; marca: string; descricao: string; ativo: boolean; destaque: boolean
  novidade: boolean; genero: Genero; tamanhos: string[]; cores: string[]
}

export interface Cliente {
  id: string                 // 'crm-cli-4' no modo crm? NÃO: use o número como string ('4') no crm e 'loc-cli-4' no local
  nome: string; email: string; telefone: string; cidade: string; uf: string; observacao: string
  cadastradoEm: string; atualizadoEm: string
}
export type ClienteInput = Pick<Cliente, 'nome' | 'email' | 'telefone' | 'cidade' | 'uf' | 'observacao'>

export interface VendaItem {
  produtoId: string          // id do ProdutoGestao ('crm-12', 'rsn-012', 'loc-3')
  produtoNome: string; categoria: string
  quantidade: number; precoUnitario: number; total: number
  tamanho: string; cor: string
}
export interface Venda {
  id: string                 // número como string no crm ('17'); 'loc-v-17' no local
  data: string               // YYYY-MM-DD
  clienteId: string | null; clienteNome: string
  canal: Canal; pagamento: Pagamento; status: StatusVenda
  subtotal: number; desconto: number; frete: number; total: number
  pedidoSite: string; observacao: string
  criadoEm: string; atualizadoEm: string
  itens: VendaItem[]
}
export interface VendaInput {
  data: string
  clienteId: string | null
  cliente?: ClienteInput     // cria/reaproveita (por email) quando clienteId é null
  canal: Canal; pagamento: Pagamento
  desconto: number; frete: number; observacao: string; pedidoSite?: string
  itens: Array<{ produtoId: string; quantidade: number; precoUnitario?: number; produtoNome?: string; categoria?: string; tamanho?: string; cor?: string }>
}
export interface Configuracoes { mostrarDemonstrativos: boolean; estoqueMinimo: number; ultimaPublicacao: string | null }
export interface StatusFonte {
  modo: ModoFonte; conectado: boolean; titulo: string; descricao: string
  url?: string; podePublicar: boolean; ultimaPublicacao: string | null
}
export interface ResultadoPublicacao { arquivo: string; produtos: number; imagens: number; geradoEm: string }

export interface GestaoDataSource {
  readonly modo: ModoFonte
  status(): Promise<StatusFonte>
  listarClassificacoes(): Promise<Classificacao[]>
  adicionarSubcategoria(categoria: string, subcategoria: string): Promise<Classificacao[]>
  listarProdutos(): Promise<ProdutoGestao[]>
  criarProduto(input: ProdutoInput): Promise<ProdutoGestao>
  atualizarProduto(id: string, input: Partial<ProdutoInput>): Promise<ProdutoGestao>
  excluirProduto(id: string): Promise<void>
  enviarImagem(id: string, arquivo: Blob): Promise<ProdutoGestao>
  removerImagem(id: string, arquivo: string): Promise<ProdutoGestao>
  listarClientes(): Promise<Cliente[]>
  criarCliente(input: ClienteInput): Promise<Cliente>
  atualizarCliente(id: string, input: ClienteInput): Promise<Cliente>
  excluirCliente(id: string): Promise<void>
  listarVendas(): Promise<Venda[]>
  registrarVenda(input: VendaInput): Promise<Venda>
  cancelarVenda(id: string): Promise<Venda>
  obterConfiguracoes(): Promise<Configuracoes>
  salvarConfiguracoes(c: Partial<Pick<Configuracoes, 'mostrarDemonstrativos' | 'estoqueMinimo'>>): Promise<Configuracoes>
  publicarCatalogo?(): Promise<ResultadoPublicacao>          // só crm
  gerarDadosExemplo?(): Promise<{ vendas: number; clientes: number }> // só local
  limparDadosLocais?(): Promise<void>                       // só local
}
export class ErroGestao extends Error { status: number; constructor(mensagem: string, status = 0) }
```
(O comentário do `Cliente.id` acima já decide: crm → `'4'`; local → `'loc-cli-4'`. Venda: crm → `'17'`; local → `'loc-v-17'`. Produto: crm → `'crm-12'`.)

### 4.2 Outros módulos da camada de dados
- `src/gestao/data/conexao.ts`
  ```ts
  export type Conexao = { modo: 'local' } | { modo: 'crm'; url: string; token: string }
  export const CHAVE_CONEXAO = 'rosner:gestao:conexao:v1'
  export const URL_CRM_PADRAO = 'http://127.0.0.1:8080'
  export function lerConexao(): Conexao          // padrão { modo: 'local' }
  export function salvarConexao(c: Conexao): void // dispara evento 'rosner:conexao'
  export async function testarCrm(url: string, token: string): Promise<{ ok: boolean; produtos?: number; erro?: string }>
  ```
  (testarCrm: GET /api/status sem token e depois GET /api/configuracoes COM token para validar o código.)
- `src/gestao/data/crmSource.ts` — `export function criarCrmSource(url: string, token: string): GestaoDataSource`
  (fetch com timeout 8 s, header `X-Rosner-Token`, mapeia ids/URLs: imagem → `${url}/img/${encodeURIComponent(arq)}`;
  erros → `ErroGestao` com a mensagem `erro` do servidor; falha de rede → mensagem clara "Não foi possível falar com o CRM em <url>. Verifique se o INICIAR_SERVIDOR.bat está aberto.").
- `src/gestao/data/localSource.ts` — `export function criarLocalSource(): GestaoDataSource`
  - Chave `rosner:gestao:local:v1`: `{ versao: 1, produtos: { alterados: Record<string, ProdutoGestao>, removidos: string[], proximoId: number }, clientes: Cliente[], vendas: Venda[], proximoClienteId, proximaVendaId, configuracoes: { mostrarDemonstrativos, estoqueMinimo } }`.
  - Produtos efetivos = base (catálogo publicado → origem `publicado`, ids `crm-N`; + demonstrativos de `src/data/products.ts` → origem `demonstrativo`, se `mostrarDemonstrativos`) sobrepostos por `alterados`, menos `removidos`, mais os criados localmente (origem `local`, ids `loc-N`). Tudo `editavel: true` no modo local.
  - Imagens enviadas no modo local: redimensionar no navegador (canvas, lado maior ≤ 900 px, JPEG ~0.82), guardar como data URL; máx. 4 por produto; se o localStorage encher → `ErroGestao('Espaço do navegador esgotado…')`.
  - `registrarVenda` baixa estoque (via `alterados`), valida estoque, idempotente por `pedidoSite`; `cancelarVenda` devolve.
  - `gerarDadosExemplo`: cria ~8 clientes fictícios óbvios (ex.: "Cliente Exemplo 01") e ~120 vendas nos últimos 180 dias espalhadas entre produtos/canais/pagamentos, com `observacao: 'Dado de exemplo'`, SEM baixar estoque. `limparDadosLocais` apaga a chave.
- `src/gestao/data/index.ts`
  ```ts
  export * from './types'
  export { lerConexao, salvarConexao, testarCrm, URL_CRM_PADRAO, type Conexao } from './conexao'
  export function obterFonte(): GestaoDataSource   // conforme lerConexao(); memoiza por conexão
  export function notificarAlteracao(): void       // após mutações: recarrega o catálogo da vitrine + evento 'rosner:gestao-alterada'
  ```
- `src/gestao/data/GestaoContext.tsx`
  ```ts
  export function GestaoProvider({ children }): JSX.Element
  export function useGestao(): { fonte: GestaoDataSource; conexao: Conexao; versao: number;
    alterou(): void /* chama notificarAlteracao e incrementa versao */; trocarConexao(c: Conexao): void }
  export function useDadosGestao<T>(carregar: (f: GestaoDataSource) => Promise<T>, deps?: unknown[]):
    { dados: T | undefined; erro: string | null; carregando: boolean; recarregar(): void }
    // recarrega automaticamente quando `versao` ou `conexao` mudam
  ```
- `src/gestao/data/vendaSite.ts` — `export function registrarVendaDoSite(order: Order): Promise<void>`
  (usado pelo Checkout; canal `site`, pagamento `outro` (o checkout é demonstrativo e não coleta pagamento),
  cliente = dados do checkout (nome/email/telefone), `pedidoSite = order.id`, frete = order.shipping,
  desconto 0, preço unitário = `line.unitPrice`; nunca lança: falhas só em console.warn; timeout 6 s.)
- `src/gestao/data/format.ts` — rótulos pt-BR: `ROTULO_CANAL`, `ROTULO_PAGAMENTO`, `ROTULO_STATUS`,
  `CANAIS`, `PAGAMENTOS`; `hojeISO()`; `formatarDataBR(iso)`.

---------------------------------------------------------------------------------------------------

## 5. SITE — catálogo da vitrine (`src/catalog/`) — dono: implementador "dados"

- `src/catalog/mapper.ts`
  - `categoriaParaId(nome: string): CategoryId` (normaliza acento/caixa: Roupas→roupas, Bonés→bones,
    Óculos→oculos, Relógios→relogios, Perfumes→perfumes, Acessórios→acessorios; desconhecida→acessorios).
  - `produtoCrmParaGestao(p: ProdutoCRM, urlImagem: (arq: string) => string, origem): ProdutoGestao`.
  - `gestaoParaLoja(g: ProdutoGestao, base?: Product): Product` — base = produto demonstrativo original
    (preserva rating, reviews, highlights, focus, cores com hex, imagens Unsplash quando não alteradas).
    Produto sem base: `rating: 0, reviews: 0` (sem avaliações inventadas), `highlights` = [subcategoria,
    marca, "Cadastro ROSNER"…] simples, `image` = 1ª imagem ou `''`, `gallery` = imagens,
    `isNew = novidade`, `selection = destaque`, `stock = estoque`, `salePrice = precoPromo` (se < preco),
    `sizes = tamanhos` (sizeLabel 'Tamanho') se houver, `colors` = cores com hex de uma tabela simples
    (Preto #0b0b0b, Branco #f2f2f2, Dourado #c6a15b, Prata #c0c0c0, Marrom #5b3a29, Azul #1f3a5f,
    Cinza #6b6b6b, Verde #2f4f3a, Vermelho #8b1e1e, Bege #d8c7a8; outras #333), `releasedAt` = data
    de cadastro, `gender = genero`, `description` = descricao || `${nome} — ${subcategoria}.`
  - `demoParaGestao(p: Product): ProdutoGestao` (origem `demonstrativo`).
- `src/catalog/store.ts` — store síncrono (useSyncExternalStore):
  ```ts
  export function getCatalogo(): Product[]
  export function getVersaoCatalogo(): number
  export function definirCatalogo(lista: Product[], meta: { fonte: 'crm' | 'publicado' | 'local' | 'demo' }): void
  export function assinarCatalogo(fn: () => void): () => void
  export function useCatalogo(): Product[]          // re-renderiza quando muda
  export function useVersaoCatalogo(): number
  ```
  Valor inicial SÍNCRONO = cache `rosner:catalogo-cache:v1` (se existir e válido) senão `PRODUCTS`
  (demonstrativos). Assim os ids do carrinho/favoritos são conhecidos já na hidratação.
- `src/catalog/loader.ts`
  ```ts
  export function iniciarCatalogo(): void      // chamado em main.tsx; não bloqueia o render
  export function recarregarCatalogo(): Promise<void>
  ```
  - modo crm: `GET {url}/api/catalogo` (+ `GET /api/configuracoes` não é necessário: catálogo traz `configuracoes`).
  - modo local: `fetch(asset('catalogo/catalogo.json'), { cache: 'no-cache' })` + sobreposição local
    (mesma regra do LocalSource: usar a função exportada pelo localSource para calcular produtos efetivos).
  - Lista final = produtos ativos convertidos (`gestaoParaLoja`) + demonstrativos (se mostrarDemonstrativos)
    — sem duplicar ids; demonstrativos editados no modo local usam a versão editada; demonstrativos
    inativos/removidos não aparecem. Se a lista ficar VAZIA, usar `PRODUCTS` (a vitrine nunca fica vazia).
  - Falha de rede no modo crm → mantém o último catálogo (cache) e `console.warn`.
  - Salva no cache após sucesso. Escuta `storage` (outra aba) e o evento `rosner:gestao-alterada`.
- `public/catalogo/catalogo.json` inicial: `{ "versao": 1, "geradoEm": null, "configuracoes": { "mostrarDemonstrativos": true }, "produtos": [] }`
  e `public/catalogo/img/.gitkeep`.

### 5.1 Refatoração dos consumidores (manter API, só trocar a fonte)
- `src/utils/products.ts`: índices (BY_ID, BY_SLUG, HAYSTACKS) recalculados sob demanda quando
  `getVersaoCatalogo()` muda; `getSelection/getNewArrivals/getMostWanted/getRelated` leem `getCatalogo()`;
  `ALL_BRANDS` e `PRICE_BOUNDS` viram funções `getAllBrands()` / `getPriceBounds()` (manter também
  exports compatíveis se fizer sentido). Se `getSelection()` vier vazio, comportamento atual dos
  componentes deve continuar seguro.
- Atualizar: Filters.tsx (contagens via useCatalogo), Categories.tsx, Hero.tsx (PRODUCTS.length →
  catálogo; hotspots usam getProductById — se o produto do hotspot não existir mais, o hotspot some sem erro),
  SearchBox.tsx, ShopPage.tsx, PriceRange.tsx, useShopFilters.ts (parseFilters depende da versão do catálogo),
  FeaturedProducts/JustDropped/HomePage (re-render com useVersaoCatalogo), ProductPage (slug de produto
  carregado depois: mostrar NotFound só quando o catálogo final já carregou — `useCatalogo` + estado
  "carregando" exposto pelo store: `useCatalogoPronto(): boolean`), FavoritesPage/FavoritesContext,
  CartContext (`stockOf`, `sanitize`: não descartar itens enquanto o catálogo final não carregou;
  descartar/ajustar depois que carregar).
- `ProductDetails.tsx`: esconder a linha de avaliação quando `reviews === 0`.
- `SmartImage.tsx`: `src` vazio → já nasce em estado `error` (fallback com monograma); URLs `data:` e
  absolutas `http(s)` funcionam (sized() já devolve como está para não-Unsplash).
- `Checkout.tsx`: após `writeJSON(SITE.storage.lastOrder, order)`, chamar `void registrarVendaDoSite(order)`
  (não bloquear navegação, não mudar o fluxo/visual).

---------------------------------------------------------------------------------------------------

## 6. SITE — Gestão (UI)

Rotas (todas lazy, fora do Layout da vitrine — sem Header/Footer da loja; layout próprio):
| rota | arquivo (default export) | dono |
|---|---|---|
| `/gestao` | `src/pages/gestao/DashboardPage.tsx` | analytics |
| `/gestao/vendas` | `src/pages/gestao/VendasPage.tsx` | analytics |
| `/gestao/vendas/nova` | `src/pages/gestao/NovaVendaPage.tsx` | analytics |
| `/gestao/produtos` | `src/pages/gestao/ProdutosPage.tsx` | gestao-ui |
| `/gestao/produtos/novo` e `/gestao/produtos/:id` | `src/pages/gestao/ProdutoFormPage.tsx` | gestao-ui |
| `/gestao/clientes` | `src/pages/gestao/ClientesPage.tsx` | gestao-ui |
| `/gestao/configuracoes` | `src/pages/gestao/ConfiguracoesPage.tsx` | gestao-ui |

- `src/pages/gestao/GestaoApp.tsx` (gestao-ui): `GestaoProvider` + `GestaoLayout` + `<Routes>` relativos
  (montado em `App.tsx` como `<Route path="/gestao/*">` FORA do `<Layout>` da vitrine e fora do
  AnimatedRoutes, para não herdar header/footer/splash da loja). App.tsx: `useLocation().pathname.startsWith('/gestao')`
  decide qual árvore renderizar; os providers globais (Toast/Cart/…) podem continuar envolvendo tudo.
- `src/components/gestao/GestaoLayout.tsx` (gestao-ui): barra lateral (Dashboard, Vendas, Nova venda,
  Produtos, Clientes, Configurações, "Ver loja ↗" para `/`), topo com o selo do modo:
  - local: "Modo demonstração — dados salvos apenas neste navegador" (com link p/ Configurações)
  - crm: "Conectado ao CRM local (TXT) · <url>" ou erro de conexão destacado.
  Responsivo (≤ 900 px vira menu superior/gaveta). `document.title` via `useDocumentTitle`.
- Componentes compartilhados de UI da gestão (gestao-ui): `src/components/gestao/ui.tsx` exportando
  `PageHeader({ titulo, subtitulo?, acoes? })`, `Card`, `Kpi({ rotulo, valor, detalhe? })`, `EmptyState`,
  `StatusBadge`, `Spinner`, `ErroBox({ mensagem, onTentar })`, `Modal` (acessível: foco preso, Esc fecha),
  `Campo` (label+input), `formatBRL` reexport de `@/utils/format` se existir. Analytics pode usá-los.
- Estilos: `src/styles/gestao.css` (gestao-ui; layout, tabelas, formulários, badges) e
  `src/styles/gestao-dashboard.css` (analytics; gráficos/KPIs). gestao-ui adiciona os dois `@import`
  em `src/styles/index.css`. Identidade: preto #050505 + dourado (usar tokens de `src/styles/tokens.css`),
  tipografia do site, denso e legível (é ferramenta de trabalho), prefixo de classe `gst-`.
- Rodapé (gestao-ui): nova coluna em `src/components/layout/Footer.tsx`, título **"Área do Cliente"**,
  com links: "Acessar sistema de gestão" → `/gestao`, "Lançar venda" → `/gestao/vendas/nova`,
  "Produtos e estoque" → `/gestao/produtos`, e a etiqueta pequena "Acesso administrativo". Ajustar
  `ftr__grid` em `footer.css` para comportar 6 colunas sem quebrar o layout (desktop/tablet/mobile).

### 6.1 Produtos (gestao-ui)
Lista com busca (nome/ID/marca), filtro por categoria, por status (ativo/inativo), por origem, alerta
de estoque (≤ estoqueMinimo; 0 = esgotado), miniatura, preço (com promo), estoque, ações (editar,
ativar/desativar, excluir com confirmação). Formulário completo: todos os campos de `ProdutoInput`,
categoria/subcategoria vindas de `listarClassificacoes()` (+ adicionar subcategoria), upload de imagens
(arrastar/soltar, várias, pré-visualização, remover), validação igual à do servidor. Produtos
`editavel: false` abrem somente-leitura com aviso.

### 6.2 Clientes (gestao-ui)
Lista com busca, criar/editar/excluir (modal), e painel do cliente com histórico de compras (usa
`listarVendas()`): nº de compras, total gasto, ticket médio, última compra.

### 6.3 Configurações (gestao-ui)
- Fonte de dados: escolher "Demonstração local" ou "CRM local (TXT)"; para CRM: URL (padrão
  http://127.0.0.1:8080) + "Código de acesso" (campo password; explicar que aparece na janela do
  INICIAR_SERVIDOR.bat e no topo do painel do CRM), botão "Testar conexão", salvar.
- Vitrine: `mostrarDemonstrativos` (exibir produtos demonstrativos junto dos cadastrados) e `estoqueMinimo`.
- Publicação (só crm): botão "Publicar catálogo no site" → `publicarCatalogo()`, mostra resultado e
  instrução: "Agora execute PUBLICAR_SITE.bat na pasta C:\CRM_ECOMMERCE para enviar ao GitHub".
- Local: "Gerar dados de exemplo" e "Apagar dados locais" (confirmação).
- Texto honesto sobre segurança: modo local não tem login (os dados são só deste navegador); no
  modo CRM o código de acesso protege a escrita; a migração para Supabase Auth está planejada (docs).

### 6.4 Vendas e Dashboard (analytics)
- `src/gestao/analytics.ts` — funções puras (testáveis) sobre `Venda[]`, `ProdutoGestao[]`, `Cliente[]`:
  filtro por período (hoje, 7d, 30d, 90d, 12 meses, ano atual, personalizado de/até), canal, pagamento,
  categoria; ignora `cancelada` nas somas (mostra contagem de canceladas à parte); KPIs: faturamento,
  nº de vendas, ticket médio, itens vendidos, clientes únicos, desconto concedido, comparação com o
  período anterior de mesmo tamanho (Δ%); série temporal agrupada por dia/semana/mês (automático pelo
  tamanho do período, sem buracos — dias sem venda = 0); ranking por produto (qtd e receita), por
  categoria, por cliente (receita, nº compras, última compra), por canal, por pagamento; produtos sem
  venda no período; alertas de estoque (≤ estoqueMinimo).
- `src/components/gestao/charts/` — gráficos SVG próprios, acessíveis (role="img" + aria-label com
  resumo, tabela/lista alternativa), responsivos (viewBox + ResizeObserver ou CSS), com tooltip:
  `LineAreaChart` (série temporal), `BarList` (ranking horizontal), `DonutChart` (participação canal/
  pagamento, ≤ 6 fatias + "Outros"), `Sparkline`. CARREGAR A SKILL `dataviz` ANTES de escrever gráficos.
- `DashboardPage`: filtros no topo (período + canal + categoria), linha de KPIs com Δ%, gráfico de
  faturamento no tempo, por categoria, top produtos, top clientes, canal e pagamento, estoque crítico,
  últimas vendas. Estado vazio útil: sem vendas → CTA "Lançar primeira venda" e, no modo local,
  "Gerar dados de exemplo".
- `VendasPage`: tabela filtrável (período, status, canal, pagamento, busca por cliente/pedido/produto),
  totais do filtro, detalhe da venda (modal) com itens, botão "Cancelar venda" (confirmação; devolve
  estoque), exportar CSV do filtro (download local via Blob; `;` como separador, BOM UTF-8).
- `NovaVendaPage`: data (padrão hoje), cliente (buscar existente | novo rápido | não identificado),
  canal, pagamento, itens (buscar produto por nome/ID, só ativos com estoque > 0 aparecem primeiro;
  quantidade limitada ao estoque; preço unitário editável com padrão = promo ou preço; tamanho/cor se o
  produto tiver), desconto, frete, observação, resumo com total ao vivo, salvar → toast + ir para
  /gestao/vendas. Erros do servidor (ex.: estoque insuficiente) aparecem no formulário.
