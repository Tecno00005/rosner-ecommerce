# Auditoria para migração de persistência — ROSNER → Supabase

| | |
|---|---|
| **Status** | PROPOSTA. Nada foi executado: não há projeto Supabase, chave, banco nem dado migrado. |
| **Data** | 2026-12-06 |
| **Escopo** | CRM original (`C:\CRM_ECOMMERCE_BACKUP_2026-12-06`, antes da integração), CRM atual (`C:\CRM_ECOMMERCE`), site `rosner-ecommerce` (`src/gestao/data`, `src/catalog`, `src/data/products.ts`, `src/config/*`, `src/utils/storage.ts`, `src/context/*`) e o contrato de integração. |
| **Alvo** | Supabase (PostgreSQL + Supabase Client/Auth/Storage + RLS). React + Vite + GitHub Pages continuam. Sem VPS/backend próprio. |
| **Restrições desta etapa** | Nenhuma funcionalidade, layout, componente ou tecnologia foi alterado; nenhum TXT foi removido ou modificado; nada foi executado em banco. |
| **Entregáveis** | este documento · `supabase/migrations/20261206000000_schema_inicial.sql` · `scripts/migracao/txt-para-supabase.mjs` · `supabase/README.md` · linha `migracao-saida/` no `.gitignore` |

## Resumo executivo

1. **Volume real hoje é mínimo**, o que torna este o melhor momento para migrar: `produtos.txt` tem só o cabeçalho
   (0 produtos, ainda no formato legado de 9 colunas), `classificacoes.txt` tem 6 categorias e 24 subcategorias,
   `IMG\` está vazia e `clientes.txt`, `vendas.txt`, `venda_itens.txt`, `configuracoes.txt` e `token_acesso.txt`
   **ainda não existem** (são criados por `iniciarArquivos()` — `C:\CRM_ECOMMERCE\servidor.js:858` — na primeira
   vez que o servidor v2 for iniciado). Conferido rodando o script de migração em modo leitura sobre o CRM real e
   sobre o backup.
2. **Nove tabelas**, todas justificadas por uso real no código: `categorias`, `subcategorias`, `produtos`,
   `produto_imagens`, `clientes`, `vendas`, `venda_itens`, `configuracoes`, `perfis`. **`banners` não entra**: o hero
   é configuração estática (`src/config/campaign.ts`) e não existe dado, TXT, endpoint ou tela de banners.
3. **Nenhum backend próprio é necessário.** Leitura pública pela chave anon + RLS; Gestão autenticada pelo Supabase
   Auth (substitui o `token_acesso.txt`); imagens no Storage; operações que precisam de atomicidade (venda com baixa
   de estoque, cancelamento, pedido do checkout) viram funções RPC no próprio Postgres.
4. **O checkout público grava pedido por uma RPC `SECURITY DEFINER`** que recalcula preço, frete, data e canal no banco,
   valida estoque de forma atômica, é idempotente por número do pedido e tem limites antiabuso.
5. **Publicação muda**: o catálogo passa a ser lido direto do Supabase (alteração na Gestão aparece na hora para
   todos os visitantes). O GitHub Pages continua servindo só o front; `catalogo.json` vira contingência opcional.
6. **Decisão pendente do usuário**: o contrato proíbe novas dependências npm, mas o caminho oficial é
   `@supabase/supabase-js`. Alternativa sem dependência: REST direto com `fetch` (seção 2.6).
7. **Plano de volta garantido**: TXT intocados, modo `crm` continua funcionando e a nova fonte entra atrás de uma
   opção (feature flag) — desligar a opção devolve o comportamento atual.

---------------------------------------------------------------------------------------------------------------------

## 1. Arquitetura atual

### 1.1 Visão geral

```
                                   NAVEGADOR (qualquer visitante)
 ┌───────────────────────────────────────────────────────────────────────────────────────────┐
 │ Vitrine (/, /loja, /produto/:slug, /favoritos, /checkout, /pedido/:id)                     │
 │   src/catalog/store.ts  ← loader.ts ─┬─ modo "local": GET catalogo/catalogo.json (Pages)    │
 │   (cache rosner:catalogo-cache:v1)   │                + src/data/products.ts (41 demos)     │
 │                                      │                + edições locais (localStorage)       │
 │                                      └─ modo "crm":   GET http://127.0.0.1:8080/api/catalogo│
 │   Carrinho/Favoritos/Último pedido → localStorage (src/utils/storage.ts)                    │
 │   Checkout → registrarVendaDoSite() → fonte ativa (crm ou local)                            │
 │                                                                                             │
 │ Gestão (/gestao/*, "Área do Cliente")  → GestaoDataSource (src/gestao/data/index.ts)        │
 │   modo "local" → localSource.ts → localStorage rosner:gestao:local:v1 (DEMONSTRAÇÃO)        │
 │   modo "crm"   → crmSource.ts   → fetch + X-Rosner-Token ─────────────┐                     │
 └────────────────────────────────────────────────────────────────────────┼────────────────────┘
                                                                          ▼  (só no MESMO PC)
                         C:\CRM_ECOMMERCE\servidor.js (Node puro, 127.0.0.1:8080)
                         produtos.txt · classificacoes.txt · clientes.txt · vendas.txt ·
                         venda_itens.txt · configuracoes.txt · token_acesso.txt · IMG\
                                   │ POST /api/publicar
                                   ▼
          <site>\public\catalogo\catalogo.json + img\  ──PUBLICAR_SITE.bat (git add/commit/push)──►
          GitHub → Actions (.github/workflows/deploy.yml: npm ci + build) → GitHub Pages
```

### 1.2 Vitrine estática (GitHub Pages)

- React 19 + Vite 8 + TS, `base: '/rosner-ecommerce/'` (`vite.config.ts`), SPA com `404.html` = `index.html`
  (plugin `spaFallback`). Deploy por `.github/workflows/deploy.yml` a cada push na `main`.
- Catálogo síncrono em `src/catalog/store.ts` (valor inicial = cache `rosner:catalogo-cache:v1` — `store.ts:14,63` —
  ou `PRODUCTS`), carregado por `src/catalog/loader.ts` (`iniciarCatalogo()` chamado em `src/main.tsx:37`;
  `carregar()` em `loader.ts:62`). A vitrine nunca fica vazia: lista vazia → demonstrativos (`finalizar`, `loader.ts:33`).
- `src/data/products.ts`: **41** produtos demonstrativos fictícios (ids `rsn-001`…; o comentário do arquivo diz 40)
  com dados que não existem no CRM (rating, reviews, highlights, cores com hex, imagens Unsplash).
- `src/config/site.ts`: regras de frete demonstrativas (`freeShippingThreshold: 599`, `flatShipping: 29.9` —
  linhas 9-10) e chaves do localStorage (linhas 12-16). `src/config/campaign.ts`: hero e hotspots estáticos
  (`HERO_HOTSPOTS`, linha 27, apontando para `rsn-035` e `rsn-021`).

### 1.3 CRM original (backup — estado ANTES da integração)

`C:\CRM_ECOMMERCE_BACKUP_2026-12-06\servidor.js` (466 linhas):
- Só **produtos** e **classificações**: `produtos.txt` com 9 colunas (`CAMPOS`, linha 23), `classificacoes.txt`
  (`Categoria: Sub1, Sub2`) e pasta `IMG\`.
- Rotas: `GET /api/status` (292), `GET|POST /api/classificacoes` (296), `GET|POST /api/produtos` (315),
  `PUT|DELETE /api/produtos/:id` (330-351), `POST /api/produtos/:id/imagens` (353), `DELETE …/imagens/:arquivo` (374).
- Segurança: `origemPermitida()` (278) — só `localhost:PORT`/`127.0.0.1:PORT` e nenhuma origem externa. Nenhum site
  conseguia falar com ele.
- Gravação atômica `gravarTexto()` (63: `.tmp` + `rename`, `.bak` opcional); linhas inválidas eram **descartadas** na
  próxima gravação (`lerProdutos`, 105, ignorava e `salvarProdutos`, 131, regravava sem elas).

### 1.4 CRM atual (após a integração)

`C:\CRM_ECOMMERCE\servidor.js` (1310 linhas), ainda Node puro sem dependências:
- TXT: produtos (19 colunas, compatível com as 9 legadas — `CAMPOS_LEGADO`/`CAMPOS`, 32-33), clientes (34),
  vendas (35), venda_itens (36), configuracoes (`chave=valor`, `CONFIG_INICIAL` 49), token (29).
- Leitura genérica `analisarTabela()` (209) que **preserva** linhas inválidas ao regravar (`salvarTabela`, 233).
- Regras de negócio: `validarProduto()` (334, PUT mescla campos ausentes), `validarCliente()` (435, e-mail único),
  `registrarVenda()` (551-686: valida tudo antes de gravar, idempotente por `PEDIDO_SITE`, baixa estoque, cria/reaproveita
  cliente por e-mail, ordem de gravação produtos → clientes → itens → vendas), cancelamento (1167-1191),
  `publicarCatalogo()` (767), configurações (`lerConfig` 690, `gravarConfig` 704, `obterConfiguracoes` 720).
- Acesso: `classificarAcesso()` (955) — "própria" (painel do CRM, sem token) ou "externa" (localhost:5173/4173 e
  `https://tecno00005.github.io`, exige `X-Rosner-Token` comparado em tempo constante por `tokenValido()`, 832);
  rotas públicas sem token: `/api/status`, `/api/catalogo`, `/img/*` (`rotaPublica`, 965).
- Limitação estrutural: o servidor escuta em `127.0.0.1` (1286) — **só funciona no computador onde roda**.
  Cada operação relê e regrava o arquivo inteiro (custo O(n) por gravação) e não há transação entre arquivos: uma
  falha entre `salvarItens` e `salvarVendas` deixa itens órfãos (o próprio CRM contorna gerando o próximo id por
  `max(vendas, itens) + 1`, linha 661).

### 1.5 Gestão no site e modos `crm`/`local`

- Interface única `GestaoDataSource` (`src/gestao/data/types.ts:159`) com duas implementações:
  `criarCrmSource()` (`crmSource.ts:204`) e `criarLocalSource()` (`localSource.ts:467`). `obterFonte()`
  (`index.ts:34`) escolhe pela conexão salva (`conexao.ts:38`, chave `rosner:gestao:conexao:v1`).
- Modo **local** (padrão de qualquer visitante): demonstração honesta — produtos efetivos = catálogo publicado +
  demonstrativos + edições do navegador (`produtosEfetivosLocais`, `localSource.ts:234`); imagens viram data URL
  (`redimensionarImagem`, 389; máx. 4 — linha 34); vendas/clientes só neste navegador.
- Modo **crm**: tudo vai ao CRM local com o código de acesso no cabeçalho (`requisitarCrm`, `crmSource.ts:52`).
- Telas e métodos usados: Dashboard (`listarVendas`, `listarProdutos`, `obterConfiguracoes`, `gerarDadosExemplo`),
  Vendas (`listarVendas`, `cancelarVenda`), Nova venda (`listarClientes`, `listarProdutos`, `registrarVenda`),
  Produtos (`listarProdutos`, `obterConfiguracoes`, `atualizarProduto`, `excluirProduto`), Formulário de produto
  (`listarClassificacoes`, `adicionarSubcategoria`, `criarProduto`, `atualizarProduto`, `enviarImagem`,
  `removerImagem`, `excluirProduto`), Clientes (`listarClientes`, `listarVendas`, `criar/atualizar/excluirCliente`),
  Configurações (`status`, `obterConfiguracoes`, `salvarConfiguracoes`, `publicarCatalogo`, `gerarDadosExemplo`,
  `limparDadosLocais`), layout (`status`).

### 1.6 Publicação atual

`POST /api/publicar` → `publicarCatalogo()` (`servidor.js:767`) grava `<site_dir>\public\catalogo\catalogo.json`
(só produtos **ativos**, nunca clientes/vendas) e copia as imagens para `public\catalogo\img\` → o usuário roda
`PUBLICAR_SITE.bat` (`git add public/catalogo` → `commit` → `push origin main`, linhas 87-108) → Actions rebuilda e
republica o site. Toda mudança de catálogo exige um commit e um deploy (minutos).

### 1.7 Persistência no navegador (inventário completo)

| chave | arquivo:linha | conteúdo |
|---|---|---|
| `rosner:cart:v1` | `src/context/CartContext.tsx:155,167` (`SITE.storage.cart`) | itens do carrinho (`productId`, qtd, tamanho, cor) |
| `rosner:favorites:v1` | `src/context/FavoritesContext.tsx:42,51` | ids favoritos |
| `rosner:last-order:v1` | `src/components/Checkout.tsx:171`, `src/pages/OrderPage.tsx:16` | último pedido (inclui nome, telefone, e-mail e endereço do comprador) |
| `rosner:catalogo-cache:v1` | `src/catalog/store.ts:14,90` | catálogo final (para render síncrono) |
| `rosner:gestao:conexao:v1` | `src/gestao/data/conexao.ts:11,53` | modo + URL do CRM + **código de acesso** |
| `rosner:gestao:local:v1` | `src/gestao/data/localSource.ts:32,171` | dados da demonstração (produtos alterados, clientes, vendas, configurações, imagens em data URL) |
| `rosner:chunk-reload`, `rosner:splash`, `rosner:motion` | `src/main.tsx:26`, `src/utils/intro.ts:69`, `src/utils/motionPref.ts:11` | sessionStorage de UI (sem dados de negócio) |

`src/utils/storage.ts` (`readJSON`/`writeJSON`/`removeKey`) nunca lança: sem armazenamento o site segue sem persistir.

---------------------------------------------------------------------------------------------------------------------

## 2. Arquitetura proposta

### 2.1 Visão geral

```
                                      NAVEGADOR
 ┌──────────────────────────────────────────────────────────────────────────────────────────┐
 │ Vitrine  ── supabase-js/REST com CHAVE ANON (pública) ─┐                                  │
 │   lê: vw_produtos (só ativos, via RLS), configuracoes.mostrar_demonstrativos               │
 │   imagens: <SUPABASE_URL>/storage/v1/object/public/produtos/<id>/<arquivo>                 │
 │   checkout: rpc('registrar_pedido_site')  (SECURITY DEFINER, validado no banco)            │
 │   carrinho/favoritos/último pedido: continuam no localStorage                              │
 │                                                                                            │
 │ Gestão  ── login Supabase Auth (e-mail + senha; só administradores) ──┐                    │
 │   SupabaseSource (nova implementação de GestaoDataSource, modo "supabase")                 │
 │   CRUD direto nas tabelas (RLS: is_admin()) + rpc registrar_venda / cancelar_venda         │
 │   upload/remoção de imagens no bucket "produtos" (policies: is_admin())                    │
 └────────────────────────────────────────────────────────────┼──────────────────────────────┘
                                                              ▼
            Supabase (gerenciado): PostgREST · Auth · Storage · PostgreSQL (RLS em todas as tabelas)
            sem service_role no front · sem servidor próprio · sem segredo no GitHub

 GitHub Pages: só o front (HTML/JS/CSS + demonstrativos). Deploy só quando o CÓDIGO muda.
 C:\CRM_ECOMMERCE: intocado; segue funcionando no modo "crm" como plano de volta.
```

### 2.2 Componentes

| componente | papel | substitui |
|---|---|---|
| **PostgreSQL** | 9 tabelas, constraints, gatilhos, view `vw_produtos`, RPCs | os TXT e as regras de `servidor.js` |
| **PostgREST** (API automática) | leitura/escrita com JWT do usuário; RLS decide o que cada um vê | endpoints `/api/*` |
| **Auth** | login de administradores; cadastro público **desligado**; `perfis.admin` | `token_acesso.txt` + `X-Rosner-Token` + `/api/acesso` |
| **Storage** | bucket público `produtos` (leitura por URL pública; escrita só admin) | pasta `IMG\` + `public/catalogo/img/` |
| **RLS** | visitante só lê produtos ativos e dados públicos; clientes/vendas só admin | checagem de Host/Origin/token |
| **RPC** | `registrar_pedido_site` (anon), `registrar_venda` e `cancelar_venda` (admin) | `registrarVenda()` e cancelamento do CRM |

### 2.3 Como fica a publicação

- O catálogo passa a ser lido **direto do Supabase** pela vitrine (`vw_produtos` + `configuracoes`). Cadastrar,
  editar, ativar/desativar ou mudar estoque na Gestão reflete para todos os visitantes na próxima carga do catálogo —
  sem `catalogo.json`, sem `git push`, sem rebuild.
- O GitHub Pages continua servindo **só o front**. O Actions roda apenas quando o código muda.
- `public/catalogo/catalogo.json` **fica** (não é removido) como contingência: se o Supabase estiver fora do ar ou o
  projeto gratuito estiver pausado (seção 8), o loader cai no `catalogo.json` e/ou nos demonstrativos, como já faz
  hoje com falha de rede. Opcional no futuro: um script que exporte `vw_produtos` para esse arquivo.
- `POST /api/publicar` e `PUBLICAR_SITE.bat` continuam existindo para o modo `crm`; no modo `supabase` o botão
  "Publicar catálogo" não aparece (`publicarCatalogo` é opcional na interface — `types.ts:182`).

### 2.4 Configuração do front (sem segredos)

- Variáveis de build: `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave anon/publishable — **pública por design**).
  Em desenvolvimento: `.env.local` (já ignorado por `.env.*` no `.gitignore`); documentar nomes em `.env.example`.
  No GitHub Actions: *Repository variables* (`vars.VITE_SUPABASE_URL`, `vars.VITE_SUPABASE_ANON_KEY`) passadas como
  `env` no passo `npm run build` de `deploy.yml` (mudança futura, não feita agora).
- Sem as variáveis, o site se comporta **exatamente como hoje** (feature flag implícita). Flag explícita sugerida:
  `VITE_FONTE_CATALOGO=supabase|publicado`.
- No Supabase: *Authentication → URL Configuration* com `https://tecno00005.github.io/rosner-ecommerce/` e
  `http://localhost:5173`; cadastro público desligado.

### 2.5 Por que não é preciso backend próprio

Todas as operações do CRM têm equivalente seguro sem servidor nosso: leituras e CRUD de administrador → PostgREST +
RLS; upload/remoção de imagem → Storage + policies; operações multi-tabela que exigem atomicidade e regras que não
podem ficar no navegador (estoque, totais, idempotência, preço do checkout) → funções PL/pgSQL executadas **dentro**
do banco. Nenhuma operação precisa de chave secreta no cliente.

Única exceção que poderia se justificar, e ainda assim **dentro do Supabase** (Edge Function, não VPS): limitar
pedidos do checkout por IP e/ou exigir captcha (Cloudflare Turnstile) antes de chamar a RPC, ou enviar e-mail de
confirmação. O banco não enxerga o IP do visitante; a RPC proposta já limita por e-mail e globalmente (seção 6.6).
Recomendação: começar sem Edge Function e adicioná-la só se houver abuso.

### 2.6 Cliente Supabase — decisão de dependência (pendente)

| opção | prós | contras |
|---|---|---|
| **A. `@supabase/supabase-js`** (recomendada) | oficial; renova o token de sessão sozinho; upload no Storage, RPC e Auth prontos | quebra a regra "sem novas dependências npm" do contrato → exige aprovação explícita; ~ dezenas de kB gzip (carregar só na Gestão com `import()` dinâmico) |
| **B. REST com `fetch`** | zero dependência; segue o padrão de `requisitarCrm` (`crmSource.ts:52`) | reimplementar login, renovação do token (refresh), cabeçalhos `apikey`/`Authorization`, upload; mais código para manter |

Em ambos os casos o front usa **apenas** a chave anon e o JWT do usuário logado.

### 2.7 Identificadores e compatibilidade

- IDs do CRM **preservados** na importação. A nova fonte deve continuar expondo produtos como `crm-<id>` (mesmo
  prefixo de `crmSource.ts`), para que carrinhos e favoritos salvos (`rosner:cart:v1`, `rosner:favorites:v1`) e o
  `PRODUTO_ID` de `venda_itens` continuem válidos depois do corte. Clientes e vendas continuam com o número como
  string (`'4'`, `'17'`), como no modo crm.
- `vw_produtos` devolve colunas no formato do `ProdutoCRM` (`types.ts:201`) e `interno.venda_json()` devolve vendas
  no formato `VendaCRM` (`types.ts:247`): a fonte nova reaproveita `normalizarProdutoCrm` (`mapper.ts:61`),
  `produtoCrmParaGestao` (`mapper.ts:118`) e `vendaDoCrm` (`crmSource.ts:160`), trocando só a URL da imagem.

---------------------------------------------------------------------------------------------------------------------

## 3. Inventário dos TXT

Formato comum (CRM atual): UTF-8 (BOM tolerado), CRLF, separador `|`, 1ª linha = cabeçalho, gravação atômica
`.tmp` + `rename` com `.bak` (`gravarTexto`, `servidor.js:107`). Texto limpo por `limparTexto`/`celula` (120-130:
`|` → `/`, quebras → espaço).

### 3.1 Volume real medido (2026-12-06, leitura pelo script)

| arquivo | `C:\CRM_ECOMMERCE` | backup | observação |
|---|---:|---:|---|
| `produtos.txt` | 0 linhas (só cabeçalho, **9 colunas legado**) | 0 linhas (9 colunas) | o cabeçalho de 19 colunas só é escrito na 1ª gravação do servidor v2 |
| `classificacoes.txt` | 6 categorias / 24 subcategorias | idem (idêntico) | |
| `clientes.txt`, `vendas.txt`, `venda_itens.txt` | não existem | não existem | criados no 1º start do v2 (`iniciarArquivos`, 858) |
| `configuracoes.txt`, `token_acesso.txt` | não existem | não existem | idem |
| `IMG\` | vazia | vazia | |
| `*.bak`, `*.tmp` | nenhum | nenhum | |

### 3.2 `produtos.txt`

Lido por `lerProdutos()` (275) via `converterProduto()` (240); gravado por `salvarProdutos()` (279). Escrevem:
`POST/PUT/DELETE /api/produtos*`, upload/remoção de imagem, `registrarVenda` (baixa estoque) e cancelamento
(devolve). Leem: todas as rotas de produto, `/api/catalogo`, `/api/status`, `publicarCatalogo`. Destino: `produtos`
+ `produto_imagens`.

| # | coluna | tipo no TXT | regra (CRM) | exemplo | destino |
|---|---|---|---|---|---|
| 1 | ID | inteiro | sequencial (`max+1`) | `1` | `produtos.id` (preservado) |
| 2 | NOME | texto ≤120 | obrigatório | `Corrente Groumette Banho de Ouro 18k` | `nome` |
| 3 | CATEGORIA | texto ≤40 | deve existir em classificacoes (sem diferenciar maiúsculas) | `Acessórios` | `categoria_id` (FK) |
| 4 | SUBCATEGORIA | texto ≤40 | da categoria, ou vazio se ela não tiver | `Colares` | `subcategoria_id` (FK composta) |
| 5 | PRECO | decimal 2 casas | 0 a 99.999.999 | `239.90` | `preco numeric(12,2)` |
| 6 | ESTOQUE | inteiro | 0 a 9.999.999 | `12` | `estoque integer` |
| 7 | IMAGENS | lista `;` | nomes em `IMG\`, máx. 10 | `1_mabc12d4.jpg;1_mabc99f0.png` | linhas em `produto_imagens` |
| 8 | CADASTRADO_EM | `AAAA-MM-DDTHH:MM:SS` hora local | | `2026-12-02T10:15:00` | `cadastrado_em timestamptz` (-03:00) |
| 9 | ATUALIZADO_EM | idem | | `2026-12-02T10:16:30` | `atualizado_em` |
| 10 | MARCA | texto ≤60 | padrão `ROSNER` | `ROSNER` | `marca` |
| 11 | DESCRICAO | texto ≤1000 | | `Lente polarizada` | `descricao` |
| 12 | PRECO_PROMO | decimal ou vazio | 0 < promo < preço; senão vazio | `399.00` | `preco_promo` |
| 13-15 | ATIVO, DESTAQUE, NOVIDADE | `1`/`0` | padrões 1, 0, 0 | `1` | `boolean` |
| 16 | GENERO | `masculino\|feminino\|unissex` | padrão masculino | `unissex` | `genero text + check` |
| 17-18 | TAMANHOS, CORES | lista `;` | ≤30 itens de ≤30 caracteres | `P;M;G` | `text[]` |
| 19 | SLUG | `[a-z0-9-]` | `slugify(nome)-id` | `oculos-juliet-2` | `slug` (único) |

Linhas legadas de 9 colunas recebem os padrões das colunas 10-19 (o script conta e informa quantas).

### 3.3 `classificacoes.txt`

Formato `Categoria: Sub1, Sub2` (uma por linha; `#` comenta). Lido por `lerClassificacoes()` (308), gravado por
`gravarClassificacoes()` (323) via `POST /api/classificacoes` (1012). Usado também para validar produto (354).
Conteúdo atual: Roupas (8 subs), Bonés (2), Óculos (3), Relógios (3), Perfumes (3), Acessórios (5). Note que
"Esportivos" existe em Óculos **e** em Relógios. O site espelha esta lista em `CLASSIFICACOES_PADRAO`
(`localSource.ts:266`). Destino: `categorias` + `subcategorias`.

### 3.4 `clientes.txt`

`ID|NOME|EMAIL|TELEFONE|CIDADE|UF|OBSERVACAO|CADASTRADO_EM|ATUALIZADO_EM` — `converterCliente` (406),
`lerClientes` (421), `salvarClientes` (425), `validarCliente` (435: nome ≤120 obrigatório; e-mail ≤120,
minúsculo, único quando presente; telefone ≤30; cidade ≤60; UF 2 letras; observação ≤300). Escrevem:
`POST/PUT/DELETE /api/clientes*` (1113-1149) e `registrarVenda` (cliente novo). Exemplo:
`1|Cliente Exemplo 01|exemplo01@exemplo.com|(11) 90000-0001|São Paulo|SP||2026-12-04T10:00:00|2026-12-04T10:00:00`.
Destino: `clientes`.

### 3.5 `vendas.txt`

`ID|DATA|CLIENTE_ID|CLIENTE_NOME|CANAL|PAGAMENTO|STATUS|SUBTOTAL|DESCONTO|FRETE|TOTAL|PEDIDO_SITE|OBSERVACAO|CRIADO_EM|ATUALIZADO_EM`
— `converterVenda` (459), `salvarVendas` (509), montagem com itens em `lerVendas` (536). DATA `AAAA-MM-DD`;
CLIENTE_ID vazio = não identificado; CANAL ∈ site, loja_fisica, whatsapp, instagram, outro; PAGAMENTO ∈ pix,
credito, debito, dinheiro, boleto, outro; STATUS ∈ concluida, cancelada; TOTAL = SUBTOTAL − DESCONTO + FRETE;
PEDIDO_SITE único (ex.: `RSN-2026-123456`). Escrevem: `registrarVenda` (551) e cancelamento (1167). Destino: `vendas`.

### 3.6 `venda_itens.txt`

`VENDA_ID|ITEM|PRODUTO_ID|PRODUTO_NOME|CATEGORIA|QUANTIDADE|PRECO_UNITARIO|TOTAL|TAMANHO|COR` — `converterItem`
(482), `salvarItens` (520). PRODUTO_ID = `12` (produto do CRM) ou `rsn-012` (demonstrativo, sem estoque); NOME e
CATEGORIA são cópias históricas; TOTAL = arred2(QUANTIDADE × PRECO_UNITARIO). Destino: `venda_itens`
(`produto_codigo` guarda o texto original; `produto_id` é FK só quando o produto existe).

### 3.7 `configuracoes.txt` e `token_acesso.txt`

- `configuracoes.txt` (`chave=valor`): `mostrar_demonstrativos=1`, `estoque_minimo=5`,
  `site_dir=C:\…\rosner-ecommerce`, `ultima_publicacao=`. Lido por `lerConfig` (690)/`obterConfiguracoes` (720),
  gravado por `gravarConfig` (704) via `PUT /api/configuracoes` (1195) e `publicarCatalogo`. Destino: `configuracoes`
  (sem `site_dir`, que é um caminho local sem sentido na nuvem).
- `token_acesso.txt`: uma linha com `crypto.randomBytes(18).toString('base64url')` (`carregarToken`, 816).
  **Não migra** (o script nem o lê): substituído por Supabase Auth + `perfis.admin`.

### 3.8 Arquivos do site que também guardam "dados"

- `public/catalogo/catalogo.json`: `{ versao: 1, geradoEm: null, configuracoes: { mostrarDemonstrativos: true }, produtos: [] }` — vazio hoje.
- `src/data/products.ts` (41 demonstrativos), `src/data/categories.ts` (apresentação das 6 categorias: tagline,
  descrição, imagem), `src/data/brands.ts` (marcas do letreiro), `src/config/*`: são **código**, não persistência —
  continuam no front (seção 5.10).

---------------------------------------------------------------------------------------------------------------------

## 4. Mapeamento de leitura/escrita

Legenda: **S** = select, **I** = insert, **U** = update, **D** = delete, **RPC** = função no banco,
**ST** = Storage. "admin" = usuário autenticado com `perfis.admin = true`.

### 4.1 Servidor do CRM → Supabase

| rota (servidor.js:linha) | TXT | equivalente Supabase | quem pode |
|---|---|---|---|
| `GET /api/status` (989) | produtos (contagem) | `select count` em `produtos` (head) + sessão do Auth | anon (contagem de ativos) / admin |
| `GET /api/acesso` (999) | token | **removida** — login do Auth | — |
| `GET /api/catalogo` (1008) | produtos ativos + config | S `vw_produtos` (RLS: `ativo`) + S `configuracoes(mostrar_demonstrativos)` | anon |
| `GET /api/classificacoes` (1013) | classificacoes | S `categorias` + S `subcategorias` (ordenadas por `ordem`) | anon/admin |
| `POST /api/classificacoes` (1014) | classificacoes | I `subcategorias` (índice único `(categoria_id, lower(nome))` → "já existe") | admin |
| `GET /api/produtos` (1034) | produtos | S `vw_produtos` (admin vê inativos) | admin |
| `POST /api/produtos` (1035) | produtos | I `produtos` (gatilho gera slug) | admin |
| `PUT /api/produtos/:id` (1050) | produtos | U `produtos` só das colunas enviadas (mescla natural do PATCH; gatilho regenera slug se o nome mudar) | admin |
| `DELETE /api/produtos/:id` (1063) | produtos + IMG | ST remove `produtos/<id>/*` → D `produtos` (cascata em `produto_imagens`; `venda_itens.produto_id` vira NULL) | admin |
| `POST /api/produtos/:id/imagens` (1074) | produtos + IMG | ST upload `produtos/<id>/<id>_<aleatório>.<ext>` → I `produto_imagens` (gatilho: máx. 10) | admin |
| `DELETE /api/produtos/:id/imagens/:arq` (1095) | produtos + IMG | D `produto_imagens` → ST remove o objeto | admin |
| `GET /api/clientes` (1114) | clientes | S `clientes` | admin |
| `POST /api/clientes` (1115) | clientes | I `clientes` (e-mail único → 409) | admin |
| `PUT /api/clientes/:id` (1130) | clientes | U `clientes` | admin |
| `DELETE /api/clientes/:id` (1140) | clientes, vendas | D `clientes` (FK `ON DELETE RESTRICT` → erro 23503 = "Cliente possui vendas registradas.") | admin |
| `GET /api/vendas` (1154) | vendas + itens | S `vendas` com `venda_itens(*)` embutido, `order=data.desc,id.desc` | admin |
| `POST /api/vendas` (1155) | produtos, clientes, itens, vendas | **RPC `registrar_venda(p_venda jsonb)`** (transação única) | admin |
| (checkout do site) | idem | **RPC `registrar_pedido_site(p_pedido jsonb)`** | anon |
| `POST /api/vendas/:id/cancelar` (1167) | produtos, vendas | **RPC `cancelar_venda(p_id)`** | admin |
| `GET /api/configuracoes` (1196) | configuracoes | S `configuracoes` | admin (anon só `mostrar_demonstrativos`) |
| `PUT /api/configuracoes` (1197) | configuracoes | U `configuracoes` (colunas permitidas por GRANT) | admin |
| `POST /api/publicar` (1216) | produtos, IMG, config | **desnecessária** (vitrine lê o banco); opcional: exportar contingência | — |
| `/img/*` (1233) | IMG | URL pública do Storage | todos |

A UI antiga do CRM (`C:\CRM_ECOMMERCE\app.js`: chamadas em 43, 47, 73, 136, 246-257, 345, 360, 371-373, 405, 439)
continua falando com os TXT; ela não é migrada (o CRM vira plano de volta).

### 4.2 Camada de dados do site → Supabase

| método `GestaoDataSource` | crmSource.ts | localSource.ts | telas | Supabase (fonte nova) |
|---|---|---|---|---|
| `status()` | 242 | 504 | GestaoLayout, Configurações | `auth.getSession()` + `select is_admin()`; "Conectado ao Supabase como <e-mail>" |
| `listarClassificacoes()` | 271 | 517 | ProdutoForm | S `categorias`, `subcategorias` |
| `adicionarSubcategoria()` | 276 | 522 | ProdutoForm | I `subcategorias` |
| `listarProdutos()` | 284 | 543 | Dashboard, Produtos, ProdutoForm, NovaVenda | S `vw_produtos` + demonstrativos somente leitura se `mostrar_demonstrativos` (como no crm) |
| `criarProduto()` | 297 | 547 | ProdutoForm | I `produtos` + S `vw_produtos` do id |
| `atualizarProduto()` | 301 | 571 | Produtos (ativar/desativar), ProdutoForm | U `produtos` (Partial → só colunas presentes) |
| `excluirProduto()` | 314 | 598 | Produtos, ProdutoForm | ST remove + D `produtos` |
| `enviarImagem()` | 318 | 610 | ProdutoForm | ST upload + I `produto_imagens` |
| `removerImagem()` | 325 | 627 | ProdutoForm | D `produto_imagens` + ST remove (`arquivosImagem` = `caminho`) |
| `listarClientes()` | 332 | 639 | Clientes, NovaVenda | S `clientes` |
| `criarCliente()` / `atualizarCliente()` / `excluirCliente()` | 337 / 341 / 346 | 645 / 657 / 670 | Clientes | I / U / D `clientes` |
| `listarVendas()` | 350 | 680 | Dashboard, Vendas, Clientes | S `vendas` + `venda_itens` |
| `registrarVenda()` | 355 | 684 | NovaVenda; `vendaSite.ts:37` | RPC `registrar_venda` (Gestão) / RPC `registrar_pedido_site` (checkout) |
| `cancelarVenda()` | 384 | 801 | Vendas | RPC `cancelar_venda` |
| `obterConfiguracoes()` / `salvarConfiguracoes()` | 221 / 391 | — / 822 | Dashboard, Produtos, Configurações | S / U `configuracoes` |
| `publicarCatalogo?()` | 398 | — | Configurações | não implementado (opcional na interface) |
| `gerarDadosExemplo?()` / `limparDadosLocais?()` | — | 838 / 944 | Dashboard, Configurações | não implementados (só demonstração local) |

`conexao.ts` ganharia `{ modo: 'supabase' }` (sem URL/token: vêm do build e da sessão); `testarCrm` (70) não se aplica.

### 4.3 Vitrine

| ponto | hoje | proposta |
|---|---|---|
| `loader.ts:62` `carregar()` | `catalogo.json` (local) ou `/api/catalogo` (crm) | S `vw_produtos` + S `configuracoes(mostrar_demonstrativos)` → `produtoCrmParaGestao(p, urlStorage, 'crm')` → `gestaoParaLoja`; falha → mantém cache / `catalogo.json` / demonstrativos |
| `store.ts` | cache `rosner:catalogo-cache:v1` | igual (continua garantindo render síncrono) |
| `vendaSite.ts:37` `registrarVendaDoSite` | fonte ativa (crm/local) | RPC `registrar_pedido_site` com `{ pedidoSite, cliente: { nome, email, telefone }, itens: [{ produtoId, quantidade, tamanho, cor, produtoNome, precoUnitario }] }` — preço/frete/data do banco; continua "nunca lança" |
| `OrderPage.tsx:16` | lê `rosner:last-order:v1` | igual (o visitante anônimo NÃO pode ler vendas no banco) |
| Carrinho/Favoritos | localStorage | igual (não há conta de cliente; nada a migrar) |

---------------------------------------------------------------------------------------------------------------------

## 5. Modelagem do banco

DDL completo e comentado: `supabase/migrations/20261206000000_schema_inicial.sql`.

### 5.1 Decisões gerais

- **Dinheiro** em `numeric(12,2)` (nunca ponto flutuante); **estoque/quantidade** em `integer`.
- **Datas**: `timestamptz`; os TXT guardam hora local sem fuso → importados como `-03:00` (Brasília, sem horário de
  verão desde 2019). `vendas.data` é `date` (dia da venda).
- **Enumerações** (`genero`, `canal`, `pagamento`, `status`) como `text` + `CHECK`: mesma validação de um `enum`,
  mas evoluir é só trocar a constraint (sem `ALTER TYPE`).
- **IDs** `bigint generated by default as identity`: aceita o id explícito na importação (preserva os ids do CRM) e
  gera sozinho depois; sequências ajustadas com `setval`.
- **Listas sem identidade própria** (`tamanhos`, `cores`) em `text[]`: o código só as lê inteiras; normalizadas por
  gatilho com a mesma regra do CRM (`listaCampo`, `servidor.js:183`).
- **Textos opcionais** como `NOT NULL DEFAULT ''` (os tipos do site são `string`), exceto `clientes.email` e
  `vendas.pedido_site`, que precisam ser **únicos quando presentes** (NULL não colide no índice único parcial).
- **Erros amigáveis**: funções lançam `SQLSTATE 'PT400'/'PT403'/'PT404'/'PT409'/'PT429'`, que o PostgREST devolve
  como HTTP 400/403/404/409/429 com a mensagem em português (equivale ao `{ erro }` do CRM).

### 5.2 Diagrama

```
categorias 1──N subcategorias            auth.users 1──1 perfis
    │1                │1 (FK composta: subcategoria pertence à categoria)
    └──N produtos N───┘                  auth.users 1──N vendas.criado_por (auditoria)
           │1  └──N produto_imagens ──(caminho)──► storage.objects (bucket "produtos")
           │0..1
           └──N venda_itens N──1 vendas N──0..1 clientes
configuracoes (linha única)
```

### 5.3 `categorias` — INCLUÍDA

Justificativa: `classificacoes.txt`; validação de categoria em `validarProduto` (`servidor.js:354`); site mapeia o
nome para `CategoryId` em `categoriaParaId` (`mapper.ts:29`) e filtra a loja por ele.

| campo | tipo | regra |
|---|---|---|
| id | bigint identity PK | |
| slug | text, único | `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤40; = `CategoryId` (`roupas`, `bones`, `oculos`, `relogios`, `perfumes`, `acessorios`) |
| nome | text, único sem diferenciar maiúsculas | 1-40, sem `, : \|` ("Óculos") |
| ordem | integer | ordem do TXT |
| criado_em / atualizado_em | timestamptz | gatilho `atualizado_em` |

Apresentação (tagline, descrição, imagem de capa) **fica no código** (`src/data/categories.ts`): não muda pela
Gestão hoje e movê-la mexeria em componentes/layout (fora do escopo).

### 5.4 `subcategorias` — INCLUÍDA

Justificativa: `POST /api/classificacoes` cria subcategorias (`servidor.js:1014`; `adicionarSubcategoria` no site);
o produto só aceita subcategoria da sua categoria (358). Tabela própria porque o mesmo nome aparece em categorias
diferentes ("Esportivos") e precisa de FK.

| campo | tipo | regra |
|---|---|---|
| id | bigint identity PK | |
| categoria_id | bigint FK → categorias (RESTRICT) | |
| nome | text | 1-40, sem `, : \|`; único por `(categoria_id, lower(nome))` |
| ordem, criado_em, atualizado_em | | |

`UNIQUE (id, categoria_id)` existe para a FK composta de `produtos`.

### 5.5 `produtos` — INCLUÍDA

Justificativa: `produtos.txt`, todas as rotas de produto, vitrine inteira (`gestaoParaLoja`, `mapper.ts:216`).

| campo | tipo | regra / origem |
|---|---|---|
| id | bigint identity PK | preservado do CRM |
| nome | text | 1-120 |
| slug | text único | `[a-z0-9-]`, ≤120; gatilho gera `slugify(nome)-id` no insert e regenera se o nome mudar (como `servidor.js:1040,1058`) |
| categoria_id | FK → categorias | |
| subcategoria_id | FK composta `(subcategoria_id, categoria_id)` → subcategorias | NULL se a categoria não tiver subcategorias |
| marca | text | 1-60, padrão `ROSNER` |
| descricao | text | ≤1000 |
| preco | numeric(12,2) | 0-99.999.999 |
| preco_promo | numeric(12,2) NULL | 0 < promo < preço (gatilho anula promo inválida, como `servidor.js:386`) |
| estoque | integer | 0-9.999.999 (o `CHECK estoque >= 0` é a última barreira contra venda acima do estoque) |
| ativo / destaque / novidade | boolean | padrões true/false/false |
| genero | text | masculino/feminino/unissex |
| tamanhos / cores | text[] | ≤30 itens de ≤30 caracteres, sem repetidos |
| cadastrado_em / atualizado_em | timestamptz | |

Índices: `slug` (único), `categoria_id`, `subcategoria_id`, parcial `WHERE ativo` (consulta da vitrine).
Não há coluna de imagens: ver `produto_imagens`.

### 5.6 `produto_imagens` — INCLUÍDA

Justificativa: coluna IMAGENS + pasta `IMG\`; envio e remoção individuais (`servidor.js:1074,1095`); a ordem define a
capa (`gestaoParaLoja` usa a 1ª); limite de 10 (`MAX_IMAGENS`, 76); `ProdutoGestao.arquivosImagem` precisa de uma
chave por imagem para remover. Tabela (em vez de `text[]`) porque cada linha corresponde a um objeto do Storage e
permite RLS, ordem e auditoria de órfãos.

| campo | tipo | regra |
|---|---|---|
| id | bigint identity PK | |
| produto_id | FK → produtos (CASCADE) | |
| caminho | text único | `<produto_id>/<arquivo>.(jpg\|jpeg\|png\|webp\|gif)`; pasta = id do produto (CHECK) |
| ordem | smallint ≥0 | |
| criado_em | timestamptz | |

Gatilhos: limite de 10 por produto; inserir/remover imagem atualiza `produtos.atualizado_em` (como 1089/1104).

### 5.7 `clientes` — INCLUÍDA

Justificativa: `clientes.txt`, rotas `/api/clientes*`, tela Clientes, Nova venda, criação automática pela venda.
Campos: `id`, `nome` (1-120), `email` (NULL ou minúsculo, válido, ≤120, **único parcial**), `telefone` (≤30),
`cidade` (≤60), `uf` (`''` ou 2 letras maiúsculas), `observacao` (≤300), datas. Gatilho normaliza e-mail/UF.
Índices: e-mail único parcial, `lower(nome)`.

### 5.8 `vendas` — INCLUÍDA

Justificativa: `vendas.txt`, Dashboard, Vendas, Clientes (histórico), checkout.

| campo | tipo | regra |
|---|---|---|
| id | bigint identity PK | preservado |
| data | date | padrão: hoje em São Paulo |
| cliente_id | FK → clientes **RESTRICT** NULL | reproduz o 409 de exclusão de cliente com vendas |
| cliente_nome | text ≤120 | cópia histórica |
| canal / pagamento / status | text + CHECK | listas do contrato |
| subtotal, desconto, frete, total | numeric(12,2) | ≥0; desconto ≤ subtotal; **CHECK total = subtotal − desconto + frete** |
| pedido_site | text NULL, **único parcial** | `^[A-Za-z0-9_.-]{1,40}$`; idempotência |
| observacao | text ≤300 | |
| criado_por | uuid FK → auth.users NULL | auditoria nova (quem lançou na Gestão) |
| criado_em / atualizado_em | timestamptz | |

Índices: `pedido_site` (único parcial), `(data desc, id desc)` (ordem de `lerVendas`), `cliente_id`,
`(canal, criado_em desc)` (limite antiabuso do checkout). Sem policy de INSERT/UPDATE/DELETE: gravação só por RPC.

### 5.9 `venda_itens` — INCLUÍDA

Justificativa: `venda_itens.txt`; analytics por produto/categoria (`src/gestao/analytics.ts`); devolução de estoque.
PK `(venda_id, item)`; `produto_id` FK → produtos `ON DELETE SET NULL` (o CRM mantém o item quando o produto some —
1180); `produto_codigo` texto original (`'12'` ou `'rsn-012'`), CHECK `produto_id IS NULL OR produto_codigo = produto_id::text`;
`produto_nome` (1-120) e `categoria` (≤40) históricos; `quantidade` 1-9999; `preco_unitario` ≥0;
**CHECK total = round(quantidade × preco_unitario, 2)**; `tamanho`/`cor` ≤30. Índice em `produto_id`.

### 5.10 `configuracoes` — INCLUÍDA (linha única)

Justificativa: `configuracoes.txt`; `mostrarDemonstrativos` decide se a vitrine mistura demonstrativos
(`loader.ts:55`); `estoqueMinimo` alimenta alertas (Dashboard/Produtos); `ultimaPublicacao` existe no tipo
`Configuracoes` (`types.ts:134`). Modelo de linha única tipada (`id boolean PK CHECK (id)`), não chave/valor, para ter
tipos e constraints. `site_dir` não migra. Visitante lê **só** `mostrar_demonstrativos` (GRANT por coluna).

### 5.11 `perfis` — INCLUÍDA (nova)

Justificativa: não existe hoje porque o "login" é o `token_acesso.txt` (quem tem o código é dono de tudo). Com o
Supabase Auth é preciso saber quem é administrador: `perfis(id uuid PK FK auth.users CASCADE, nome, admin boolean
default false, datas)`. Gatilho em `auth.users` cria o perfil com `admin = false`; promoção só pelo SQL Editor.
Uma coluna booleana basta: o código atual tem um único papel (administrador). Se surgirem papéis (ex.: vendedor que
só lança venda), troca-se por `papel text CHECK (...)` numa migração futura.

### 5.12 Avaliadas e NÃO incluídas

| tabela | decisão | motivo |
|---|---|---|
| **banners** | não incluir | O hero é `src/config/campaign.ts` (foto local em `public/campaign/`, `HERO_HOTSPOTS` fixos). Não há TXT, endpoint, tela nem tipo de banner; criar tabela seria especulação e exigiria mudar o layout. Se um dia a Gestão editar o hero: `banners(id, titulo, imagem_caminho, link, ativo, ordem, inicio, fim)` + bucket próprio. |
| marcas | não incluir | marca é texto livre no produto; `getAllBrands()` deriva do catálogo; o letreiro (`src/data/brands.ts`) é estático. |
| movimentos_estoque | não incluir agora | o CRM não registra histórico de estoque; vendas/cancelamentos já explicam as baixas. Recomendado depois, para auditoria de ajustes manuais. |
| pedidos/enderecos separados | não incluir | o checkout é demonstrativo e o contrato registra pedido do site como venda (`canal = site`); endereço não é enviado (`vendaSite.ts`). Guardar endereço sem necessidade aumenta risco LGPD. |
| avaliacoes | não incluir | `rating`/`reviews` só existem nos demonstrativos; produtos cadastrados usam 0 (sem avaliação inventada). |
| carrinhos/favoritos | não incluir | sem conta de cliente; continuam no localStorage. |
| demonstrativos (`rsn-*`) | não importar | são código/dado fictício do front; continuam em `src/data/products.ts`. `venda_itens.produto_codigo` guarda `rsn-…` sem FK. |

---------------------------------------------------------------------------------------------------------------------

## 6. Segurança

### 6.1 Princípios

1. A chave anon é pública; **quem protege é a RLS**, habilitada em todas as tabelas de `public`.
2. `service_role` (secret key) **nunca** no front, em `VITE_*`, no Actions do site ou no Git.
3. Menor privilégio também por GRANT (o Supabase concede tudo por padrão em tabelas novas; o SQL revoga e devolve
   só o necessário — seção 7 do SQL).
4. Toda regra que não pode depender do navegador (preço, total, estoque, idempotência) roda no banco.
5. Funções `SECURITY DEFINER` com `search_path = ''` e nomes qualificados; auxiliares no esquema `interno`
   (não exposto pela API, sem `USAGE` para anon/authenticated).

### 6.2 `is_admin()`

```sql
select exists (select 1 from public.perfis p where p.id = (select auth.uid()) and p.admin)
```
`SECURITY DEFINER` + `STABLE`, usada nas policies como `(select public.is_admin())` (avaliada uma vez por consulta).
Usuário autenticado sem `admin` não ganha nada além do que o visitante já vê.

### 6.3 Matriz RLS

| tabela | visitante (anon) | autenticado não admin | admin |
|---|---|---|---|
| categorias, subcategorias | S | S | S I U D |
| produtos | S **onde ativo** | S onde ativo | S I U D (inclui inativos) |
| produto_imagens | S se o produto está ativo | idem | S I U D |
| vw_produtos (security_invoker) | herda: só ativos | herda | tudo |
| configuracoes | S só `id, mostrar_demonstrativos` (GRANT por coluna) | S | S, U (`mostrar_demonstrativos`, `estoque_minimo`, `ultima_publicacao`) |
| clientes | — | — | S I U D |
| vendas, venda_itens | — (grava só via RPC do checkout) | — | S; gravação via RPC |
| perfis | — | S/U do próprio (só coluna `nome`) | S de todos |
| storage `produtos` | leitura pela URL pública (bucket público) | idem | listar, enviar, substituir, remover |

`perfis.admin` não tem GRANT de UPDATE para ninguém do front: impossível se promover pela API.

### 6.4 Storage

Bucket `produtos`, `public = true`, limite 15 MB por arquivo (`LIMITE_IMAGEM`, `servidor.js:74`), MIME
`image/jpeg|png|webp|gif` (como `detectarExtensao`, 841). Policies em `storage.objects`: SELECT/INSERT/UPDATE/DELETE
só para admin e só no bucket `produtos`; INSERT exige a 1ª pasta numérica (id do produto). Bucket público dispensa
policy de leitura (a URL pública não passa por RLS) e não permite listar o conteúdo para anônimos. Nome do objeto
gerado no front como o CRM faz (`<id>_<base36><aleatório>.<ext>`), sem usar o nome original do arquivo.
Observação: o Supabase não permite apagar objetos do Storage por SQL; a remoção é pela API (por isso o fluxo é
"remove do Storage → apaga a linha"). A consulta de órfãos está em `validacao-pos-importacao.sql`.

### 6.5 Gestão autenticada

- E-mail + senha; cadastro público desligado; administradores criados no painel e promovidos por SQL.
- Recomendado: senha forte, MFA (TOTP) para administradores e, se ativado, exigir `aal2` nas policies de escrita.
- Sessão do supabase-js fica no localStorage (`sb-<ref>-auth-token`): mesmo tipo de exposição a XSS que o código do
  CRM tem hoje (`rosner:gestao:conexao:v1`), porém com expiração curta (JWT ~1 h + refresh revogável) e
  "Sign out" global. Mitigação adicional: Content-Security-Policy no `index.html` (fora do escopo desta etapa).

### 6.6 Checkout público: `registrar_pedido_site(p_pedido jsonb)`

O visitante não tem permissão de INSERT em nenhuma tabela. A RPC (`SECURITY DEFINER`, executável por anon) chama o
núcleo `interno.registrar_venda(p, p_publico => true)`, que:

1. Rejeita corpo que não seja objeto ou maior que 64 KB.
2. Exige `pedidoSite` no formato de `generateOrderNumber()` (`^RSN-\d{4}-\d{6}$`, `src/utils/products.ts:227`);
   se já existe, devolve `{ ok, repetido: true }` **sem** duplicar nem baixar estoque (corrida resolvida pelo índice
   único).
3. Fixa `canal = 'site'`, `pagamento = 'outro'`, `desconto = 0`, data = hoje em São Paulo — ignora o que vier.
4. Itens: 1 a 20 (Gestão: até 100), quantidade 1 a 20 (Gestão: até 9999).
   - Produto cadastrado (`crm-12`/`12`): precisa existir e estar **ativo**; preço = `preco_promo ?? preco` **do banco**
     (o preço do navegador é ignorado).
   - Demonstrativo (`rsn-NNN`): aceito só se `mostrar_demonstrativos` estiver ligado; exige nome; preço informado
     limitado a R$ 99.999; não movimenta estoque.
5. Frete recalculado com a regra do checkout (`subtotal >= 599 ? 0 : 29.90` — `Checkout.tsx:113`, `site.ts:9-10`).
6. Exige nome e e-mail válidos; reaproveita cliente pelo e-mail **sem alterar** os dados existentes; senão cria.
7. Antiabuso: no máximo 5 pedidos do site por e-mail por hora e 100 pedidos do site a cada 10 minutos (HTTP 429).
8. Grava a venda, baixa o estoque com `UPDATE … SET estoque = estoque - q WHERE id = … AND estoque >= q` (uma vez
   por produto, em ordem de id) e grava os itens. Qualquer falha desfaz tudo (409 "Estoque insuficiente para X
   (disponível: N).").
9. Devolve só `{ ok, pedidoSite, repetido }` — nunca dados de clientes ou vendas.

`registrar_venda` (admin) usa o mesmo núcleo com as regras do CRM (data/canal/pagamento/desconto/frete/preço
editáveis, cliente por id ou objeto, itens avulsos com preço obrigatório). `cancelar_venda` trava a venda
(`FOR UPDATE`), devolve o estoque dos itens com produto existente e marca `cancelada` (409 se já estava).

### 6.7 Riscos e mitigações

| risco | impacto | mitigação |
|---|---|---|
| Chave anon exposta no JS | nenhum por si só (é pública por design) | RLS em todas as tabelas, GRANTs mínimos, RPCs validando tudo |
| Vazamento da service_role | acesso total, ignora RLS | nunca no front/Git/Actions do site; rotacionar se vazar; uso só no painel/CLI |
| Spam/abuso de pedidos pelo checkout | vendas falsas no dashboard, estoque "consumido" | limites da RPC (itens, qtd, por e-mail, global); estoque só baixa para produto ativo com saldo; se houver abuso: Edge Function com Turnstile + limite por IP; cancelamento devolve estoque |
| Itens demonstrativos com preço do navegador | faturamento fictício inflado | aceitos só com `mostrar_demonstrativos`, teto de preço e quantidade; desligar a opção bloqueia |
| Colisão do número do pedido (`RSN-AAAA-` + 6 dígitos aleatórios) | um 2º pedido com o mesmo número seria tratado como repetido e não registrado | baixo volume hoje; futuro: número gerado no banco ou UUID (exige mudar o checkout — fora desta etapa) |
| Enumeração de `pedidoSite` | descobrir se um número existe | resposta não traz dados; só `repetido` |
| XSS roubando a sessão | ações de admin pelo invasor | React escapa por padrão; CSP; MFA; sessão curta; "sair de todos os dispositivos" |
| Força bruta no login | invasão de conta | limites nativos do Auth; senha forte; MFA |
| View expondo dados | leitura indevida | `vw_produtos` com `security_invoker = true` (RLS de quem consulta) |
| Função SECURITY DEFINER sequestrada por `search_path` | escalada de privilégio | `set search_path = ''` + nomes qualificados; EXECUTE revogado de PUBLIC |
| GraphQL (pg_graphql) | outra porta de leitura | respeita os mesmos GRANTs/RLS; pode ser desativado no painel |
| LGPD (nome, e-mail, telefone de clientes) | exposição de dado pessoal | só admin lê; checkout não devolve dados; não guardar endereço; definir retenção e atender pedidos de exclusão (cliente sem vendas pode ser excluído; com vendas, anonimizar nome/contato) |
| Perda de dados | — | plano gratuito sem PITR: exportar periodicamente (`supabase db dump` / CSV) e manter os TXT congelados como histórico |

### 6.8 Comparação com hoje

Hoje a proteção é "só funciona no mesmo PC" + código de acesso no localStorage; o modo local não tem login e os
pedidos do checkout de visitantes ficam no navegador deles. Na proposta, dados de clientes e vendas ficam num banco
gerenciado, legíveis só por administradores autenticados, e os pedidos de qualquer visitante chegam à Gestão.

---------------------------------------------------------------------------------------------------------------------

## 7. Estratégia de migração

### 7.1 Princípios

- **Uma fonte da verdade por vez**: nada de gravação dupla TXT + Supabase. Durante o corte o CRM fica em leitura.
- **TXT nunca são alterados nem apagados** (o script só lê; a cópia de segurança é feita antes).
- Cada passo tem verificação objetiva e pode ser desfeito.

### 7.2 Passos

1. **Backup** (antes de qualquer coisa): com o servidor do CRM fechado, copiar `C:\CRM_ECOMMERCE` inteira para
   `C:\CRM_ECOMMERCE_BACKUP_<data>_pre_supabase` (o backup existente é de antes da integração e deve ser mantido),
   compactar em `.zip` e anotar o SHA-256 dos TXT (`certutil -hashfile produtos.txt SHA256`).
2. **Ensaio (dry-run)**: `node scripts/migracao/txt-para-supabase.mjs --origem C:\CRM_ECOMMERCE --saida ./migracao-saida --copiar-imagens`
   - lê os TXT exatamente como o servidor (`analisarTabela`, `converter*`, padrões das linhas legadas);
   - gera `csv/*.csv`, `importacao.sql`, `validacao-pos-importacao.sql`, `imagens-para-upload.csv`,
     `relatorio-validacao.md/.json` (contagens, linhas rejeitadas com número da linha, avisos, imagens ausentes,
     imagens órfãs, IDs repetidos, e-mails/slugs/pedidos repetidos, totais que não fecham, itens órfãos, produtos
     inexistentes em itens);
   - código de saída 1 se houver linhas rejeitadas. Corrigir na origem (pelo CRM) e repetir até zerar os erros.
3. **Projeto Supabase** (região `sa-east-1`) e esquema: aplicar `20261206000000_schema_inicial.sql`
   (SQL Editor ou `supabase db push`). Rodar os testes de RLS (7.4) com o banco ainda vazio.
4. **Auth**: desligar cadastro, criar administradores, promover em `perfis`, configurar URLs.
5. **Importação**: rodar `migracao-saida/importacao.sql` no SQL Editor. Uma transação; `ON CONFLICT DO NOTHING`
   (reexecutar não duplica); **IDs preservados**; sequências ajustadas com
   `setval(pg_get_serial_sequence(...), greatest(max(id), maior_id_do_TXT) + 1, false)` — o próximo id nunca reaproveita
   um id que existiu no TXT (nem de linha rejeitada nem de item órfão); `set local rosner.importacao = 'on'` impede o
   gatilho de imagens de sobrescrever `atualizado_em`.
6. **Imagens**: enviar `migracao-saida/imagens/<id>/<arquivo>` para o bucket `produtos` mantendo o caminho
   (painel → Storage → bucket `produtos` → upload de cada pasta `<id>`, ou o comando `supabase storage cp` da
   CLI, ainda experimental). Conferir a lista com `imagens-para-upload.csv`.
7. **Validação de integridade**: `migracao-saida/validacao-pos-importacao.sql` — contagens por tabela, produtos
   ativos, soma de estoque, soma do total das vendas concluídas, contagem de canceladas, soma de quantidades e
   totais dos itens, itens sem venda (0), vendas com cliente inexistente (0), produtos sem categoria (0),
   sequência ≥ maior id; depois do upload, "imagens sem arquivo no Storage" e "arquivos sem registro" devem voltar vazias.
   Conferir também 3-5 produtos/vendas por amostragem na Gestão do CRM × consulta no banco.
8. **Testes da aplicação** (7.4) com a fonte `supabase` ligada só no navegador do administrador.
9. **Corte**: ligar a fonte `supabase` como padrão da Gestão e da vitrine (flag); CRM em somente leitura.
10. **Observação** por alguns dias; só depois considerar aposentar o modo `crm` (decisão do usuário; nada é removido
    automaticamente).

### 7.3 Rollback

- **Antes do corte**: nada muda para o usuário; basta não ligar a flag. Projeto Supabase pode ser descartado.
- **Depois do corte**: desligar a flag (variável de build/opção em Configurações) → a vitrine volta ao
  `catalogo.json`/demonstrativos e a Gestão ao modo `crm`, lendo os TXT **intocados** com o `INICIAR_SERVIDOR.bat`.
- **Delta**: vendas/clientes criados no Supabase depois do corte não voltam sozinhos ao TXT. Mitigar com janela de
  observação curta e exportação CSV pela tela Vendas (já existe) ou um script reverso (Supabase → TXT) a escrever
  só se o rollback se tornar provável.

### 7.4 Testes recomendados

- **RLS por SQL** (no SQL Editor, numa transação desfeita com `rollback`):
  `set local role anon; select count(*) from public.clientes;` → erro de permissão;
  `select count(*) from public.produtos;` → só ativos;
  `select mostrar_demonstrativos from public.configuracoes;` → ok; `select estoque_minimo from public.configuracoes;` → erro.
  Simular usuário: `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true);`
  e repetir com um uuid de admin e de não admin.
- **RPC**: pedido válido; mesmo `pedidoSite` duas vezes (não duplica nem baixa estoque); estoque insuficiente
  (409, nada gravado); produto inativo (404); preço adulterado no corpo (ignorado); demonstrativo com
  `mostrar_demonstrativos = false` (400); 6º pedido do mesmo e-mail na hora (429); cancelamento devolve estoque;
  cancelar duas vezes (409); excluir cliente com venda (erro de FK).
- **Front**: `npx tsc --noEmit` + `npm run build`; fluxo completo da Gestão (cada linha da tabela 4.2) e da vitrine
  (catálogo, produto, carrinho com ids `crm-N` salvos antes do corte, checkout, página do pedido); site sem as
  variáveis do Supabase continua idêntico ao atual.

---------------------------------------------------------------------------------------------------------------------

## 8. Riscos e dependências de persistência local

| item | onde | depois da migração | risco / cuidado |
|---|---|---|---|
| `rosner:cart:v1` | `CartContext.tsx:155,167` | mantém | ids `crm-N` devem continuar válidos (manter prefixo + ids preservados); `sanitize` já espera o catálogo final antes de descartar (`CartContext.tsx:126`) |
| `rosner:favorites:v1` | `FavoritesContext.tsx:42,51` | mantém | idem |
| `rosner:last-order:v1` | `Checkout.tsx:171`, `OrderPage.tsx:16` | mantém | contém dados pessoais do comprador no navegador dele (já é assim); o banco não é consultado por anônimos |
| `rosner:catalogo-cache:v1` | `store.ts:14,90` | mantém | pode mostrar catálogo antigo por instantes; o loader substitui após a carga |
| `rosner:gestao:conexao:v1` | `conexao.ts:11` | ganha `{ modo: 'supabase' }`; token do CRM só no modo crm | o token do CRM no localStorage continua sendo um segredo local |
| `rosner:gestao:local:v1` | `localSource.ts:32` | modo demonstração continua | **não é migrado**: está só no navegador de quem usou (o script lê TXT, não localStorage). Se houver dado real digitado no modo local, exportar pela tela Vendas (CSV) antes; imagens em data URL também não migram |
| sessão do Auth | (novo) `sb-<ref>-auth-token` | novo | ver 6.5 |
| sessionStorage de UI | `main.tsx`, `intro.ts`, `motionPref.ts` | mantém | sem dado de negócio |

Outras dependências e riscos:

- **Projeto gratuito do Supabase pausa após ~1 semana sem atividade**: a vitrine deve continuar caindo no
  `catalogo.json`/demonstrativos (o loader já faz isso em falha de rede) e a Gestão deve mostrar erro claro. Para uso
  real contínuo, avaliar plano pago.
- **Contrato × dependência npm** (seção 2.6): decisão do usuário antes da etapa de front.
- **Fuso horário**: datas dos TXT sem fuso; importadas como -03:00 (`--fuso` configurável no script).
- **`catalogo.json` divergente**: depois do corte, `PUBLICAR_SITE.bat` ainda pode publicar um catálogo do TXT
  antigo. Tratar o arquivo como contingência e, no modo supabase, priorizar sempre o banco.
- **Produto excluído com vendas**: `venda_itens.produto_id` vira NULL (histórico preservado em `produto_codigo`,
  `produto_nome`, `categoria`) — igual ao comportamento atual.
- **Linhas inválidas preservadas pelo CRM** (`analisarTabela`): não entram no banco; aparecem no relatório para
  correção manual.
- **Ordem de gravação do CRM** (itens antes de vendas): itens órfãos são rejeitados e listados; os ids deles entram no
  cálculo da sequência.
- **Regras duplicadas front × banco**: frete (`site.ts:9-10`) e formato do número do pedido estão também na RPC;
  mudar um exige mudar o outro (comentado no SQL).
- **GitHub Pages**: continua sem backend e sem segredos; as variáveis `VITE_*` do Supabase são públicas.

---------------------------------------------------------------------------------------------------------------------

## 9. Ordem recomendada de implementação

Etapas pequenas, cada uma verificável e reversível. Nenhuma foi executada.

| # | etapa | entrega | pronto quando |
|---|---|---|---|
| E0 | Decisões | aprovação desta proposta; escolha supabase-js × REST (2.6); região; plano | decisões registradas |
| E1 | Banco vazio | projeto criado; schema aplicado | testes de RLS e RPC de 7.4 passam com dados de teste descartáveis |
| E2 | Auth | cadastro desligado; administradores criados e promovidos; URLs configuradas | login funciona no painel; não admin não lê `clientes` |
| E3 | Dados | backup + dry-run sem erros + importação + upload de imagens | `validacao-pos-importacao.sql` 100% `ok = true` e listas de imagens vazias |
| E4 | Front: base (sem mudar comportamento) | `.env.example`, módulo de cliente Supabase isolado, variáveis no `deploy.yml` | `npm run build` ok; site sem variáveis idêntico ao atual |
| E5 | Gestão: leitura | `SupabaseSource` só com `status`/`listar*` + tela de login; modo `supabase` opt-in em Configurações | números do Dashboard batem com o CRM para os mesmos dados |
| E6 | Gestão: escrita de cadastro | produtos, imagens (Storage), subcategorias, configurações, clientes | cada ação da tabela 4.2 funciona; RLS bloqueia não admin |
| E7 | Gestão: vendas | `registrar_venda` / `cancelar_venda` via RPC | estoque e totais conferem; idempotência e 409 testados |
| E8 | Vitrine | loader lendo `vw_produtos` atrás de `VITE_FONTE_CATALOGO`; `registrarVendaDoSite` → `registrar_pedido_site` | catálogo igual ao publicado; pedido aparece na Gestão; fallback funciona com Supabase fora do ar |
| E9 | Corte | flag ligada por padrão; CRM em somente leitura | período de observação sem incidentes |
| E10 | Pós-corte (opcional, com aprovação) | exportação periódica (backup), CSP, MFA, Edge Function antiabuso se necessário | — |

---------------------------------------------------------------------------------------------------------------------

### Apêndice A — Arquivos desta proposta

- `supabase/migrations/20261206000000_schema_inicial.sql` — DDL proposto (não executado).
- `supabase/README.md` — como aplicar no futuro e aviso sobre chaves.
- `scripts/migracao/txt-para-supabase.mjs` — conversor somente leitura (Node ≥ 18, sem dependências, sem rede).
  Testado em 2026-12-06 contra uma **cópia temporária** do CRM com dados de exemplo (produtos legados e de 19
  colunas, imagem ausente, imagem órfã, preço promocional inválido, estoque negativo, e-mail repetido, UF inválida,
  total que não fecha, item órfão, produto excluído, demonstrativo `rsn-021`, configurações e token): 8 rejeições e
  8 avisos corretamente reportados, cópia e CRM real com SHA-256 idênticos antes/depois, recusa de saída dentro da
  origem; a cópia e as saídas de teste foram apagadas. Também rodado em modo leitura sobre `C:\CRM_ECOMMERCE` e o
  backup (0 produtos, 6 categorias, 24 subcategorias, 0 erros).
- `.gitignore` — linha `migracao-saida/` (a saída contém clientes e vendas e nunca deve ir ao GitHub).
