# ROSNER E-COMMERCE — *Beyond the Ordinary*

Loja **demonstrativa** da ROSNER Moda Masculina: streetwear premium **all black**, óculos, relógios, perfumes árabes e
acessórios. Front-end estático (GitHub Pages) com um **sistema de gestão** em `/gestao` integrado ao CRM local em TXT
(`C:\CRM_ECOMMERCE`); sem gateway de pagamento.

> ⚠️ **Tudo aqui é demonstração.** Produtos, preços, estoques, avaliações e dados comerciais são fictícios. Nenhuma
> cobrança, nota fiscal ou envio é realizado e nenhum dado sai do navegador.

## Como rodar

```bash
npm install
npm run dev        # http://localhost:5173/rosner/
```

Outros comandos: `npm run build` (typecheck + build de produção), `npm run preview`, `npm run typecheck`.

## Publicação (GitHub Pages)

O site é publicado **somente pelo GitHub Pages**, em **https://lojaregistrada.com.br/rosner/** (domínio próprio do Registro.br; gestão em /rosner/gestao; a raiz do domínio redireciona para a loja e o endereço antigo do GitHub também).

- `vite.config.ts` define `base: '/rosner/'` e gera o build em `dist/rosner/`, com `dist/index.html`, `404.html` e `CNAME` na raiz do domínio; caminhos de imagens em código passam por `src/utils/asset.ts`
  e o React Router usa o mesmo valor como `basename`.
- O GitHub Pages não reescreve rotas. Por isso o build copia `index.html` para `404.html`: ao abrir direto
  `/loja` (ou apertar F5), o app carrega e o React Router resolve a rota.
- `.github/workflows/deploy.yml` roda `npm ci` + `npm run build` a cada push na `main` e publica a pasta `dist` com as
  actions oficiais (`configure-pages`, `upload-pages-artifact`, `deploy-pages`).
- Ative uma única vez em **Settings → Pages → Build and deployment → Source: GitHub Actions**.

### Dica para a apresentação

O site respeita a opção **"reduzir movimento"** do sistema (acessibilidade). Muitos computadores Windows corporativos
ou acessados por área de trabalho remota vêm com as animações desligadas. Para mostrar todas as animações nesses
computadores, abra **`?motion=full`** no fim do endereço (ex.: `http://localhost:5173/rosner/?motion=full`) (vale para a sessão; `?motion=auto` volta ao padrão).

## Identidade V2 — All Black Streetwear

- **Logotipo oficial** (`public/brand/`): arte original sem redesenho. O fundo preto foi convertido em transparência
  para o header e o rodapé (`rosner-logo.webp/png`, proporção 317:159 travada). O selo circular aparece na tela de
  abertura (`rosner-badge*`), e os favicons e ícones de app são feitos a partir do símbolo **R** e do selo.
- **Campanha principal** (`public/campaign/`): a foto enviada pela marca, otimizada em AVIF e WebP (480 a 1333px). Ela
  carrega com prioridade, tem um placeholder borrado e marcações "Shop the look" (óculos e corrente).
- **Paleta**: `#050505` · `#0B0B0B` · `#141414` · dourado `#C6A15B` / `#E4C98A` · branco `#F4F2EE` · cinza `#858585`
  (`src/styles/tokens.css`).
- **Tipografia**: Barlow Condensed (títulos condensados), Inter (interface) e Cormorant Garamond (acentos editoriais).
- **Instagram oficial**: [@rosner_moda_masculina](https://www.instagram.com/rosner_moda_masculina/). Todos os links
  abrem em nova aba e não há integração com a API: as fotos da seção vêm do próprio catálogo e da campanha.

## Rotas

| Rota | O que é |
| --- | --- |
| `/` | Home: hero da campanha, painel de marcas, categorias, *The Rosner Selection*, *New Drop*, manifesto, mais desejados, *Follow the Rosner* |
| `/loja` | Vitrine com filtros e busca. Estado na URL: `?categoria=`, `?marca=`, `?q=`, `?min=&max=`, `?ordem=`, `?promo=1`, `?novidades=1` |
| `/produto/:slug` | Detalhes do produto (galeria com zoom, variações, estoque fictício) |
| `/favoritos` | Favoritos salvos no navegador |
| `/checkout` | Finalização demonstrativa com validação |
| `/pedido/:id` | Confirmação do pedido simulado |
| `/gestao` | **Sistema de gestão** ("Área do Cliente" no rodapé): dashboard de vendas |
| `/gestao/vendas`, `/gestao/vendas/nova` | Vendas (filtros, detalhe, cancelamento, CSV) e lançamento de venda |
| `/gestao/produtos`, `/gestao/produtos/novo`, `/gestao/produtos/:id` | Produtos e estoque (cadastro completo com imagens) |
| `/gestao/clientes` | Clientes e histórico de compras |
| `/gestao/configuracoes` | Fonte de dados (demonstração local ou CRM local), vitrine e publicação do catálogo |
| `*` | 404 estilizado |

## Gestão e integração com o CRM (C:\CRM_ECOMMERCE)

O sistema de cadastro em TXT (`C:\CRM_ECOMMERCE`) virou a base de um **sistema de gestão** dentro do site, em `/gestao`
(link **Área do Cliente** no rodapé). Especificação completa em [`docs/INTEGRACAO_CRM_GESTAO.md`](docs/INTEGRACAO_CRM_GESTAO.md).

- **Modo CRM local (dados reais em TXT):** abra `C:\CRM_ECOMMERCE\INICIAR_SERVIDOR.bat`. A janela mostra o **código de
  acesso**, que também aparece no topo do painel do CRM (http://localhost:8080). Na gestão, em **Configurações → CRM
  local**, informe `http://127.0.0.1:8080` e o código. Produtos, clientes, vendas e estoque passam a ser lidos e gravados
  nos TXT (`produtos.txt`, `clientes.txt`, `vendas.txt`, `venda_itens.txt`, `configuracoes.txt`). A vitrine nesse
  navegador passa a mostrar os produtos do CRM, e cada pedido do checkout vira uma venda (canal "site") com baixa de
  estoque. Funciona em `localhost:5173` e no site publicado, **no mesmo computador do CRM** (o navegador pode pedir
  permissão de acesso à rede local). Origens e escrita são protegidas por lista de origens + código de acesso.
- **Publicar o catálogo para todos os visitantes:** no CRM (ou em Configurações da gestão) use **Publicar catálogo no
  site**: ele gera `public/catalogo/catalogo.json` e as fotos em `public/catalogo/img/` (somente produtos ativos; clientes
  e vendas **nunca** são publicados). Depois execute `C:\CRM_ECOMMERCE\PUBLICAR_SITE.bat`, que faz commit só dessa pasta e
  push para a `main`; o GitHub Actions republica o site.
- **Modo demonstração (padrão de qualquer visitante):** catálogo publicado + produtos demonstrativos; cadastros, vendas e
  clientes ficam só no `localStorage` do navegador. Há um botão "Gerar dados de exemplo" para conhecer o dashboard.
  Não há login neste modo: não existe dado real para proteger.
- **Banco de dados:** a migração para Supabase (PostgreSQL + Auth + Storage + RLS) está auditada e modelada em
  [`docs/AUDITORIA_MIGRACAO_SUPABASE.md`](docs/AUDITORIA_MIGRACAO_SUPABASE.md), com o SQL proposto em `supabase/` e o
  conversor `scripts/migracao/txt-para-supabase.mjs` (somente leitura dos TXT). **Nada foi executado em banco.**

## Banco na nuvem (Supabase)

Terceira fonte de dados da gestão (plano em [`docs/FASE2_PLANO_EXECUCAO_SUPABASE.md`](docs/FASE2_PLANO_EXECUCAO_SUPABASE.md)):
produtos, clientes, vendas, estoque e fotos num banco PostgreSQL do Supabase, iguais para todos os visitantes.

- **Liga só com duas variáveis públicas:** `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (a *Publishable key*
  `sb_publishable_...` ou a *anon public*). Sem elas, o site funciona exatamente como antes (modo demonstração local).
- **Local:** copie `.env.example` para `.env.local` (ignorado pelo Git) e preencha. **Publicado:** cadastre as duas em
  **Settings → Secrets and variables → Actions → Variables**; o `deploy.yml` repassa ao build.
- **Com o banco ligado:** `/gestao` pede login de administrador (Supabase Auth); a vitrine lê os produtos ativos direto
  do banco, sem precisar publicar; cada pedido do checkout vira uma venda com baixa de estoque, com preço e frete
  calculados pelo banco. O modo demonstração continua disponível em Configurações.
- **Segurança:** quem protege os dados é a RLS do SQL em `supabase/migrations/`. **Nunca** use a *secret key* /
  `service_role` no site (com uma chave secreta em `VITE_*` o build falha; troque essa chave no painel).
- **Testes do banco** (PostgreSQL em memória, nenhum banco real): `cd supabase/tests && npm install && npm test`.
- Passo a passo de criação do projeto, aplicação do SQL e importação dos TXT: [`supabase/README.md`](supabase/README.md).

## Funcionalidades

- **Header**: logotipo oficial; transparente no topo, preto translúcido com blur ao rolar; indicador dourado que
  desliza até a página ativa; busca com sugestões (tela cheia no mobile); contadores de favoritos e sacola.
- **Tela de abertura** com o selo da marca na primeira visita da sessão. As animações do hero começam quando ela sai.
- **Painel de marcas** em loop infinito real, com velocidade constante em qualquer tela, pausa no hover e botão de pausa.
- **Catálogo** com 41 produtos em cards editoriais: selos NEW DROP / EXCLUSIVE, compra rápida minimalista e animação
  da peça voando até a sacola. Inclui busca, filtros, faixa de preço, ordenação e transições suaves ao filtrar.
- **Carrinho lateral** persistido em `localStorage` (sincroniza entre abas). A quantidade é limitada ao estoque fictício.
- **Checkout** com máscaras, validação por campo, "SIMULAR PEDIDO", número de pedido fictício e confirmação.
- **Transições entre páginas**: a página atual sai, a rolagem volta ao topo e a nova entra, com um filete dourado de progresso.
- **Performance**: páginas secundárias em chunks separados (pré-carregados quando o navegador está ocioso), imagens
  responsivas (AVIF/WebP), carregamento sob demanda, contexto do carrinho dividido para evitar re-renderizações.

## Estrutura

```
public/
  brand/         logotipo oficial, selo, favicons e ícones
  campaign/      foto da campanha (AVIF/WebP)
src/
  config/        site.ts (nome, Instagram, frete, navegação), campaign.ts (hero e "shop the look")
  data/          products.ts, categories.ts, brands.ts, images.ts
  context/       Cart (estado + ações), Favorites, Toast, UI, FlyToCart
  hooks/         useShopFilters, useScrolled, useEscape, ...
  utils/         format, validators, products, storage, intro (tela de abertura), motionPref
  components/    layout/*, home/*, ProductCard, ProductGrid, Filters, ProductDetails, CartDrawer,
                 Checkout, OrderConfirmation, FeaturedProducts, ToastNotifications, ui/*
  pages/         Home, Shop, Product, Favorites, Checkout, Order, NotFound
  styles/        tokens.css, base.css, ui.css, header.css, hero.css, sections.css, products.css,
                 filters.css, pdp.css, cart.css, checkout.css, footer.css, toast.css
```

## Notas

- **Fotos do catálogo**: vêm do Unsplash (CDN público) e precisam de internet. Elas foram auditadas para corresponder
  ao produto anunciado e não exibir marcas de terceiros. Para trocar uma foto, edite `src/data/images.ts`.
- **Regras demonstrativas** (frete grátis acima de R$ 599, até 6x, 5% no Pix) ficam em `src/config/site.ts` e estão
  sinalizadas como ilustrativas na interface.
