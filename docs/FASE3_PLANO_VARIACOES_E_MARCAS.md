# Fase 3 — Logos das marcas, variações de produto e tratamento do catálogo

Status: **plano para aprovação**. Nada foi alterado no código, no banco nem no site.

## 0. Levantamento (o que existe hoje)

**Banco (Supabase, 6 produtos reais, 16 fotos)**

| # | Produto | Marca gravada | Tamanhos gravados | Cores gravadas | Estoque | Fotos (uma cor por foto) |
|---|---|---|---|---|---|---|
| 3 | Camiseta Zara | Zara | `G e M` | `Preta`, `azul claro e branca` | 3 | preta, azul claro, branca |
| 4 | Camiseta Quiksilver | Quiksilver | `G e M` | `Preta`, `branca`, `marrom e cinza` | 4 | bordô, cinza mescla, branca (frente e costas), preta |
| 5 | Camiseta Tommy Hilfiger | **ROSNER** | `G` | `Preto e marrom` | 2 | marinho/preta, terracota |
| 6 | Camiseta Polo Ralph Lauren | **ROSNER** | `GG` | `Preto` | 1 | preta |
| 7 | Camiseta Aramis | **ROSNER** | `G e GG` | `Preto`, `branco e azul marinho` | 6 | preta, azul marinho, branca |
| 8 | Camiseta Polo Nike | **ROSNER** | `M e G` | `Vermelho e verde` | 2 | vermelha, verde |

Causas:
- **Marca ROSNER:** o campo Marca ficou vazio e o banco preenche ROSNER por padrão (trigger `produtos_normalizar`).
- **"G e M":** os campos Tamanhos e Cores são texto livre separado por vírgula. O usuário escreveu "e", então virou um tamanho só.
- **Estoque:** existe só o total do produto (`produtos.estoque`). Não há quantidade por tamanho ou cor, nem ligação entre a foto e a cor.
- **Fotos:** fotos de celular sobre carpete cinza, 900×1600 ou 1200×1600, algumas levemente tortas e com fundo irregular.

**Carrossel de marcas:** `src/data/brands.ts` + `src/components/home/NewsTicker.tsx`. Mostra só nomes em texto (NIKE, ADIDAS, GUCCI, LACOSTE, OAKLEY, CASIO, ROLEX, LEVI'S, POLO).

**O que já ajuda:** `venda_itens` já grava `tamanho` e `cor` de cada item vendido. O carrinho e o checkout já separam a linha por tamanho e cor.

## 1. Carrossel com logomarcas

- Trocar o texto por logos em **SVG monocromático** (branco sobre o fundo escuro do carrossel), com altura uniforme e nome da marca como texto alternativo para leitores de tela.
- **Fontes dos logos:**
  - Simple Icons (pacote npm, desenhos livres de direito autoral; a marca continua sendo do dono). Tem Nike, Adidas, Zara, Puma e Hugo.
  - Wikimedia Commons, para as marcas que não estão no Simple Icons: Lacoste, Tommy Hilfiger, Polo Ralph Lauren, Quiksilver, Aramis, Gucci, Levi's, Oakley, Casio e Rolex. Isso exige **baixar arquivos SVG**. Peço autorização e listo cada arquivo antes.
  - Os arquivos ficam no próprio projeto (`src/assets/marcas/`), sem carregar nada de site de terceiros.
- **Recomendação:** mostrar as marcas que a loja **realmente vende** (Nike, Zara, Quiksilver, Tommy Hilfiger, Polo Ralph Lauren, Aramis) mais as que você pediu (Adidas, Lacoste).
- **Aviso:** logomarcas são marcas registradas. Revendedor de produto original costuma poder identificá-las, mas a responsabilidade pelo uso é da loja.

## 2. Variações de produto (banco + gestão + loja)

### 2.1 Modelo de dados — migration nova, só aditiva

Arquivo `supabase/migrations/20261209000000_variacoes.sql`. Sem DROP, sem TRUNCATE, sem apagar colunas.

- **`produto_cores`:** `id`, `produto_id`, `nome` (ex.: "Azul claro"), `hex` (`#RRGGBB`, validado), `ordem`.
  - Cor única por produto, sem diferenciar maiúsculas.
- **`produto_variacoes`:** `id`, `produto_id`, `cor_id` (opcional), `tamanho`, `estoque >= 0`.
  - **Única por (produto, cor, tamanho).** Não dá para cadastrar "Preta G" duas vezes.
- **`produto_imagens.cor_id`:** coluna nova e opcional, que amarra a foto à cor. Foto sem cor continua valendo para o produto todo.
- **`venda_itens.variacao_id`:** coluna nova e opcional, para o cancelamento devolver a peça à variação certa.
- **Triggers:**
  - Quando o produto tem variações, `produtos.estoque` passa a ser a **soma** das variações. Ninguém digita o total.
  - `produtos.tamanhos` e `produtos.cores` são preenchidos automaticamente, o que mantém filtros, cards, alertas de estoque e dashboard funcionando sem mudança.
- **Venda atômica:** `registrar_venda`, `registrar_pedido_site` e `cancelar_venda` são atualizadas com `create or replace`, mantendo a mesma assinatura.
  - Produto com variações exige tamanho e cor válidos.
  - A baixa é um UPDATE condicional na variação (`estoque >= qtd`), com a mesma proteção contra venda simultânea que já existe.
  - Mensagem de erro de exemplo: "Estoque insuficiente para Camiseta Zara — Preta G (disponível: 1)".
- **Produtos sem variação** (perfume, relógio, óculos): continuam exatamente como hoje, com estoque único.
- **`vw_produtos`:** ganha, no fim, as colunas `variacoes` e `cores` (com hex e fotos de cada cor). As colunas existentes não mudam.
- **Teste:** tudo validado antes no sandbox PGlite (`npm test`), incluindo venda concorrente por variação e cancelamento.

### 2.2 Cadastro de produto na gestão

Nova seção **"Cores e tamanhos"** no formulário, no lugar dos campos de texto Tamanhos e Cores:

1. **+ Adicionar cor** abre a paleta:
   - **Cores padrão** (grade estilo Excel com as cores mais usadas em moda: preto, branco, off-white, cinza mescla, marinho, azul claro, vermelho, bordô, verde, verde militar, bege, caramelo, marrom, rosa, amarelo, laranja, roxo…). Cada uma já vem com nome.
   - **Mais cores… (canetinha):** seletor de tom (quadro de cores + barra de luminosidade), com campos Vermelho/Verde/Azul e Hex, igual à janela do Excel do seu print. O usuário dá um nome à cor criada.
   - **Conta-gotas:** clicar na foto enviada e capturar o tom da peça, nos navegadores que suportam (Chrome/Edge).
2. **Cada cor vira um cartão** com:
   - Amostra da cor e nome (editável).
   - **Fotos desta cor:** upload próprio, várias fotos, arrastar para ordenar; a 1ª é a capa da cor.
   - **Grade de tamanhos** com quantidade por tamanho: P, M, G, GG, XG já prontos e "+ tamanho" para numeração (38, 40, 42…) ou tamanho único. Ex.: Preta → P 3 · M 2 · GG 1.
3. **Total do produto** calculado e exibido automaticamente (ex.: "Total: 6 peças em 2 cores"). Não é editável.
4. Não deixa salvar cor repetida, tamanho repetido na mesma cor ou quantidade negativa.
5. **Produto sem variação:** opção "Este produto não tem cor/tamanho", que mostra o campo Estoque simples de hoje.
6. **Campo Marca obrigatório**, com sugestão automática pelas marcas já cadastradas. Assim não cai mais em ROSNER sem querer.

A tela **Nova Venda** da gestão passa a pedir cor e tamanho, mostrando o disponível de cada variação.

### 2.3 Loja (vitrine)

- **Página do produto:**
  - **Amostras de cor redondas** com o tom real (hex).
  - Ao escolher a cor, a galeria mostra **as fotos daquela cor**.
  - Os tamanhos aparecem só para a cor escolhida; esgotado fica riscado e desabilitado; aviso "Últimas 2 unidades" por variação.
- **Card da listagem:** bolinhas das cores disponíveis.
- **Carrinho e checkout:** já separam por tamanho e cor; passam a respeitar o limite da variação.

## 3. Correção do catálogo atual

### 3.1 Dados (SQL de correção, rodado por você no SQL Editor depois da migration)

- **Marcas:** #5 Tommy Hilfiger, #6 Polo Ralph Lauren, #7 Aramis, #8 Nike.
- **Cores com tom definido, montadas a partir das fotos:**
  - #3: Preta, Azul claro, Branca
  - #4: Bordô, Cinza mescla, Branca, Preta
  - #5: Marinho, Terracota
  - #6: Preta
  - #7: Preta, Azul marinho, Branca
  - #8: Vermelha, Verde
- **Cada foto amarrada à sua cor.**
- **Tamanhos separados:** "G e M" → G | M.
- **Quantidade por variação:** **não existe essa informação hoje.** O total gravado (ex.: 3 para Zara) não diz quantas são G ou M de cada cor.
  - Proposta: o SQL cria as variações com quantidade 0 e mantém o produto ativo.
  - Em seguida o cliente abre cada produto na nova tela e digita as quantidades reais (leva 1 minuto por produto).
  - Se você preferir, me passe as quantidades e eu já coloco no SQL.

### 3.2 Fotos

Tratamento automático feito aqui (OpenCV, sem enviar as fotos para nenhum serviço externo):

1. Recorte da peça (separa a roupa do carpete).
2. Endireitamento pelo eixo da peça.
3. Centralização em fundo claro uniforme (off-white `#F4F3F0`), com sombra suave e mesma proporção e margem para todas (4:5, 1200×1500).
4. Ajuste leve de exposição e balanço de branco.

Regras:
- Os **originais são preservados.** As fotos novas sobem com outro nome; as antigas só são removidas depois que você aprovar o antes/depois.
- Primeiro mostro uma **prévia antes/depois** de todas as 16 fotos. Peças claras sobre fundo claro (cinza mescla, brancas) são as mais difíceis e podem precisar de ajuste manual.
- Para subir, você (ou o cliente) entra na gestão no painel do navegador daqui e eu faço o upload pela própria tela. Eu não uso senha nem chave secreta.

Opcional (não incluído): tratamento automático no momento do upload pela gestão. Recortar o fundo no navegador exige um modelo de IA de ~40 MB. Posso fazer só o enquadramento, compressão e proporção automáticos, se quiser.

## 4. Ordem de execução (passos verificáveis)

1. **Logos do carrossel** (só frontend). Prévia local e screenshot.
2. **Migration de variações**, testada no PGlite. Depois você roda no SQL Editor.
3. **Gestão:** nova seção Cores e tamanhos, paleta, upload por cor e Nova Venda. Testes locais contra o banco.
4. **Loja:** seleção de cor, tamanho e fotos por cor. Teste de compra por variação, compra concorrente e cancelamento.
5. **SQL de correção do catálogo** (marcas, cores, tamanhos, fotos por cor). Você roda.
6. **Fotos tratadas:** prévia antes/depois, sua aprovação, upload.
7. **Publicação no GitHub Pages só com a sua aprovação.**

## 5. Riscos e compatibilidade

- **Ordem de publicação:**
  - Site novo antes da migration: a vitrine nova trata a ausência das colunas novas como "produto sem variação" e não quebra.
  - Migration antes do site novo: o site atual continua funcionando, porque as colunas antigas são mantidas.
  - Mesmo assim, a ordem recomendada é migration → site.
- **Pedido antigo de produto que ganhou variações:** carrinhos antigos (salvos no navegador) sem cor/tamanho válidos são barrados no checkout, com a mensagem "Escolha cor e tamanho".
- **Vendas e estoque antigos:** vendas já registradas não mudam. Cancelar uma venda antiga (sem `variacao_id`) devolve ao total do produto, como hoje. Se o produto já tiver variações, devolve à variação de mesma cor e tamanho; se não houver essa variação, avisa.
- **Modo CRM local / demonstração:** continuam com o cadastro atual (texto livre). As variações existem só no modo nuvem.
- **Plano gratuito do Supabase:** sem impacto relevante (duas tabelas pequenas).
