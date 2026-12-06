-- =====================================================================================================
--  ROSNER — ESQUEMA INICIAL SUPABASE (PostgreSQL + Auth + Storage + RLS)
--
--  >>> PROPOSTA — NÃO EXECUTADA. <<<
--  Nenhum projeto Supabase foi criado e este arquivo nunca rodou em banco algum. Ele existe para
--  revisão (ver docs/AUDITORIA_MIGRACAO_SUPABASE.md). Aplicar somente num projeto NOVO, depois de
--  revisado, pelo SQL Editor do painel ou com `supabase db push` (ver supabase/README.md).
--
--  Regras seguidas neste arquivo:
--  - Idempotente sempre que o PostgreSQL permite: CREATE ... IF NOT EXISTS, CREATE OR REPLACE,
--    INSERT ... ON CONFLICT DO NOTHING e políticas criadas só se ainda não existirem.
--  - SEM comandos destrutivos: não há DROP, TRUNCATE nem DELETE de dados. As palavras "delete"
--    que aparecem abaixo são cláusulas de DDL (ON DELETE de chave estrangeira, políticas
--    "FOR DELETE"), não comandos que apagam dados. REVOKE apenas retira privilégios padrão.
--  - Nenhuma chave/segredo aparece aqui. A chave anon (pública) e a service_role (SECRETA)
--    ficam no painel do Supabase; a service_role NUNCA vai para o frontend nem para o Git.
--
--  Origem de cada tabela (uso real no código — detalhes na auditoria, seção 5):
--    categorias / subcategorias  <- C:\CRM_ECOMMERCE\classificacoes.txt + POST /api/classificacoes
--    produtos                    <- produtos.txt (19 colunas; linhas legadas de 9 colunas)
--    produto_imagens             <- coluna IMAGENS do produtos.txt + pasta IMG\
--    clientes                    <- clientes.txt
--    vendas / venda_itens        <- vendas.txt / venda_itens.txt
--    configuracoes               <- configuracoes.txt (mostrar_demonstrativos, estoque_minimo, ultima_publicacao)
--    perfis                      <- NOVO: substitui o token_acesso.txt (quem é administrador no Supabase Auth)
--  "banners" NÃO foi criada: o hero é configuração estática (src/config/campaign.ts) e não há
--  dado, TXT, endpoint nem tela que gerencie banners hoje.
-- =====================================================================================================


-- -----------------------------------------------------------------------------------------------------
-- 0. Extensões e esquema interno
-- -----------------------------------------------------------------------------------------------------

-- unaccent: gerar slug igual ao CRM (slugify remove acentos — servidor.js:147).
create extension if not exists unaccent with schema extensions;

-- Esquema "interno": funções auxiliares que NÃO devem ficar expostas pela API REST (PostgREST só
-- expõe os esquemas configurados, por padrão "public"). anon/authenticated não recebem USAGE.
create schema if not exists interno;
revoke all on schema interno from public;


-- -----------------------------------------------------------------------------------------------------
-- 1. Funções utilitárias (sem acesso a tabelas)
-- -----------------------------------------------------------------------------------------------------

-- Igual ao slugify() do CRM (servidor.js:147): sem acento, minúsculo, [a-z0-9-].
-- Usa a forma de 2 argumentos de unaccent (dicionário qualificado): a forma de 1 argumento procura o
-- dicionário pelo search_path, que aqui é vazio por segurança.
-- (Se a extensão unaccent já existir em outro esquema, ajuste "extensions." abaixo.)
create or replace function interno.slugify(texto text)
returns text
language sql
stable
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(
    lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(texto, ''))),
    '[^a-z0-9]+', '-', 'g'))
$$;

-- Igual ao gerarSlug() do CRM (servidor.js:156): base de até 80 caracteres + "-" + id.
create or replace function interno.gerar_slug(nome text, id bigint)
returns text
language sql
stable
set search_path = ''
as $$
  select case
           when rtrim(left(interno.slugify(nome), 80), '-') = '' then 'produto-' || id
           else rtrim(left(interno.slugify(nome), 80), '-') || '-' || id
         end
$$;

-- Igual ao listaCampo() do CRM (servidor.js:183): itens aparados, sem vazios, sem repetidos
-- (sem diferenciar maiúsculas), cada item ≤ 30 caracteres, no máximo 30 itens.
-- Erros com SQLSTATE 'PT400' viram HTTP 400 no PostgREST (mensagem amigável para a Gestão).
create or replace function interno.normalizar_lista(lista text[], rotulo text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  saida text[] := '{}';
  v text;
begin
  foreach v in array coalesce(lista, '{}'::text[]) loop
    v := btrim(replace(coalesce(v, ''), ';', ' '));
    continue when v = '';
    if char_length(v) > 30 then
      raise exception using errcode = 'PT400', message = rotulo || ': cada item pode ter no máximo 30 caracteres.';
    end if;
    if not exists (select 1 from unnest(saida) s where lower(s) = lower(v)) then
      saida := saida || v;
    end if;
  end loop;
  if cardinality(saida) > 30 then
    raise exception using errcode = 'PT400', message = rotulo || ': máximo de 30 itens.';
  end if;
  return saida;
end
$$;

-- Valor monetário vindo do JSON (igual a dinheiro() do CRM, servidor.js:175): vazio -> padrão;
-- negativo, > 99.999.999, NaN ou texto -> erro 400; sempre 2 casas.
create or replace function interno.dinheiro(valor text, rotulo text, padrao numeric)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  n numeric;
begin
  if valor is null or btrim(valor) = '' then
    return padrao;
  end if;
  begin
    n := valor::numeric;
  exception when others then
    raise exception using errcode = 'PT400', message = rotulo || ' inválido.';
  end;
  -- 'NaN' e 'Infinity' são maiores que qualquer número no PostgreSQL: caem aqui.
  if n < 0 or n > 99999999 then
    raise exception using errcode = 'PT400', message = rotulo || ' inválido.';
  end if;
  return round(n, 2);
end
$$;


-- -----------------------------------------------------------------------------------------------------
-- 2. Tabelas
-- -----------------------------------------------------------------------------------------------------

-- 2.1 categorias — classificacoes.txt (parte antes do ":"). slug = CategoryId do site
--     (src/types/index.ts: roupas|bones|oculos|relogios|perfumes|acessorios; mapeado por
--     categoriaParaId em src/catalog/mapper.ts:29). nome = nome de exibição ("Óculos").
create table if not exists public.categorias (
  id            bigint generated by default as identity primary key,
  slug          text not null,
  nome          text not null,
  ordem         integer not null default 0,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint categorias_slug_ck check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  constraint categorias_nome_ck check (char_length(btrim(nome)) between 1 and 40 and nome !~ '[,:|]')
);
create unique index if not exists categorias_slug_unq on public.categorias (slug);
-- o CRM compara categorias sem diferenciar maiúsculas (servidor.js:354)
create unique index if not exists categorias_nome_unq on public.categorias (lower(nome));

-- 2.2 subcategorias — classificacoes.txt (lista depois do ":"); POST /api/classificacoes cria novas.
--     O mesmo nome pode existir em categorias diferentes ("Esportivos" em Óculos e em Relógios),
--     por isso a unicidade é por (categoria, nome).
create table if not exists public.subcategorias (
  id            bigint generated by default as identity primary key,
  categoria_id  bigint not null references public.categorias (id) on delete restrict,
  nome          text not null,
  ordem         integer not null default 0,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  -- o CRM troca "," e ":" por espaço ao criar subcategoria (servidor.js:1021)
  constraint subcategorias_nome_ck check (char_length(btrim(nome)) between 1 and 40 and nome !~ '[,:|]'),
  -- permite a FK composta de produtos (garante que a subcategoria pertence à categoria do produto)
  constraint subcategorias_id_categoria_unq unique (id, categoria_id)
);
create unique index if not exists subcategorias_nome_unq on public.subcategorias (categoria_id, lower(nome));

-- 2.3 produtos — produtos.txt (ID|NOME|CATEGORIA|SUBCATEGORIA|PRECO|ESTOQUE|IMAGENS|CADASTRADO_EM|
--     ATUALIZADO_EM|MARCA|DESCRICAO|PRECO_PROMO|ATIVO|DESTAQUE|NOVIDADE|GENERO|TAMANHOS|CORES|SLUG).
--     O id é PRESERVADO na importação (o site usa 'crm-<id>' no carrinho/favoritos e venda_itens
--     guarda '<id>'). IMAGENS foi para produto_imagens.
create table if not exists public.produtos (
  id              bigint generated by default as identity primary key,
  nome            text not null,
  slug            text not null default '',
  categoria_id    bigint not null references public.categorias (id) on delete restrict,
  subcategoria_id bigint,
  marca           text not null default 'ROSNER',
  descricao       text not null default '',
  preco           numeric(12,2) not null,
  preco_promo     numeric(12,2),
  estoque         integer not null default 0,
  ativo           boolean not null default true,
  destaque        boolean not null default false,
  novidade        boolean not null default false,
  genero          text not null default 'masculino',
  tamanhos        text[] not null default '{}',
  cores           text[] not null default '{}',
  cadastrado_em   timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  constraint produtos_subcategoria_fk foreign key (subcategoria_id, categoria_id)
    references public.subcategorias (id, categoria_id) on delete restrict,
  constraint produtos_nome_ck      check (char_length(btrim(nome)) between 1 and 120),
  constraint produtos_marca_ck     check (char_length(btrim(marca)) between 1 and 60),
  constraint produtos_descricao_ck check (char_length(descricao) <= 1000),
  constraint produtos_preco_ck     check (preco >= 0 and preco <= 99999999),
  constraint produtos_promo_ck     check (preco_promo is null or (preco_promo > 0 and preco_promo < preco)),
  constraint produtos_estoque_ck   check (estoque >= 0 and estoque <= 9999999),
  constraint produtos_genero_ck    check (genero in ('masculino', 'feminino', 'unissex')),
  constraint produtos_tamanhos_ck  check (cardinality(tamanhos) <= 30),
  constraint produtos_cores_ck     check (cardinality(cores) <= 30),
  constraint produtos_slug_ck      check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120)
);
create unique index if not exists produtos_slug_unq        on public.produtos (slug);
create index        if not exists produtos_categoria_idx   on public.produtos (categoria_id);
create index        if not exists produtos_subcategoria_idx on public.produtos (subcategoria_id);
-- a vitrine só lê produtos ativos (GET /api/catalogo filtra p.ativo — servidor.js:1009)
create index        if not exists produtos_ativos_idx      on public.produtos (id) where ativo;

-- 2.4 produto_imagens — coluna IMAGENS (lista "a.jpg;b.png") + arquivos da pasta IMG\.
--     Tabela própria (e não text[] em produtos) porque: a ORDEM importa (a 1ª é a capa —
--     gestaoParaLoja em src/catalog/mapper.ts:216), cada linha corresponde a um objeto no Storage
--     (remoção individual: DELETE /api/produtos/:id/imagens/:arquivo — servidor.js:1095) e o
--     limite de 10 por produto (MAX_IMAGENS, servidor.js:76) vira regra no banco.
--     caminho = chave no bucket "produtos": '<produto_id>/<arquivo>' (ex.: '12/12_mabc12d4.jpg').
create table if not exists public.produto_imagens (
  id         bigint generated by default as identity primary key,
  produto_id bigint not null references public.produtos (id) on delete cascade,
  caminho    text not null,
  ordem      smallint not null default 0,
  criado_em  timestamptz not null default now(),
  constraint produto_imagens_caminho_ck check (caminho ~* '^[0-9]+/[a-z0-9_.-]+\.(jpe?g|png|webp|gif)$'),
  constraint produto_imagens_pasta_ck   check (split_part(caminho, '/', 1) = produto_id::text),
  constraint produto_imagens_ordem_ck   check (ordem >= 0)
);
create unique index if not exists produto_imagens_caminho_unq on public.produto_imagens (caminho);
create index        if not exists produto_imagens_produto_idx on public.produto_imagens (produto_id, ordem);

-- 2.5 clientes — clientes.txt (ID|NOME|EMAIL|TELEFONE|CIDADE|UF|OBSERVACAO|CADASTRADO_EM|ATUALIZADO_EM).
--     EMAIL é opcional e único quando presente (validarCliente — servidor.js:435): por isso é a
--     única coluna de texto que aceita NULL ('' vira NULL no gatilho).
create table if not exists public.clientes (
  id            bigint generated by default as identity primary key,
  nome          text not null,
  email         text,
  telefone      text not null default '',
  cidade        text not null default '',
  uf            text not null default '',
  observacao    text not null default '',
  cadastrado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint clientes_nome_ck       check (char_length(btrim(nome)) between 1 and 120),
  constraint clientes_email_ck      check (email is null or (char_length(email) <= 120 and email = lower(email)
                                           and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')),
  constraint clientes_telefone_ck   check (char_length(telefone) <= 30),
  constraint clientes_cidade_ck     check (char_length(cidade) <= 60),
  constraint clientes_uf_ck         check (uf = '' or uf ~ '^[A-Z]{2}$'),
  constraint clientes_observacao_ck check (char_length(observacao) <= 300)
);
create unique index if not exists clientes_email_unq on public.clientes (email) where email is not null;
create index        if not exists clientes_nome_idx  on public.clientes (lower(nome));

-- 2.6 vendas — vendas.txt (cabeçalho da venda). cliente_id com ON DELETE RESTRICT reproduz o 409
--     "Cliente possui vendas registradas." (servidor.js:1144). TOTAL = SUBTOTAL − DESCONTO + FRETE
--     é garantido pelo banco (o CRM recalcula e nunca confia no cliente — servidor.js:625-627).
create table if not exists public.vendas (
  id            bigint generated by default as identity primary key,
  data          date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  cliente_id    bigint references public.clientes (id) on delete restrict,
  cliente_nome  text not null default '',
  canal         text not null,
  pagamento     text not null,
  status        text not null default 'concluida',
  subtotal      numeric(12,2) not null,
  desconto      numeric(12,2) not null default 0,
  frete         numeric(12,2) not null default 0,
  total         numeric(12,2) not null,
  pedido_site   text,
  observacao    text not null default '',
  -- auditoria nova (Supabase Auth): quem lançou a venda na Gestão; NULL = pedido da vitrine/importado
  criado_por    uuid references auth.users (id) on delete set null,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint vendas_cliente_nome_ck check (char_length(cliente_nome) <= 120),
  constraint vendas_canal_ck        check (canal in ('site', 'loja_fisica', 'whatsapp', 'instagram', 'outro')),
  constraint vendas_pagamento_ck    check (pagamento in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro')),
  constraint vendas_status_ck       check (status in ('concluida', 'cancelada')),
  constraint vendas_valores_ck      check (subtotal >= 0 and desconto >= 0 and frete >= 0
                                           and frete <= 99999999 and desconto <= subtotal),
  constraint vendas_total_ck        check (total = subtotal - desconto + frete),
  constraint vendas_pedido_site_ck  check (pedido_site is null or pedido_site ~ '^[A-Za-z0-9_.-]{1,40}$'),
  constraint vendas_observacao_ck   check (char_length(observacao) <= 300)
);
-- idempotência do pedido do site (um PEDIDO_SITE nunca vira duas vendas — servidor.js:559)
create unique index if not exists vendas_pedido_site_unq   on public.vendas (pedido_site) where pedido_site is not null;
create index        if not exists vendas_data_idx          on public.vendas (data desc, id desc);
create index        if not exists vendas_cliente_idx       on public.vendas (cliente_id);
create index        if not exists vendas_canal_criado_idx  on public.vendas (canal, criado_em desc);

-- 2.7 venda_itens — venda_itens.txt (VENDA_ID|ITEM|PRODUTO_ID|PRODUTO_NOME|CATEGORIA|QUANTIDADE|
--     PRECO_UNITARIO|TOTAL|TAMANHO|COR). PRODUTO_ID do TXT pode ser '12' (produto do CRM) ou
--     'rsn-012' (demonstrativo da vitrine, "item avulso"): fica em produto_codigo (texto, histórico
--     imutável). produto_id (FK) é preenchido só para produtos existentes; se o produto for
--     excluído vira NULL (o CRM também mantém o item e só avisa — servidor.js:1180).
create table if not exists public.venda_itens (
  venda_id       bigint not null references public.vendas (id) on delete cascade,
  item           smallint not null,
  produto_id     bigint references public.produtos (id) on delete set null,
  produto_codigo text not null,
  produto_nome   text not null,
  categoria      text not null default '',
  quantidade     integer not null,
  preco_unitario numeric(12,2) not null,
  total          numeric(12,2) not null,
  tamanho        text not null default '',
  cor            text not null default '',
  primary key (venda_id, item),
  constraint venda_itens_item_ck      check (item between 1 and 100),
  constraint venda_itens_codigo_ck    check (produto_codigo ~ '^[A-Za-z0-9_.-]{1,60}$'),
  constraint venda_itens_produto_ck   check (produto_id is null or produto_codigo = produto_id::text),
  constraint venda_itens_nome_ck      check (char_length(btrim(produto_nome)) between 1 and 120),
  constraint venda_itens_categoria_ck check (char_length(categoria) <= 40),
  constraint venda_itens_qtd_ck       check (quantidade between 1 and 9999),
  constraint venda_itens_preco_ck     check (preco_unitario >= 0 and preco_unitario <= 99999999),
  constraint venda_itens_total_ck     check (total = round(quantidade * preco_unitario, 2)),
  constraint venda_itens_tamanho_ck   check (char_length(tamanho) <= 30),
  constraint venda_itens_cor_ck       check (char_length(cor) <= 30)
);
create index if not exists venda_itens_produto_idx on public.venda_itens (produto_id);

-- 2.8 configuracoes — configuracoes.txt. Linha única (id = true). Só as chaves com uso real:
--     mostrar_demonstrativos (vitrine + Gestão), estoque_minimo (alertas da Gestão) e
--     ultima_publicacao (tipo Configuracoes do site; mantido para o catalogo.json de contingência).
--     site_dir NÃO migra (caminho de uma máquina Windows; sem sentido na nuvem).
create table if not exists public.configuracoes (
  id                     boolean primary key default true,
  mostrar_demonstrativos boolean not null default true,
  estoque_minimo         integer not null default 5,
  ultima_publicacao      timestamptz,
  atualizado_em          timestamptz not null default now(),
  constraint configuracoes_unica_ck  check (id),
  constraint configuracoes_minimo_ck check (estoque_minimo between 0 and 9999)
);
insert into public.configuracoes (id) values (true) on conflict (id) do nothing;

-- 2.9 perfis — NOVO. Substitui o token_acesso.txt: o "código de acesso" vira login do Supabase Auth
--     e a permissão de administrador fica aqui (admin = true). Cadastro público deve ficar
--     DESATIVADO no painel (Authentication > Sign In / Providers > "Allow new users to sign up" = off);
--     mesmo que alguém consiga se cadastrar, nasce com admin = false e não vê nada privado.
--     Promover a administrador: só pelo SQL Editor (ver supabase/README.md).
create table if not exists public.perfis (
  id            uuid primary key references auth.users (id) on delete cascade,
  nome          text not null default '',
  admin         boolean not null default false,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint perfis_nome_ck check (char_length(nome) <= 120)
);


-- -----------------------------------------------------------------------------------------------------
-- 3. Função de autorização
-- -----------------------------------------------------------------------------------------------------

-- is_admin(): o usuário logado é administrador? SECURITY DEFINER para ler perfis sem depender da
-- RLS de perfis (evita recursão); search_path vazio contra sequestro de nomes.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid()) and p.admin
  )
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;


-- -----------------------------------------------------------------------------------------------------
-- 4. Gatilhos (triggers)
--    Funções de gatilho ficam em "interno" e são SECURITY DEFINER porque chamam outras funções
--    internas (anon/authenticated não têm USAGE nesse esquema).
-- -----------------------------------------------------------------------------------------------------

-- 4.1 atualizado_em automático (o CRM grava ATUALIZADO_EM = agora() a cada alteração).
create or replace function interno.definir_atualizado_em()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end
$$;

create or replace trigger categorias_atualizado_em    before update on public.categorias    for each row execute function interno.definir_atualizado_em();
create or replace trigger subcategorias_atualizado_em before update on public.subcategorias for each row execute function interno.definir_atualizado_em();
create or replace trigger produtos_atualizado_em      before update on public.produtos      for each row execute function interno.definir_atualizado_em();
create or replace trigger clientes_atualizado_em      before update on public.clientes      for each row execute function interno.definir_atualizado_em();
create or replace trigger vendas_atualizado_em        before update on public.vendas        for each row execute function interno.definir_atualizado_em();
create or replace trigger configuracoes_atualizado_em before update on public.configuracoes for each row execute function interno.definir_atualizado_em();
create or replace trigger perfis_atualizado_em        before update on public.perfis        for each row execute function interno.definir_atualizado_em();

-- 4.2 produtos: normaliza listas, descarta promoção inválida e gera slug como o CRM
--     (POST gera; PUT regenera quando o nome muda ou o slug está vazio — servidor.js:1040 e 1058).
--     O id já está disponível aqui (o DEFAULT da identidade é aplicado antes do BEFORE trigger).
create or replace function interno.produtos_antes_gravar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.tamanhos := interno.normalizar_lista(new.tamanhos, 'Tamanhos');
  new.cores    := interno.normalizar_lista(new.cores, 'Cores');
  new.marca    := coalesce(nullif(btrim(new.marca), ''), 'ROSNER');
  -- promoção >= preço vira "sem promoção" (servidor.js:386), em vez de erro
  if new.preco_promo is not null and not (new.preco_promo > 0 and new.preco_promo < new.preco) then
    new.preco_promo := null;
  end if;
  if tg_op = 'INSERT' then
    if coalesce(new.slug, '') = '' then
      new.slug := interno.gerar_slug(new.nome, new.id);
    end if;
  elsif new.nome is distinct from old.nome or coalesce(new.slug, '') = '' then
    new.slug := interno.gerar_slug(new.nome, new.id);
  end if;
  return new;
end
$$;
create or replace trigger produtos_antes_gravar
  before insert or update on public.produtos
  for each row execute function interno.produtos_antes_gravar();

-- 4.3 produto_imagens: no máximo 10 por produto (MAX_IMAGENS — servidor.js:76) ...
create or replace function interno.produto_imagens_limite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.produto_imagens i where i.produto_id = new.produto_id) >= 10 then
    raise exception using errcode = 'PT400', message = 'Limite de 10 imagens por produto.';
  end if;
  return new;
end
$$;
create or replace trigger produto_imagens_limite
  before insert on public.produto_imagens
  for each row execute function interno.produto_imagens_limite();

-- ... e enviar/remover imagem atualiza produtos.atualizado_em (servidor.js:1089 e 1104).
create or replace function interno.produto_imagens_tocar_produto()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- durante a importação dos TXT (scripts/migracao/txt-para-supabase.mjs faz "set local
  -- rosner.importacao = 'on'") mantém o ATUALIZADO_EM original do CRM
  if coalesce(current_setting('rosner.importacao', true), '') = 'on' then
    return null;
  end if;
  update public.produtos set atualizado_em = now()
  where id = coalesce(new.produto_id, old.produto_id);
  return null;
end
$$;
create or replace trigger produto_imagens_tocar_produto
  after insert or delete on public.produto_imagens
  for each row execute function interno.produto_imagens_tocar_produto();

-- 4.4 clientes: e-mail minúsculo ('' -> NULL), UF maiúscula (validarCliente — servidor.js:442 e 450).
create or replace function interno.clientes_antes_gravar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  new.uf    := upper(btrim(coalesce(new.uf, '')));
  return new;
end
$$;
create or replace trigger clientes_antes_gravar
  before insert or update on public.clientes
  for each row execute function interno.clientes_antes_gravar();

-- 4.5 perfis: todo usuário novo do Auth ganha um perfil SEM permissão de administrador.
create or replace function interno.criar_perfil_novo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfis (id, nome)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'nome', ''), 120))
  on conflict (id) do nothing;
  return new;
end
$$;
create or replace trigger criar_perfil_apos_cadastro
  after insert on auth.users
  for each row execute function interno.criar_perfil_novo_usuario();


-- -----------------------------------------------------------------------------------------------------
-- 5. View de leitura do catálogo (formato próximo do ProdutoCRM — src/gestao/data/types.ts:201)
--    security_invoker = true: a RLS das tabelas vale para quem consulta (visitante só vê ativos).
-- -----------------------------------------------------------------------------------------------------
create or replace view public.vw_produtos
with (security_invoker = true)
as
select
  p.id,
  p.nome,
  p.slug,
  c.nome                  as categoria,
  c.slug                  as categoria_slug,
  coalesce(s.nome, '')    as subcategoria,
  p.preco,
  p.preco_promo,
  p.estoque,
  p.marca,
  p.descricao,
  p.ativo,
  p.destaque,
  p.novidade,
  p.genero,
  p.tamanhos,
  p.cores,
  coalesce(
    (select array_agg(i.caminho order by i.ordem, i.id) from public.produto_imagens i where i.produto_id = p.id),
    '{}'::text[]
  )                       as imagens,
  p.cadastrado_em,
  p.atualizado_em
from public.produtos p
join public.categorias c on c.id = p.categoria_id
left join public.subcategorias s on s.id = p.subcategoria_id;


-- -----------------------------------------------------------------------------------------------------
-- 6. Vendas: núcleo transacional + RPCs
--    Reproduz registrarVenda() do CRM (servidor.js:551-686) numa única transação:
--    valida tudo, grava a venda, baixa o estoque com UPDATE condicional (estoque >= qtd) e grava os
--    itens. Qualquer erro desfaz TUDO (inclusive baixas já feitas) — mais forte que o TXT.
-- -----------------------------------------------------------------------------------------------------

-- Monta a venda no mesmo formato JSON do CRM (VendaCRM — src/gestao/data/types.ts:247), para a
-- futura fonte "supabase" reaproveitar o mapeamento vendaDoCrm (src/gestao/data/crmSource.ts:160).
create or replace function interno.venda_json(p_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id',           v.id,
    'data',         to_char(v.data, 'YYYY-MM-DD'),
    'clienteId',    v.cliente_id,
    'clienteNome',  v.cliente_nome,
    'canal',        v.canal,
    'pagamento',    v.pagamento,
    'status',       v.status,
    'subtotal',     v.subtotal,
    'desconto',     v.desconto,
    'frete',        v.frete,
    'total',        v.total,
    'pedidoSite',   coalesce(v.pedido_site, ''),
    'observacao',   v.observacao,
    'criadoEm',     to_char(v.criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'atualizadoEm', to_char(v.atualizado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'item', i.item, 'produtoId', i.produto_codigo, 'produtoNome', i.produto_nome,
               'categoria', i.categoria, 'quantidade', i.quantidade, 'precoUnitario', i.preco_unitario,
               'total', i.total, 'tamanho', i.tamanho, 'cor', i.cor) order by i.item)
      from public.venda_itens i where i.venda_id = v.id
    ), '[]'::jsonb)
  )
  from public.vendas v
  where v.id = p_id
$$;

-- Núcleo. p_publico = true quando vem da vitrine (anônimo): regras mais estritas (ver comentários).
-- Retorna { id, repetida }.
create or replace function interno.registrar_venda(p jsonb, p_publico boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido       text;
  v_id_existente bigint;
  v_data         date;
  v_canal        text;
  v_pagamento    text;
  v_desconto     numeric(12,2);
  v_frete        numeric(12,2);
  v_obs          text;
  v_item         jsonb;
  v_n            integer := 0;
  v_codigo       text;
  v_num          bigint;
  v_prod         public.produtos%rowtype;
  v_qtd          integer;
  v_preco        numeric(12,2);
  v_nome         text;
  v_categoria    text;
  v_tamanho      text;
  v_cor          text;
  v_subtotal     numeric(12,2) := 0;
  v_total        numeric(12,2);
  v_cli          jsonb;
  v_email        text;
  v_cliente_id   bigint;
  v_cliente_nome text := '';
  v_venda_id     bigint;
  v_linhas       jsonb := '[]'::jsonb;
  v_mostrar_demo boolean;
  -- limites: o lançamento da Gestão segue o CRM (100 itens, 9999 un.); a vitrine é mais restrita
  v_max_itens    integer := case when p_publico then 20 else 100 end;
  v_max_qtd      integer := case when p_publico then 20 else 9999 end;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 65536 then
    raise exception using errcode = 'PT400', message = 'Dados da venda inválidos.';
  end if;

  -- ---- pedido do site + idempotência (servidor.js:552-562)
  v_pedido := nullif(btrim(coalesce(p ->> 'pedidoSite', '')), '');
  if p_publico then
    -- formato gerado por generateOrderNumber() (src/utils/products.ts:227): RSN-AAAA-NNNNNN
    if v_pedido is null or v_pedido !~ '^RSN-[0-9]{4}-[0-9]{6}$' then
      raise exception using errcode = 'PT400', message = 'Número do pedido do site inválido.';
    end if;
  elsif v_pedido is not null and v_pedido !~ '^[A-Za-z0-9_.-]{1,40}$' then
    raise exception using errcode = 'PT400', message = 'Número do pedido do site inválido.';
  end if;
  if v_pedido is not null then
    select v.id into v_id_existente from public.vendas v where v.pedido_site = v_pedido;
    if found then
      return jsonb_build_object('id', v_id_existente, 'repetida', true);
    end if;
  end if;

  -- ---- data (vitrine: sempre a data de hoje no fuso de São Paulo; nunca a do navegador)
  if p_publico or coalesce(p ->> 'data', '') = '' then
    v_data := (now() at time zone 'America/Sao_Paulo')::date;
  else
    if (p ->> 'data') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception using errcode = 'PT400', message = 'Data da venda inválida (use AAAA-MM-DD).';
    end if;
    begin
      v_data := (p ->> 'data')::date;
    exception when others then
      raise exception using errcode = 'PT400', message = 'Data da venda inválida (use AAAA-MM-DD).';
    end;
  end if;

  -- ---- canal / pagamento (vitrine: fixos, como em src/gestao/data/vendaSite.ts:51-53)
  v_canal     := case when p_publico then 'site'  else lower(btrim(coalesce(p ->> 'canal', ''))) end;
  v_pagamento := case when p_publico then 'outro' else lower(btrim(coalesce(p ->> 'pagamento', ''))) end;
  if v_canal not in ('site', 'loja_fisica', 'whatsapp', 'instagram', 'outro') then
    raise exception using errcode = 'PT400', message = 'Canal de venda inválido (use site, loja_fisica, whatsapp, instagram ou outro).';
  end if;
  if v_pagamento not in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro') then
    raise exception using errcode = 'PT400', message = 'Forma de pagamento inválida (use pix, credito, debito, dinheiro, boleto ou outro).';
  end if;

  -- ---- desconto / observação (vitrine: sem desconto; observação padrão)
  v_desconto := case when p_publico then 0 else interno.dinheiro(p ->> 'desconto', 'Desconto', 0) end;
  if p_publico then
    v_obs := 'Pedido ' || v_pedido || ' feito na loja virtual.';
  else
    v_obs := btrim(regexp_replace(coalesce(p ->> 'observacao', ''), '\s+', ' ', 'g'));
    if char_length(v_obs) > 300 then
      raise exception using errcode = 'PT400', message = 'Observação: máximo de 300 caracteres.';
    end if;
  end if;

  -- ---- itens (servidor.js:579-618)
  if jsonb_typeof(p -> 'itens') is distinct from 'array'
     or jsonb_array_length(p -> 'itens') < 1
     or jsonb_array_length(p -> 'itens') > v_max_itens then
    raise exception using errcode = 'PT400', message = format('Inclua de 1 a %s itens na venda.', v_max_itens);
  end if;

  select c.mostrar_demonstrativos into v_mostrar_demo from public.configuracoes c where c.id;

  for v_item in select value from jsonb_array_elements(p -> 'itens') loop
    v_n := v_n + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception using errcode = 'PT400', message = format('Item %s: dados inválidos.', v_n);
    end if;

    v_codigo := btrim(coalesce(v_item ->> 'produtoId', ''));
    if v_codigo = '' then
      raise exception using errcode = 'PT400', message = format('Item %s: informe o produto.', v_n);
    end if;

    if coalesce(v_item ->> 'quantidade', '') !~ '^[0-9]{1,6}(\.0+)?$' then
      raise exception using errcode = 'PT400', message = format('Item %s: quantidade inválida (de 1 a %s).', v_n, v_max_qtd);
    end if;
    v_qtd := (v_item ->> 'quantidade')::numeric::integer;
    if v_qtd < 1 or v_qtd > v_max_qtd then
      raise exception using errcode = 'PT400', message = format('Item %s: quantidade inválida (de 1 a %s).', v_n, v_max_qtd);
    end if;

    v_tamanho := btrim(coalesce(v_item ->> 'tamanho', ''));
    v_cor     := btrim(coalesce(v_item ->> 'cor', ''));
    if char_length(v_tamanho) > 30 or char_length(v_cor) > 30 then
      raise exception using errcode = 'PT400', message = format('Item %s: tamanho/cor com no máximo 30 caracteres.', v_n);
    end if;

    if v_codigo ~* '^(crm-)?[0-9]{1,18}$' then
      -- produto cadastrado (id do banco = id do CRM preservado)
      v_num := regexp_replace(v_codigo, '^crm-', '', 'i')::bigint;
      select * into v_prod from public.produtos pr where pr.id = v_num;
      if not found or (p_publico and not v_prod.ativo) then
        raise exception using errcode = 'PT404', message = format('Item %s: produto #%s não encontrado.', v_n, v_num);
      end if;
      v_nome := v_prod.nome;
      select c.nome into v_categoria from public.categorias c where c.id = v_prod.categoria_id;
      if p_publico then
        -- NUNCA confia no preço enviado pelo navegador: usa o preço vigente do banco
        v_preco := coalesce(v_prod.preco_promo, v_prod.preco);
      else
        -- Gestão pode ajustar o preço unitário (NovaVendaPage); padrão = promo ou preço
        v_preco := interno.dinheiro(v_item ->> 'precoUnitario', format('Item %s: preço unitário', v_n),
                                    coalesce(v_prod.preco_promo, v_prod.preco));
      end if;
      v_codigo := v_prod.id::text;
    else
      -- item avulso (ex.: demonstrativo 'rsn-012'): registrado sem mexer no estoque
      if v_codigo !~ '^[A-Za-z0-9_.-]{1,60}$' then
        raise exception using errcode = 'PT400', message = format('Item %s: código de produto inválido.', v_n);
      end if;
      if p_publico and (v_codigo !~ '^rsn-[0-9]{3}$' or not coalesce(v_mostrar_demo, true)) then
        -- a vitrine só oferece demonstrativos quando mostrar_demonstrativos está ligado
        raise exception using errcode = 'PT400', message = format('Item %s: produto indisponível.', v_n);
      end if;
      v_num  := null;
      v_nome := btrim(coalesce(v_item ->> 'produtoNome', ''));
      if v_nome = '' or char_length(v_nome) > 120 then
        raise exception using errcode = 'PT400', message = format('Item %s: informe o nome do produto (item avulso).', v_n);
      end if;
      v_categoria := btrim(coalesce(v_item ->> 'categoria', ''));
      if char_length(v_categoria) > 40 then
        raise exception using errcode = 'PT400', message = format('Item %s: categoria com no máximo 40 caracteres.', v_n);
      end if;
      v_preco := interno.dinheiro(v_item ->> 'precoUnitario', format('Item %s: preço unitário', v_n), null);
      if v_preco is null then
        raise exception using errcode = 'PT400', message = format('Item %s: informe o preço unitário de %s.', v_n, v_nome);
      end if;
      if p_publico and v_preco > 99999 then
        raise exception using errcode = 'PT400', message = format('Item %s: preço unitário fora do limite.', v_n);
      end if;
    end if;

    v_linhas := v_linhas || jsonb_build_array(jsonb_build_object(
      'item', v_n, 'produto_id', v_num, 'produto_codigo', v_codigo, 'produto_nome', v_nome,
      'categoria', coalesce(v_categoria, ''), 'quantidade', v_qtd, 'preco_unitario', v_preco,
      'total', round(v_qtd * v_preco, 2), 'tamanho', v_tamanho, 'cor', v_cor));
    v_subtotal := v_subtotal + round(v_qtd * v_preco, 2);
  end loop;

  if v_desconto > v_subtotal then
    raise exception using errcode = 'PT400', message = 'O desconto não pode ser maior que o subtotal.';
  end if;

  -- a vitrine sempre identifica o comprador (o checkout exige nome e e-mail — src/utils/validators.ts)
  if p_publico and jsonb_typeof(p -> 'cliente') is distinct from 'object' then
    raise exception using errcode = 'PT400', message = 'Informe nome e e-mail.';
  end if;

  -- ---- frete. Vitrine: recalculado aqui com a MESMA regra do checkout
  --      (src/components/Checkout.tsx:113 + src/config/site.ts:9-10 — manter sincronizado).
  if p_publico then
    v_frete := case when v_subtotal >= 599 then 0 else 29.90 end;
  else
    v_frete := interno.dinheiro(p ->> 'frete', 'Frete', 0);
  end if;
  v_total := v_subtotal - v_desconto + v_frete;

  -- ---- cliente (servidor.js:629-657): clienteId existente, ou objeto "cliente"
  --      (reaproveita pelo e-mail; senão cria). A vitrine NUNCA altera um cliente existente.
  if not p_publico and coalesce(p ->> 'clienteId', '') <> '' then
    if (p ->> 'clienteId') !~ '^[0-9]{1,18}$' then
      raise exception using errcode = 'PT404', message = 'Cliente não encontrado.';
    end if;
    select c.id, c.nome into v_cliente_id, v_cliente_nome from public.clientes c where c.id = (p ->> 'clienteId')::bigint;
    if not found then
      raise exception using errcode = 'PT404', message = 'Cliente não encontrado.';
    end if;
  elsif jsonb_typeof(p -> 'cliente') = 'object' then
    v_cli   := p -> 'cliente';
    v_email := nullif(lower(btrim(coalesce(v_cli ->> 'email', ''))), '');
    if p_publico and (v_email is null or btrim(coalesce(v_cli ->> 'nome', '')) = '') then
      raise exception using errcode = 'PT400', message = 'Informe nome e e-mail.';
    end if;
    if v_email is not null and (char_length(v_email) > 120 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then
      raise exception using errcode = 'PT400', message = 'E-mail inválido.';
    end if;

    -- antiabuso da vitrine (sem IP no banco): limite por e-mail e limite global de pedidos do site
    if p_publico then
      if (select count(*) from public.vendas v join public.clientes c on c.id = v.cliente_id
          where c.email = v_email and v.canal = 'site' and v.criado_em > now() - interval '1 hour') >= 5 then
        raise exception using errcode = 'PT429', message = 'Muitos pedidos em pouco tempo. Tente novamente mais tarde.';
      end if;
      if (select count(*) from public.vendas v
          where v.canal = 'site' and v.criado_em > now() - interval '10 minutes') >= 100 then
        raise exception using errcode = 'PT429', message = 'Muitos pedidos em pouco tempo. Tente novamente mais tarde.';
      end if;
    end if;

    if v_email is not null then
      select c.id, c.nome into v_cliente_id, v_cliente_nome from public.clientes c where c.email = v_email;
    end if;

    if v_cliente_id is null and (
         btrim(coalesce(v_cli ->> 'nome', '')) <> '' or v_email is not null
         or btrim(coalesce(v_cli ->> 'telefone', '')) <> '' or btrim(coalesce(v_cli ->> 'cidade', '')) <> ''
         or btrim(coalesce(v_cli ->> 'uf', '')) <> '' or btrim(coalesce(v_cli ->> 'observacao', '')) <> '') then
      if btrim(coalesce(v_cli ->> 'nome', '')) = '' or char_length(btrim(v_cli ->> 'nome')) > 120 then
        raise exception using errcode = 'PT400', message = 'Informe o nome do cliente.';
      end if;
      if char_length(btrim(coalesce(v_cli ->> 'telefone', ''))) > 30
         or char_length(btrim(coalesce(v_cli ->> 'cidade', ''))) > 60
         or char_length(btrim(coalesce(v_cli ->> 'observacao', ''))) > 300 then
        raise exception using errcode = 'PT400', message = 'Dados do cliente inválidos.';
      end if;
      if upper(btrim(coalesce(v_cli ->> 'uf', ''))) !~ '^([A-Z]{2})?$' then
        raise exception using errcode = 'PT400', message = 'UF inválida (use 2 letras, ex.: SP).';
      end if;
      insert into public.clientes (nome, email, telefone, cidade, uf, observacao)
      values (btrim(v_cli ->> 'nome'), v_email, btrim(coalesce(v_cli ->> 'telefone', '')),
              btrim(coalesce(v_cli ->> 'cidade', '')), upper(btrim(coalesce(v_cli ->> 'uf', ''))),
              btrim(coalesce(v_cli ->> 'observacao', '')))
      on conflict (email) where email is not null do nothing
      returning id, nome into v_cliente_id, v_cliente_nome;
      if v_cliente_id is null then
        -- outro pedido criou o mesmo e-mail ao mesmo tempo: reaproveita
        select c.id, c.nome into v_cliente_id, v_cliente_nome from public.clientes c where c.email = v_email;
      end if;
    end if;
  end if;

  -- ---- grava a venda (corrida no mesmo pedido_site: o índice único decide; devolve a existente)
  begin
    insert into public.vendas (data, cliente_id, cliente_nome, canal, pagamento, status,
                               subtotal, desconto, frete, total, pedido_site, observacao, criado_por)
    values (v_data, v_cliente_id, coalesce(v_cliente_nome, ''), v_canal, v_pagamento, 'concluida',
            v_subtotal, v_desconto, v_frete, v_total, v_pedido, v_obs,
            case when p_publico then null else auth.uid() end)
    returning id into v_venda_id;
  exception when unique_violation then
    select v.id into v_id_existente from public.vendas v where v.pedido_site = v_pedido;
    return jsonb_build_object('id', v_id_existente, 'repetida', true);
  end;

  -- ---- baixa de estoque: uma vez por produto, em ordem de id (evita deadlock); UPDATE condicional
  for v_num, v_qtd in
    select (l ->> 'produto_id')::bigint, sum((l ->> 'quantidade')::integer)::integer
    from jsonb_array_elements(v_linhas) l
    where l ->> 'produto_id' is not null
    group by 1
    order by 1
  loop
    update public.produtos pr set estoque = pr.estoque - v_qtd
    where pr.id = v_num and pr.estoque >= v_qtd;
    if not found then
      select * into v_prod from public.produtos pr where pr.id = v_num;
      raise exception using errcode = 'PT409',
        message = format('Estoque insuficiente para %s (disponível: %s).', v_prod.nome, greatest(coalesce(v_prod.estoque, 0), 0));
    end if;
  end loop;

  -- ---- itens
  insert into public.venda_itens (venda_id, item, produto_id, produto_codigo, produto_nome, categoria,
                                  quantidade, preco_unitario, total, tamanho, cor)
  select v_venda_id, x.item, x.produto_id, x.produto_codigo, x.produto_nome, x.categoria,
         x.quantidade, x.preco_unitario, x.total, x.tamanho, x.cor
  from jsonb_to_recordset(v_linhas) as x(item smallint, produto_id bigint, produto_codigo text, produto_nome text,
                                         categoria text, quantidade integer, preco_unitario numeric,
                                         total numeric, tamanho text, cor text);

  return jsonb_build_object('id', v_venda_id, 'repetida', false);
end
$$;

-- RPC da Gestão (administrador): POST /api/vendas. Corpo igual ao do CRM (contrato §3.3).
create or replace function public.registrar_venda(p_venda jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
begin
  if not public.is_admin() then
    raise exception using errcode = 'PT403', message = 'Acesso restrito a administradores.';
  end if;
  r := interno.registrar_venda(p_venda, false);
  return interno.venda_json((r ->> 'id')::bigint) || jsonb_build_object('repetida', (r ->> 'repetida')::boolean);
end
$$;

-- RPC da vitrine (anônimo): registra o pedido do checkout com segurança.
-- Preço, data, canal, pagamento, desconto e frete são definidos AQUI, não pelo navegador.
-- Devolve só o necessário (nunca dados de clientes/vendas de terceiros).
create or replace function public.registrar_pedido_site(p_pedido jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
begin
  r := interno.registrar_venda(p_pedido, true);
  return jsonb_build_object(
    'ok', true,
    'pedidoSite', p_pedido ->> 'pedidoSite',
    'repetido', (r ->> 'repetida')::boolean
  );
end
$$;

-- RPC da Gestão: POST /api/vendas/:id/cancelar (servidor.js:1167) — devolve o estoque dos itens
-- de produtos que ainda existem e marca a venda como cancelada (409 se já estava).
create or replace function public.cancelar_venda(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  r record;
begin
  if not public.is_admin() then
    raise exception using errcode = 'PT403', message = 'Acesso restrito a administradores.';
  end if;
  select v.status into v_status from public.vendas v where v.id = p_id for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'Venda não encontrada.';
  end if;
  if v_status = 'cancelada' then
    raise exception using errcode = 'PT409', message = 'Esta venda já está cancelada.';
  end if;
  for r in
    select i.produto_id, sum(i.quantidade)::integer as qtd
    from public.venda_itens i
    where i.venda_id = p_id and i.produto_id is not null
    group by i.produto_id
    order by i.produto_id
  loop
    update public.produtos pr set estoque = pr.estoque + r.qtd where pr.id = r.produto_id;
  end loop;
  update public.vendas set status = 'cancelada' where id = p_id;
  return interno.venda_json(p_id);
end
$$;

-- Privilégios das funções (o padrão do PostgreSQL concede EXECUTE a PUBLIC).
revoke all on all functions in schema interno from public;
revoke all on function public.registrar_venda(jsonb)       from public, anon;
revoke all on function public.cancelar_venda(bigint)       from public, anon;
revoke all on function public.registrar_pedido_site(jsonb) from public;
grant execute on function public.registrar_venda(jsonb)       to authenticated;
grant execute on function public.cancelar_venda(bigint)       to authenticated;
grant execute on function public.registrar_pedido_site(jsonb) to anon, authenticated;


-- -----------------------------------------------------------------------------------------------------
-- 7. Privilégios de tabela (defesa em profundidade; a RLS abaixo é a barreira principal)
--    O Supabase concede tudo a anon/authenticated em tabelas novas de "public"; aqui isso é
--    reduzido ao mínimo que o site precisa.
-- -----------------------------------------------------------------------------------------------------
revoke all on table public.categorias, public.subcategorias, public.produtos, public.produto_imagens,
                    public.clientes, public.vendas, public.venda_itens, public.configuracoes,
                    public.perfis, public.vw_produtos
  from anon, authenticated;

-- visitante (anon): só leitura do catálogo e da configuração pública
grant select on public.categorias, public.subcategorias, public.produtos, public.produto_imagens,
                public.vw_produtos
  to anon;
grant select (id, mostrar_demonstrativos) on public.configuracoes to anon;

-- usuário logado: a RLS restringe a administradores
grant select, insert, update, delete on public.categorias, public.subcategorias, public.produtos,
                                        public.produto_imagens, public.clientes
  to authenticated;
grant select on public.vendas, public.venda_itens, public.vw_produtos, public.configuracoes to authenticated;
grant update (mostrar_demonstrativos, estoque_minimo, ultima_publicacao) on public.configuracoes to authenticated;
grant select on public.perfis to authenticated;
grant update (nome) on public.perfis to authenticated;   -- "admin" NUNCA é alterável pelo frontend


-- -----------------------------------------------------------------------------------------------------
-- 8. Row Level Security
-- -----------------------------------------------------------------------------------------------------
alter table public.categorias      enable row level security;
alter table public.subcategorias   enable row level security;
alter table public.produtos        enable row level security;
alter table public.produto_imagens enable row level security;
alter table public.clientes        enable row level security;
alter table public.vendas          enable row level security;
alter table public.venda_itens     enable row level security;
alter table public.configuracoes   enable row level security;
alter table public.perfis          enable row level security;

-- CREATE POLICY não tem IF NOT EXISTS: cada política só é criada se ainda não existir (sem DROP).
-- "(select public.is_admin())" é avaliado uma vez por consulta (recomendação de desempenho do Supabase).
do $$
declare
  pol record;
begin
  for pol in
    select * from (values
      -- categorias / subcategorias: leitura pública; escrita só admin
      ('public', 'categorias', 'categorias_leitura',
       $p$create policy categorias_leitura on public.categorias for select to anon, authenticated using (true)$p$),
      ('public', 'categorias', 'categorias_admin_insert',
       $p$create policy categorias_admin_insert on public.categorias for insert to authenticated with check ((select public.is_admin()))$p$),
      ('public', 'categorias', 'categorias_admin_update',
       $p$create policy categorias_admin_update on public.categorias for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))$p$),
      ('public', 'categorias', 'categorias_admin_delete',
       $p$create policy categorias_admin_delete on public.categorias for delete to authenticated using ((select public.is_admin()))$p$),

      ('public', 'subcategorias', 'subcategorias_leitura',
       $p$create policy subcategorias_leitura on public.subcategorias for select to anon, authenticated using (true)$p$),
      ('public', 'subcategorias', 'subcategorias_admin_insert',
       $p$create policy subcategorias_admin_insert on public.subcategorias for insert to authenticated with check ((select public.is_admin()))$p$),
      ('public', 'subcategorias', 'subcategorias_admin_update',
       $p$create policy subcategorias_admin_update on public.subcategorias for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))$p$),
      ('public', 'subcategorias', 'subcategorias_admin_delete',
       $p$create policy subcategorias_admin_delete on public.subcategorias for delete to authenticated using ((select public.is_admin()))$p$),

      -- produtos: visitante só vê ATIVOS; admin vê e gerencia tudo
      ('public', 'produtos', 'produtos_leitura_publica',
       $p$create policy produtos_leitura_publica on public.produtos for select to anon using (ativo)$p$),
      ('public', 'produtos', 'produtos_leitura_autenticado',
       $p$create policy produtos_leitura_autenticado on public.produtos for select to authenticated using (ativo or (select public.is_admin()))$p$),
      ('public', 'produtos', 'produtos_admin_insert',
       $p$create policy produtos_admin_insert on public.produtos for insert to authenticated with check ((select public.is_admin()))$p$),
      ('public', 'produtos', 'produtos_admin_update',
       $p$create policy produtos_admin_update on public.produtos for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))$p$),
      ('public', 'produtos', 'produtos_admin_delete',
       $p$create policy produtos_admin_delete on public.produtos for delete to authenticated using ((select public.is_admin()))$p$),

      -- produto_imagens: segue a visibilidade do produto
      ('public', 'produto_imagens', 'produto_imagens_leitura_publica',
       $p$create policy produto_imagens_leitura_publica on public.produto_imagens for select to anon using (exists (select 1 from public.produtos p where p.id = produto_id and p.ativo))$p$),
      ('public', 'produto_imagens', 'produto_imagens_leitura_autenticado',
       $p$create policy produto_imagens_leitura_autenticado on public.produto_imagens for select to authenticated using ((select public.is_admin()) or exists (select 1 from public.produtos p where p.id = produto_id and p.ativo))$p$),
      ('public', 'produto_imagens', 'produto_imagens_admin_insert',
       $p$create policy produto_imagens_admin_insert on public.produto_imagens for insert to authenticated with check ((select public.is_admin()))$p$),
      ('public', 'produto_imagens', 'produto_imagens_admin_update',
       $p$create policy produto_imagens_admin_update on public.produto_imagens for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))$p$),
      ('public', 'produto_imagens', 'produto_imagens_admin_delete',
       $p$create policy produto_imagens_admin_delete on public.produto_imagens for delete to authenticated using ((select public.is_admin()))$p$),

      -- clientes: SOMENTE admin (dados pessoais — nunca públicos)
      ('public', 'clientes', 'clientes_admin_select',
       $p$create policy clientes_admin_select on public.clientes for select to authenticated using ((select public.is_admin()))$p$),
      ('public', 'clientes', 'clientes_admin_insert',
       $p$create policy clientes_admin_insert on public.clientes for insert to authenticated with check ((select public.is_admin()))$p$),
      ('public', 'clientes', 'clientes_admin_update',
       $p$create policy clientes_admin_update on public.clientes for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))$p$),
      ('public', 'clientes', 'clientes_admin_delete',
       $p$create policy clientes_admin_delete on public.clientes for delete to authenticated using ((select public.is_admin()))$p$),

      -- vendas / itens: SOMENTE admin lê; gravação apenas pelas RPCs (registrar_venda,
      -- registrar_pedido_site, cancelar_venda) para garantir estoque e totais consistentes.
      ('public', 'vendas', 'vendas_admin_select',
       $p$create policy vendas_admin_select on public.vendas for select to authenticated using ((select public.is_admin()))$p$),
      ('public', 'venda_itens', 'venda_itens_admin_select',
       $p$create policy venda_itens_admin_select on public.venda_itens for select to authenticated using ((select public.is_admin()))$p$),

      -- configuracoes: leitura pública (anon só enxerga as colunas concedidas na seção 7); admin altera
      ('public', 'configuracoes', 'configuracoes_leitura',
       $p$create policy configuracoes_leitura on public.configuracoes for select to anon, authenticated using (true)$p$),
      ('public', 'configuracoes', 'configuracoes_admin_update',
       $p$create policy configuracoes_admin_update on public.configuracoes for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))$p$),

      -- perfis: cada um vê/edita o próprio nome; admin vê todos. Ninguém se promove pelo frontend.
      ('public', 'perfis', 'perfis_leitura',
       $p$create policy perfis_leitura on public.perfis for select to authenticated using (id = (select auth.uid()) or (select public.is_admin()))$p$),
      ('public', 'perfis', 'perfis_update_proprio',
       $p$create policy perfis_update_proprio on public.perfis for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()))$p$),

      -- Storage, bucket "produtos": leitura pública pela URL pública (bucket public = true não
      -- passa por RLS); listar/enviar/substituir/remover só admin. Pasta = id do produto.
      ('storage', 'objects', 'produtos_storage_admin_select',
       $p$create policy produtos_storage_admin_select on storage.objects for select to authenticated using (bucket_id = 'produtos' and (select public.is_admin()))$p$),
      ('storage', 'objects', 'produtos_storage_admin_insert',
       $p$create policy produtos_storage_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'produtos' and (select public.is_admin()) and (storage.foldername(name))[1] ~ '^[0-9]+$')$p$),
      ('storage', 'objects', 'produtos_storage_admin_update',
       $p$create policy produtos_storage_admin_update on storage.objects for update to authenticated using (bucket_id = 'produtos' and (select public.is_admin())) with check (bucket_id = 'produtos' and (select public.is_admin()))$p$),
      ('storage', 'objects', 'produtos_storage_admin_delete',
       $p$create policy produtos_storage_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'produtos' and (select public.is_admin()))$p$)
    ) as t(esquema, tabela, nome, ddl)
  loop
    if not exists (
      select 1 from pg_policies
      where schemaname = pol.esquema and tablename = pol.tabela and policyname = pol.nome
    ) then
      execute pol.ddl;
    end if;
  end loop;
end
$$;


-- -----------------------------------------------------------------------------------------------------
-- 9. Storage: bucket público "produtos" (imagens dos produtos; substitui a pasta IMG\ e o
--    public/catalogo/img/ do GitHub). Limites iguais aos do CRM: 15 MB (LIMITE_IMAGEM —
--    servidor.js:74) e somente JPG/PNG/WEBP/GIF (detectarExtensao — servidor.js:841).
-- -----------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produtos', 'produtos', true, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;


-- -----------------------------------------------------------------------------------------------------
-- 10. Comentários (documentação dentro do banco)
-- -----------------------------------------------------------------------------------------------------
comment on table public.categorias      is 'Categorias da loja (classificacoes.txt). slug = CategoryId do site.';
comment on table public.subcategorias   is 'Subcategorias por categoria (classificacoes.txt / POST /api/classificacoes).';
comment on table public.produtos        is 'Produtos (produtos.txt). id preservado do CRM; visitante só lê ativos.';
comment on table public.produto_imagens is 'Imagens dos produtos (coluna IMAGENS + pasta IMG). caminho = objeto no bucket produtos.';
comment on table public.clientes        is 'Clientes (clientes.txt). Somente administradores.';
comment on table public.vendas          is 'Vendas (vendas.txt). Somente administradores leem; gravação via RPC.';
comment on table public.venda_itens     is 'Itens das vendas (venda_itens.txt). produto_codigo = PRODUTO_ID original.';
comment on table public.configuracoes   is 'Configurações (configuracoes.txt), linha única.';
comment on table public.perfis          is 'Perfis do Supabase Auth; admin = true libera a Gestão (substitui token_acesso.txt).';
comment on function public.registrar_pedido_site(jsonb) is 'Checkout da vitrine (anon): preço/frete/data calculados no banco, estoque atômico, idempotente por pedido_site.';
comment on function public.registrar_venda(jsonb)       is 'Lançamento de venda pela Gestão (admin).';
comment on function public.cancelar_venda(bigint)       is 'Cancela venda e devolve estoque (admin).';
