# ROSNER — Fase 2: plano de execução da migração para o Supabase

> **Status: aguardando aprovação.** Nenhum código do site foi alterado, nenhum projeto Supabase foi criado e
> nada foi publicado. Este documento cumpre o item 9 do pedido ("antes de executar alterações").
> Data: 06/12/2026.

---

## 1. O que foi verificado antes de propor

| Verificação | Resultado |
| --- | --- |
| SQL `supabase/migrations/20261206000000_schema_inicial.sql` aplicado num PostgreSQL local isolado (PGlite 0.6, com um ambiente que imita o Supabase: papéis `anon`/`authenticated`, `auth.uid()`, `storage`) | Aplica sem erro e pode ser executado **duas vezes** sem duplicar nada (idempotente) |
| 54 testes automáticos de segurança e integridade nesse banco local | **53 passaram.** O único "falho" é esperado: as categorias não vêm do schema, vêm da importação (etapa 2 abaixo) |
| Conversor `scripts/migracao/txt-para-supabase.mjs` rodado no CRM real (somente leitura) | 0 erros, 0 avisos. `importacao.sql` e `validacao-pos-importacao.sql` também testados no banco local: aplicam, são idempotentes e a conferência dá 100% ok |
| Conteúdo real de `C:\CRM_ECOMMERCE` | **6 categorias, 24 subcategorias, 0 produtos, 0 imagens.** `clientes.txt`, `vendas.txt` e `venda_itens.txt` ainda não existem (o servidor novo nunca foi iniciado) |

**Consequência importante:** não há produtos, clientes nem vendas para migrar hoje. A importação se resume às
categorias/subcategorias. Isso elimina quase todo o risco de perda de dados. Se você cadastrar algo no CRM antes
da virada, basta rodar o conversor de novo.

### Testes do banco local que passaram (resumo)

- Visitante (anon) só vê produtos **ativos**; não lê clientes, vendas nem `estoque_minimo`; não grava nada; não
  chama as funções internas nem as RPCs administrativas.
- Usuário logado **sem** perfil de administrador: mesmas restrições do visitante; não consegue se promover a admin.
- Checkout (RPC `registrar_pedido_site`, anônima): usa o **preço do banco** (ignora o preço enviado pelo navegador),
  recalcula o frete (R$ 29,90 abaixo de R$ 599), baixa o estoque, cria o cliente, é idempotente pelo número do
  pedido, recusa produto inativo e número de pedido inválido, aceita os demonstrativos `rsn-xxx` como item avulso.
- **Estoque insuficiente:** a venda é recusada e **nada** fica gravado (nem venda, nem cliente, nem baixa parcial).
- Gestão (admin): lança venda com desconto/frete/preço ajustado; o JSON devolvido tem o mesmo formato do CRM;
  cancelamento devolve o estoque e um segundo cancelamento é recusado; desconto maior que o subtotal é recusado.
- Integridade: cliente com vendas não pode ser excluído; ninguém (nem admin) grava ou altera `vendas`
  diretamente (só pelas RPCs); excluir produto preserva o histórico (item fica sem vínculo); **id de produto
  excluído nunca é reaproveitado**.
- Imagens: caminho obrigatório `<id_produto>/arquivo`; só admin envia ao Storage; bucket público com limite de 15 MB.

### O que o banco local **não** consegue provar (será testado no Supabase real)

- Duas compras simultâneas do último item em conexões diferentes (o PGlite tem uma conexão só). A função usa
  `UPDATE ... WHERE estoque >= quantidade`, que no PostgreSQL bloqueia a linha e reavalia a condição: a segunda
  compra falha com "Estoque insuficiente". Vou provar isso no projeto real disparando pedidos em paralelo.
- Login real do Supabase Auth, envio real ao Storage e códigos HTTP do PostgREST.

---

## 2. Arquitetura atual × nova

| Aspecto | Hoje | Depois |
| --- | --- | --- |
| Onde ficam os dados | TXT em `C:\CRM_ECOMMERCE` (modo CRM) ou `localStorage` de cada navegador (modo demonstração) | PostgreSQL no Supabase (um banco só) |
| Quem serve os dados | `servidor.js` em `127.0.0.1:8080`, só no computador do CRM | API do Supabase (PostgREST) na internet |
| Catálogo da vitrine para visitantes | `public/catalogo/catalogo.json`, gerado pelo botão "Publicar" + `PUBLICAR_SITE.bat` + deploy | Lido **direto do banco** a cada visita (só produtos ativos). Alteração aparece na hora, sem publicar |
| Imagens | Pasta `IMG\` do CRM; cópia em `public/catalogo/img/` ao publicar | Bucket público `produtos` no Supabase Storage |
| Acesso à gestão | Código de acesso (`token_acesso.txt`) colado em cada navegador | Login com e-mail e senha (Supabase Auth) + perfil `admin` no banco |
| Checkout | Grava a venda só se aquele navegador estiver no modo CRM e o PC do CRM estiver ligado | Sempre grava no banco, por uma função atômica e protegida |
| Segurança | Lista de origens + código no cabeçalho | RLS em todas as tabelas, RPCs `security definer`, Storage com políticas; só a chave **pública** no site |
| Hospedagem do site | GitHub Pages | GitHub Pages (sem mudança) |
| Dependência de PC ligado | Sim (modo CRM) | Não |

Fluxo novo:

```
Visitante ──(chave pública)──► Supabase: lê vw_produtos (só ativos) ──► vitrine
Checkout  ──(chave pública)──► RPC registrar_pedido_site (preço/frete/estoque no banco, transação única)
Gestão    ──(login admin)───► tabelas protegidas por RLS + RPCs registrar_venda / cancelar_venda + Storage
```

---

## 3. Migrations e scripts que serão executados (nesta ordem)

Todos no **SQL Editor** do seu projeto Supabase. Nenhum tem `DROP`, `TRUNCATE` ou `DELETE` de dados.

| # | Arquivo | O que faz | Reexecutar é seguro? |
| --- | --- | --- | --- |
| 1 | `supabase/migrations/20261206000000_schema_inicial.sql` | Cria as 9 tabelas, a view do catálogo, RLS, RPCs de venda, gatilhos e o bucket `produtos` | Sim (idempotente, testado) |
| 2 | `migracao-saida/importacao.sql` (gerado pelo conversor, fica fora do Git) | Importa 6 categorias, 24 subcategorias e as configurações; ajusta as sequências | Sim (`ON CONFLICT DO NOTHING`) |
| 3 | `migracao-saida/validacao-pos-importacao.sql` | Só `SELECT`: confere contagens e somas origem × destino. Todas as linhas devem dar `ok = true` | Sim (somente leitura) |
| 4 | Uma linha de SQL para dar perfil de administrador ao seu usuário (`update public.perfis set admin = true where id = ...`) | Libera a gestão para você | Sim |

**Não é preciso nenhuma migration nova.** O SQL existente já atende o código atual; os ajustes de
compatibilidade ficam no frontend (seção 5). A "importação definitiva" (passo 2) só será feita depois da sua
homologação (item 6 do pedido); antes disso uso o mesmo projeto com produtos de teste marcados como tal, que você
pode excluir pela própria gestão.

---

## 4. Arquivos e funções que serão alterados

### Novos

| Arquivo | Conteúdo |
| --- | --- |
| `src/gestao/data/supabaseSource.ts` | Fonte `supabase` que implementa a **mesma interface** `GestaoDataSource` (todas as 20 funções), reaproveitando os mapeadores do CRM (`vendaDoCrm`, `clienteDoCrm`, `produtoCrmParaGestao`) |
| `src/gestao/data/supabaseClient.ts` | Cliente `@supabase/supabase-js` (só na gestão, carregado sob demanda) e leitura de `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` |
| `src/gestao/data/supabaseRest.ts` | Chamadas leves (sem a biblioteca) para a vitrine: ler o catálogo e chamar a RPC do checkout — a vitrine não fica mais pesada |
| `src/components/gestao/LoginGestao.tsx` | Tela de login da gestão (mesmo visual da gestão atual) e aviso "sem permissão" para quem não é admin |
| `supabase/tests/` | O banco local de testes usado acima, para repetir as verificações a cada mudança no SQL |

### Alterados (sem mudar layout nem regras)

| Arquivo | Mudança |
| --- | --- |
| `src/gestao/data/types.ts` | `ModoFonte` passa a aceitar `'supabase'` |
| `src/gestao/data/conexao.ts` | Novo modo `{ modo: 'supabase' }`; vira o **padrão** quando o site é compilado com as variáveis do Supabase. `local` e `crm` continuam disponíveis durante a transição |
| `src/gestao/data/index.ts` | `obterFontePara()` cria a fonte Supabase |
| `src/gestao/data/vendaSite.ts` | `registrarVendaDoSite()` chama a RPC `registrar_pedido_site` no modo Supabase (para qualquer visitante) |
| `src/catalog/loader.ts` | `carregar()` lê `vw_produtos` + `configuracoes.mostrar_demonstrativos` no modo Supabase; em falha de rede mantém o último catálogo (como hoje) |
| `src/components/gestao/GestaoLayout.tsx` | Exige login de administrador no modo Supabase; botão "Sair" |
| `src/pages/gestao/ConfiguracoesPage.tsx` | Opção "Banco na nuvem (Supabase)"; o bloco "Publicar catálogo" explica que na nuvem não é mais necessário |
| `ProdutoFormPage.tsx`, `ProdutosPage.tsx`, `VendasPage.tsx`, `ClientesPage.tsx`, `DashboardPage.tsx`, `NovaVendaPage.tsx` | Só os textos e regras que hoje testam `modo === 'crm'` (ex.: "clientes.txt do CRM", limite de imagens, demonstrativos somente leitura) passam a valer também para a nuvem |
| `.github/workflows/deploy.yml` | Passa `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` das **Variables** do repositório para o build |
| `package.json` | Adiciona `@supabase/supabase-js` (dependência oficial do Supabase) |
| `README.md`, `docs/` | Instruções novas; relatório final |

### Não serão alterados

Vitrine (Home, Loja, Produto, Favoritos, Carrinho), checkout e seu layout, dashboard e gráficos, CSS, CRM local
(`C:\CRM_ECOMMERCE` fica intacto e funcional até a homologação), TXT originais, backup.

---

## 5. Compatibilidade código × banco (o que muda na camada de dados)

| Ponto | Situação | Como fica |
| --- | --- | --- |
| IDs | Produtos do CRM são `crm-N`; o banco preserva o número | A fonte Supabase usa o **mesmo** `crm-N` (carrinhos e favoritos continuam válidos); clientes e vendas como número em texto, igual ao CRM |
| Categoria/subcategoria | O site usa nomes ("Óculos"); o banco usa ids | A fonte traduz nome ↔ id ao salvar. Trocar a categoria sem trocar a subcategoria é tratado antes de gravar |
| Limite de 1.000 linhas por consulta da API do Supabase | O dashboard carrega todas as vendas | Leitura **paginada** (lotes de 1.000) para produtos, clientes e vendas |
| `configuracoes` para visitante | Só a coluna `mostrar_demonstrativos` é pública | A vitrine pede só essa coluna |
| Exclusão de produto | Banco apaga as linhas de imagem; o arquivo no Storage não é apagado pelo banco | A fonte remove os arquivos da pasta do produto no Storage depois de excluir |
| Envio de imagem | Upload + linha em `produto_imagens` são duas operações | Se a linha falhar (ex.: limite de 10), o arquivo enviado é removido na hora |
| Erros do banco | Códigos `PT400/403/404/409/429` e `23001/23503` | Traduzidos para as mesmas mensagens amigáveis de hoje (ex.: "Cliente possui vendas registradas.") |
| Publicar catálogo | Não existe na nuvem | Desnecessário: o botão some no modo Supabase com a explicação |
| Gerar dados de exemplo | Só no modo demonstração | Continua só no modo demonstração (nunca suja o banco real) |
| Dois computadores | — | Os dois leem o mesmo banco; a gestão recarrega os dados ao voltar para a aba. O estoque é protegido no banco |

---

## 6. Riscos e como serão tratados

| Risco | Impacto | Tratamento |
| --- | --- | --- |
| Plano gratuito do Supabase **pausa o projeto após 7 dias sem nenhum acesso** | Loja sem catálogo do banco até reativar | Visitas à loja contam como acesso. Se a loja ficar sem visitas, a vitrine mostra o último catálogo em cache e os demonstrativos; reativar é um clique no painel. Para produção séria, o plano Pro (US$ 25/mês) não pausa |
| Chave pública exposta no site | Nenhum, por desenho: ela só permite o que a RLS deixa (ler ativos, chamar o checkout) | A chave **secreta** (`service_role` / `sb_secret_...`) nunca é usada no site nem no Git |
| Abuso do checkout anônimo (pedidos falsos baixando estoque) | Estoque reservado por pedidos falsos | Já há limite no banco (5 pedidos/hora por e-mail e 100 a cada 10 min no total). O checkout continua demonstrativo (sem pagamento): avaliar antes de abrir ao público real |
| Visitantes com o site antigo em cache | Podem ver o catálogo antigo por alguns minutos | O loader troca para o banco no próximo carregamento |
| Navegadores que estavam no modo CRM ou demonstração | Continuariam usando a fonte antiga | Navegadores em modo demonstração passam para a nuvem automaticamente; quem escolheu CRM continua no CRM até trocar em Configurações (transição) |
| Login com senha | Senha fraca expõe a gestão | Cadastro público desativado no Supabase; só contas criadas por você; recomendo senha forte. Recuperação de senha por e-mail precisa da URL do site cadastrada (passo manual abaixo) |
| Funções do Supabase que o banco local não emula | Diferença de comportamento | Os 14 testes do item 8 serão repetidos no projeto real antes da homologação |

---

## 7. Etapas pequenas e verificáveis

| Etapa | O que | Verificação |
| --- | --- | --- |
| A | Você cria o projeto e me passa a URL e a chave **pública** (passos na seção 8) | Eu testo a conexão anônima |
| B | Você roda as migrations 1, 2 e 3 no SQL Editor (ou cola aqui o resultado do 3) | Conferência `ok = true`; testes de visitante via API (leitura de ativos, bloqueio de clientes/vendas) |
| C | Fonte Supabase + login na gestão, rodando em `localhost` | Testes 1 a 10 e 12/13 no navegador do app, com produtos de teste |
| D | Vitrine e checkout lendo/gravando no banco | Testes 5, 7, 8, 9 e compras simultâneas do último item |
| E | Build com as variáveis + `deploy.yml` | Você aprova; só então faço commit e push. Testes 11 e 14 no site publicado |
| F | Homologação por você | Lista de conferência no relatório |
| G | Depois da homologação: desativação do CRM (item 7) | Remover o modo CRM da gestão, o botão de publicar e a dependência do `catalogo.json`; o CRM e os backups ficam guardados, não são apagados |

**Login nos testes:** eu não digito senhas. Nas etapas C e E você entra uma vez com a sua conta no painel do
navegador do app (a sessão fica salva ali) e eu sigo com os testes. O teste 11 (dois computadores) usa duas
sessões: o navegador do app e o seu navegador.

---

## 8. O que você precisa fazer (cliques exatos)

### 8.1 Criar o projeto

1. Acesse **https://supabase.com/dashboard** e entre (ou crie a conta: "Start your project" → GitHub ou e-mail).
2. Clique em **New project**.
3. Organization: a sua. **Project name:** `rosner`. **Database Password:** clique em **Generate a password** e
   guarde num local seguro (**não me envie**). **Region:** *South America (São Paulo)*.
4. Deixe marcadas as opções de **Data API** (padrão). Clique em **Create new project** e aguarde ~2 minutos.

### 8.2 Me passar os dados públicos

1. No projeto, clique em **Project Settings** (engrenagem, canto inferior esquerdo) → **Data API**: copie a
   **Project URL** (`https://xxxx.supabase.co`).
2. **Project Settings → API Keys**: copie a **Publishable key** (`sb_publishable_...`) — ou, na aba *Legacy*, a
   chave **anon public**. Essas duas são públicas por natureza.
3. Cole as duas aqui no chat. **Nunca** cole a `secret` / `service_role` nem a senha do banco.

### 8.3 Desligar cadastro público

**Authentication → Sign In / Providers →** desligue **Allow new users to sign up** → **Save changes**.

### 8.4 Criar o seu usuário administrador

**Authentication → Users → Add user → Create new user**: seu e-mail e uma senha forte, marque **Auto Confirm
User** → **Create user**. (O perfil é criado sozinho, ainda sem permissão de admin; eu passo o SQL para promovê-lo.)

### 8.5 URL do site (recuperação de senha)

**Authentication → URL Configuration → Site URL:** `https://tecno00005.github.io/rosner-ecommerce/` → **Save**.
Em **Redirect URLs** → **Add URL**: `http://localhost:5173/rosner-ecommerce/**`.

### 8.6 Variáveis no GitHub (na etapa E)

**github.com/Tecno00005/rosner-ecommerce → Settings → Secrets and variables → Actions → aba Variables → New
repository variable**: `VITE_SUPABASE_URL` e depois `VITE_SUPABASE_ANON_KEY` (a chave pública). Nenhum arquivo
`.env` vai para o Git; para rodar local eu crio um `.env.local`, que já é ignorado pelo Git.

---

## 9. Decisões que tomei por padrão (diga se quiser diferente)

1. **Modo demonstração:** continua existindo como opção em Configurações (dados só no navegador). Na tela de login
   da gestão haverá um link discreto "Explorar demonstração", para manter a função de apresentação.
2. **Produtos demonstrativos (`rsn-xxx`):** continuam aparecendo na vitrine enquanto "Mostrar demonstrativos"
   estiver ligado (a configuração agora vale para todos os visitantes, a partir do banco).
3. **Checkout:** continua demonstrativo (sem cobrança), mas passa a gravar vendas reais no banco e baixar estoque.
4. **Plano:** gratuito do Supabase para a homologação.
