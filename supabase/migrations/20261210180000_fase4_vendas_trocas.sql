-- =====================================================================================================
-- ROSNER — Fase 4: selo manual de "últimas unidades", pagamento da vitrine (Pix/crédito),
-- crediário com data programada de recebimento, trocas e devoluções (com vale-presente e
-- ordem de pagamento em aberto).
--
-- ADITIVA: colunas novas com padrão, 2 tabelas novas, funções/view substituídas mantendo nomes e
-- assinaturas. A única alteração de regra existente é AMPLIAR a lista de formas de pagamento
-- (constraint recriada com 'crediario' a mais). Nenhum dado é apagado. Idempotente.
--
-- Regras:
--   * produtos.selo_ultimas: o selo "Últimas unidades" da vitrine passa a ser MANUAL (cadastro).
--   * Vitrine: mantém o pedido pelo WhatsApp e o frete zero de 20261210120000_sem_frete.sql.
--   * Crediário: só pela Gestão. Exige recebimento_previsto (>= data da venda); nasce recebido = false.
--   * Devolução: escolhe itens/quantidades de uma venda concluída; o estoque volta (como no
--     cancelamento) e o valor sai do faturamento (vendas.valor_devolvido). Resolução: reembolso
--     ou vale-presente.
--   * Troca: devolve itens (como acima) e OBRIGA escolher produto(s) novo(s), registrados como uma
--     venda nova (troca_origem_id) com o valor devolvido abatido como desconto. Diferença:
--       > 0 -> cliente paga agora (forma escolhida) ou fica ordem de pagamento EM ABERTO (recebido = false)
--       < 0 -> gera vale-presente ou desconto na próxima compra (tabela vales, com código)
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Colunas novas
-- -----------------------------------------------------------------------------------------------------
alter table public.produtos   add column if not exists selo_ultimas boolean not null default false;

alter table public.vendas     add column if not exists recebimento_previsto date;
alter table public.vendas     add column if not exists recebido boolean not null default true;
alter table public.vendas     add column if not exists valor_devolvido numeric(12,2) not null default 0;
alter table public.vendas     add column if not exists troca_origem_id bigint;
-- venda nascida de troca: parte do total paga com o crédito dos itens devolvidos (não é desconto:
-- o faturamento da troca = valor cheio do produto novo; o devolvido já saiu da venda original)
alter table public.vendas     add column if not exists credito_troca numeric(12,2) not null default 0;

alter table public.venda_itens add column if not exists qtd_devolvida integer not null default 0;

do $$
begin
  -- formas de pagamento: + crediario (constraint recriada; os valores antigos continuam válidos)
  if exists (select 1 from pg_constraint where conname = 'vendas_pagamento_ck'
             and pg_get_constraintdef(oid) not like '%crediario%') then
    alter table public.vendas drop constraint vendas_pagamento_ck;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendas_pagamento_ck') then
    alter table public.vendas add constraint vendas_pagamento_ck
      check (pagamento in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'crediario', 'outro'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendas_crediario_ck') then
    alter table public.vendas add constraint vendas_crediario_ck
      check (pagamento <> 'crediario' or recebimento_previsto is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendas_devolvido_ck') then
    alter table public.vendas add constraint vendas_devolvido_ck
      check (valor_devolvido >= 0 and valor_devolvido <= total);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendas_credito_troca_ck') then
    alter table public.vendas add constraint vendas_credito_troca_ck
      check (credito_troca >= 0 and credito_troca <= total);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendas_troca_origem_fk') then
    alter table public.vendas add constraint vendas_troca_origem_fk
      foreign key (troca_origem_id) references public.vendas (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'venda_itens_devolvida_ck') then
    alter table public.venda_itens add constraint venda_itens_devolvida_ck
      check (qtd_devolvida >= 0 and qtd_devolvida <= quantidade);
  end if;
end
$$;
create index if not exists vendas_a_receber_idx on public.vendas (recebimento_previsto) where not recebido;

-- -----------------------------------------------------------------------------------------------------
-- 2. Tabelas novas
-- -----------------------------------------------------------------------------------------------------
-- Vale-presente / desconto na próxima compra (crédito do cliente gerado por troca ou devolução)
create table if not exists public.vales (
  id               bigint generated by default as identity primary key,
  codigo           text not null,
  tipo             text not null default 'vale_presente',
  valor            numeric(12,2) not null,
  status           text not null default 'ativo',
  cliente_id       bigint references public.clientes (id) on delete set null,
  cliente_nome     text not null default '',
  venda_origem_id  bigint references public.vendas (id) on delete set null,
  observacao       text not null default '',
  usado_em         timestamptz,
  criado_por       uuid references auth.users (id) on delete set null,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint vales_codigo_ck check (codigo ~ '^VALE-[A-Z0-9]{6}$'),
  constraint vales_tipo_ck   check (tipo in ('vale_presente', 'desconto')),
  constraint vales_valor_ck  check (valor > 0 and valor <= 99999999),
  constraint vales_status_ck check (status in ('ativo', 'usado', 'cancelado')),
  constraint vales_obs_ck    check (char_length(observacao) <= 300)
);
create unique index if not exists vales_codigo_unq on public.vales (codigo);

-- Registro de cada troca/devolução
create table if not exists public.trocas (
  id               bigint generated by default as identity primary key,
  tipo             text not null,
  data             date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  venda_id         bigint not null references public.vendas (id) on delete restrict,
  venda_nova_id    bigint references public.vendas (id) on delete set null,
  cliente_nome     text not null default '',
  valor_devolvido  numeric(12,2) not null,
  valor_novo       numeric(12,2) not null default 0,
  diferenca        numeric(12,2) not null default 0,
  resolucao        text not null,
  vale_id          bigint references public.vales (id) on delete set null,
  -- itens devolvidos: [{ item, produtoId, produtoNome, quantidade, precoUnitario, total, tamanho, cor }]
  itens            jsonb not null default '[]'::jsonb,
  motivo           text not null default '',
  criado_por       uuid references auth.users (id) on delete set null,
  criado_em        timestamptz not null default now(),
  constraint trocas_tipo_ck      check (tipo in ('devolucao', 'troca')),
  constraint trocas_resolucao_ck check (resolucao in ('reembolso', 'vale_presente', 'desconto',
                                                     'pagamento_pendente', 'pago', 'sem_diferenca')),
  constraint trocas_valores_ck   check (valor_devolvido >= 0 and valor_novo >= 0),
  constraint trocas_motivo_ck    check (char_length(motivo) <= 300)
);
create index if not exists trocas_venda_idx on public.trocas (venda_id);
create index if not exists trocas_data_idx  on public.trocas (data desc, id desc);

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'vales_atualizado_em') then
    create trigger vales_atualizado_em before update on public.vales
      for each row execute function interno.definir_atualizado_em();
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. View do catálogo: mesmas colunas, na mesma ordem, + selo_ultimas no final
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
  p.atualizado_em,
  coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', pc.id,
             'nome', pc.nome,
             'hex', pc.hex,
             'imagens', coalesce((
               select jsonb_agg(i.caminho order by i.ordem, i.id)
               from public.produto_imagens i where i.produto_id = p.id and i.cor_id = pc.id
             ), '[]'::jsonb),
             'tamanhos', coalesce((
               select jsonb_agg(jsonb_build_object('id', v.id, 'tamanho', v.tamanho, 'estoque', v.estoque)
                                order by interno.ordem_tamanho(v.tamanho), v.tamanho)
               from public.produto_variacoes v where v.cor_id = pc.id
             ), '[]'::jsonb)
           ) order by pc.ordem, pc.id)
    from public.produto_cores pc where pc.produto_id = p.id
  ), '[]'::jsonb)         as grade,
  p.selo_ultimas
from public.produtos p
join public.categorias c on c.id = p.categoria_id
left join public.subcategorias s on s.id = p.subcategoria_id;

-- -----------------------------------------------------------------------------------------------------
-- 4. Venda em JSON (formato VendaCRM) + campos novos
-- -----------------------------------------------------------------------------------------------------
create or replace function interno.venda_json(p_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id',                  v.id,
    'data',                to_char(v.data, 'YYYY-MM-DD'),
    'clienteId',           v.cliente_id,
    'clienteNome',         v.cliente_nome,
    'canal',               v.canal,
    'pagamento',           v.pagamento,
    'status',              v.status,
    'subtotal',            v.subtotal,
    'desconto',            v.desconto,
    'frete',               v.frete,
    'total',               v.total,
    'pedidoSite',          coalesce(v.pedido_site, ''),
    'observacao',          v.observacao,
    'criadoEm',            to_char(v.criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'atualizadoEm',        to_char(v.atualizado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'recebimentoPrevisto', to_char(v.recebimento_previsto, 'YYYY-MM-DD'),
    'recebido',            v.recebido,
    'valorDevolvido',      v.valor_devolvido,
    'trocaOrigemId',       v.troca_origem_id,
    'creditoTroca',        v.credito_troca,
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'item', i.item, 'produtoId', i.produto_codigo, 'produtoNome', i.produto_nome,
               'categoria', i.categoria, 'quantidade', i.quantidade, 'precoUnitario', i.preco_unitario,
               'total', i.total, 'tamanho', i.tamanho, 'cor', i.cor, 'qtdDevolvida', i.qtd_devolvida)
             order by i.item)
      from public.venda_itens i where i.venda_id = v.id
    ), '[]'::jsonb)
  )
  from public.vendas v
  where v.id = p_id
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. Devolve unidades ao estoque (variação vendida; ou produto sem grade; ou cor/tamanho
--    equivalente quando o produto ganhou grade depois da venda). Chamador já travou o produto.
-- -----------------------------------------------------------------------------------------------------
create or replace function interno.repor_estoque(p_produto bigint, p_variacao bigint, p_tamanho text, p_cor text, p_qtd integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_var_id bigint;
  v_cor_id bigint;
begin
  if p_produto is null or coalesce(p_qtd, 0) <= 0 then
    return;
  end if;
  if not exists (select 1 from public.produtos pr where pr.id = p_produto) then
    return; -- produto excluído: nada a devolver
  end if;
  if p_variacao is not null and exists (select 1 from public.produto_variacoes v where v.id = p_variacao) then
    update public.produto_variacoes set estoque = estoque + p_qtd where id = p_variacao;
  elsif not interno.tem_variacoes(p_produto) then
    update public.produtos pr set estoque = pr.estoque + p_qtd where pr.id = p_produto;
  else
    select v.id into v_var_id
    from public.produto_variacoes v join public.produto_cores pc on pc.id = v.cor_id
    where v.produto_id = p_produto and lower(v.tamanho) = lower(btrim(coalesce(p_tamanho, '')))
      and lower(pc.nome) = lower(btrim(coalesce(p_cor, '')));
    if v_var_id is null then
      select pc.id into v_cor_id from public.produto_cores pc
      where pc.produto_id = p_produto and lower(pc.nome) = lower(coalesce(nullif(btrim(p_cor), ''), 'Sem cor'));
      if v_cor_id is null then
        insert into public.produto_cores (produto_id, nome, hex, ordem)
        values (p_produto, left(coalesce(nullif(btrim(p_cor), ''), 'Sem cor'), 30), '#9E9E9E',
                (select coalesce(max(ordem) + 1, 0) from public.produto_cores where produto_id = p_produto))
        returning id into v_cor_id;
      end if;
      insert into public.produto_variacoes (produto_id, cor_id, tamanho, estoque)
      values (p_produto, v_cor_id, upper(left(btrim(coalesce(p_tamanho, '')), 30)), p_qtd);
    else
      update public.produto_variacoes set estoque = estoque + p_qtd where id = v_var_id;
    end if;
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 6. Núcleo das vendas: igual a 20261210120000_sem_frete.sql (pedido pelo WhatsApp, frete zero na
--    vitrine) + crediário com data programada de recebimento (só Gestão)
-- -----------------------------------------------------------------------------------------------------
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
  v_entrega      text;
  v_previsto     date;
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
  v_var_id       bigint;
  v_var_estoque  integer;
  v_prod_travado bigint;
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

  -- ---- canal / pagamento / recebimento
  --      vitrine: canal fixo 'site'; pagamento escolhido no checkout (pix, credito, debito, dinheiro),
  --      qualquer outro valor vira 'outro'; recebimento 'retirada' ou 'entrega' (padrão 'entrega')
  v_canal     := case when p_publico then 'site' else lower(btrim(coalesce(p ->> 'canal', ''))) end;
  v_pagamento := lower(btrim(coalesce(p ->> 'pagamento', '')));
  if p_publico and v_pagamento not in ('pix', 'credito', 'debito', 'dinheiro') then
    v_pagamento := 'outro';
  end if;
  v_entrega := lower(btrim(coalesce(p ->> 'entrega', '')));
  if v_entrega not in ('retirada', 'entrega') then
    v_entrega := 'entrega';
  end if;
  if v_canal not in ('site', 'loja_fisica', 'whatsapp', 'instagram', 'outro') then
    raise exception using errcode = 'PT400', message = 'Canal de venda inválido (use site, loja_fisica, whatsapp, instagram ou outro).';
  end if;
  if v_pagamento not in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'crediario', 'outro') then
    raise exception using errcode = 'PT400', message = 'Forma de pagamento inválida (use pix, credito, debito, dinheiro, boleto, crediario ou outro).';
  end if;

  -- ---- crediário (só Gestão; a vitrine nunca chega aqui com 'crediario'): data programada obrigatória
  v_previsto := null;
  if v_pagamento = 'crediario' then
    if coalesce(p ->> 'recebimentoPrevisto', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception using errcode = 'PT400', message = 'Crediário: informe a data programada de recebimento (AAAA-MM-DD).';
    end if;
    begin
      v_previsto := (p ->> 'recebimentoPrevisto')::date;
    exception when others then
      raise exception using errcode = 'PT400', message = 'Crediário: data programada de recebimento inválida.';
    end;
    if v_previsto < v_data then
      raise exception using errcode = 'PT400', message = 'Crediário: a data de recebimento não pode ser anterior à data da venda.';
    end if;
  end if;

  -- ---- desconto / observação (vitrine: sem desconto; observação padrão)
  v_desconto := case when p_publico then 0 else interno.dinheiro(p ->> 'desconto', 'Desconto', 0) end;
  if p_publico then
    v_obs := 'Pedido ' || v_pedido || ' feito na loja virtual. Recebimento: '
             || case when v_entrega = 'retirada' then 'Retirada na loja.' else 'Entrega em Imbituva.' end;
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
    v_var_id := null;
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
        v_preco := interno.dinheiro(v_item ->> 'precoUnitario', format('Item %s: preço unitário', v_n),
                                    coalesce(v_prod.preco_promo, v_prod.preco));
      end if;
      v_codigo := v_prod.id::text;

      -- Fase 3: produto com grade exige uma variação existente (cor + tamanho)
      if interno.tem_variacoes(v_num) then
        select v.id, v.tamanho, pc.nome into v_var_id, v_tamanho, v_cor
        from public.produto_variacoes v
        join public.produto_cores pc on pc.id = v.cor_id
        where v.produto_id = v_num
          and lower(v.tamanho) = lower(v_tamanho)
          and lower(pc.nome) = lower(v_cor);
        if v_var_id is null then
          raise exception using errcode = 'PT400',
            message = format('Item %s: escolha uma cor e um tamanho disponíveis de %s.', v_n, v_nome);
        end if;
      end if;
    else
      -- item avulso (ex.: demonstrativo 'rsn-012'): registrado sem mexer no estoque
      if v_codigo !~ '^[A-Za-z0-9_.-]{1,60}$' then
        raise exception using errcode = 'PT400', message = format('Item %s: código de produto inválido.', v_n);
      end if;
      if p_publico and (v_codigo !~ '^rsn-[0-9]{3}$' or not coalesce(v_mostrar_demo, true)) then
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
      'total', round(v_qtd * v_preco, 2), 'tamanho', v_tamanho, 'cor', v_cor, 'variacao_id', v_var_id));
    v_subtotal := v_subtotal + round(v_qtd * v_preco, 2);
  end loop;

  if v_desconto > v_subtotal then
    raise exception using errcode = 'PT400', message = 'O desconto não pode ser maior que o subtotal.';
  end if;

  if p_publico and jsonb_typeof(p -> 'cliente') is distinct from 'object' then
    raise exception using errcode = 'PT400', message = 'Informe nome e e-mail.';
  end if;

  -- ---- frete. Vitrine: a loja não cobra frete (entrega só em Imbituva, sem custo, ou retirada)
  if p_publico then
    v_frete := 0;
  else
    v_frete := interno.dinheiro(p ->> 'frete', 'Frete', 0);
  end if;
  v_total := v_subtotal - v_desconto + v_frete;

  -- ---- cliente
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
        select c.id, c.nome into v_cliente_id, v_cliente_nome from public.clientes c where c.email = v_email;
      end if;
    end if;
  end if;

  -- ---- grava a venda (corrida no mesmo pedido_site: o índice único decide; devolve a existente)
  begin
    insert into public.vendas (data, cliente_id, cliente_nome, canal, pagamento, status,
                               subtotal, desconto, frete, total, pedido_site, observacao, criado_por,
                               recebimento_previsto, recebido)
    values (v_data, v_cliente_id, coalesce(v_cliente_nome, ''), v_canal, v_pagamento, 'concluida',
            v_subtotal, v_desconto, v_frete, v_total, v_pedido, v_obs,
            case when p_publico then null else auth.uid() end,
            v_previsto, v_pagamento <> 'crediario')
    returning id into v_venda_id;
  exception when unique_violation then
    select v.id into v_id_existente from public.vendas v where v.pedido_site = v_pedido;
    return jsonb_build_object('id', v_id_existente, 'repetida', true);
  end;

  -- ---- baixa de estoque: por (produto, variação), sempre na mesma ordem (evita deadlock).
  --      UPDATE condicional: se não houver estoque, nada é baixado e a transação inteira é desfeita.
  for v_num, v_var_id, v_qtd in
    select (l ->> 'produto_id')::bigint, (l ->> 'variacao_id')::bigint, sum((l ->> 'quantidade')::integer)::integer
    from jsonb_array_elements(v_linhas) l
    where l ->> 'produto_id' is not null
    group by 1, 2
    order by 1, 2 nulls first
  loop
    -- trava cada produto uma vez, ANTES das suas variações (o trigger da variação também
    -- atualiza o produto; travar nesta ordem evita deadlock entre compras simultâneas)
    if v_num is distinct from v_prod_travado then
      perform 1 from public.produtos pr where pr.id = v_num for update;
      v_prod_travado := v_num;
    end if;
    if v_var_id is not null then
      update public.produto_variacoes pv set estoque = pv.estoque - v_qtd
      where pv.id = v_var_id and pv.estoque >= v_qtd;
      if not found then
        select pv.estoque, pv.tamanho, pc.nome into v_var_estoque, v_tamanho, v_cor
        from public.produto_variacoes pv join public.produto_cores pc on pc.id = pv.cor_id
        where pv.id = v_var_id;
        select * into v_prod from public.produtos pr where pr.id = v_num;
        raise exception using errcode = 'PT409',
          message = format('Estoque insuficiente para %s, %s%s (disponível: %s).', v_prod.nome, v_cor,
                           case when coalesce(v_tamanho, '') = '' then '' else ' ' || v_tamanho end,
                           greatest(coalesce(v_var_estoque, 0), 0));
      end if;
    else
      update public.produtos pr set estoque = pr.estoque - v_qtd
      where pr.id = v_num and pr.estoque >= v_qtd and not interno.tem_variacoes(v_num);
      if not found then
        select * into v_prod from public.produtos pr where pr.id = v_num;
        raise exception using errcode = 'PT409',
          message = format('Estoque insuficiente para %s (disponível: %s).', v_prod.nome, greatest(coalesce(v_prod.estoque, 0), 0));
      end if;
    end if;
  end loop;

  -- ---- itens
  insert into public.venda_itens (venda_id, item, produto_id, produto_codigo, produto_nome, categoria,
                                  quantidade, preco_unitario, total, tamanho, cor, variacao_id)
  select v_venda_id, x.item, x.produto_id, x.produto_codigo, x.produto_nome, x.categoria,
         x.quantidade, x.preco_unitario, x.total, x.tamanho, x.cor, x.variacao_id
  from jsonb_to_recordset(v_linhas) as x(item smallint, produto_id bigint, produto_codigo text, produto_nome text,
                                         categoria text, quantidade integer, preco_unitario numeric,
                                         total numeric, tamanho text, cor text, variacao_id bigint);

  return jsonb_build_object('id', v_venda_id, 'repetida', false);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 7. Cancelamento: devolve só o que ainda não foi devolvido por troca/devolução
-- -----------------------------------------------------------------------------------------------------
create or replace function public.cancelar_venda(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  r        record;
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
    select i.produto_id, i.variacao_id,
           case when i.variacao_id is null then i.tamanho else '' end as tamanho,
           case when i.variacao_id is null then i.cor else '' end     as cor,
           sum(i.quantidade - i.qtd_devolvida)::integer as qtd
    from public.venda_itens i
    where i.venda_id = p_id and i.produto_id is not null and i.quantidade > i.qtd_devolvida
    group by 1, 2, 3, 4
    order by 1, 2 nulls first
  loop
    perform 1 from public.produtos pr where pr.id = r.produto_id for update;
    perform interno.repor_estoque(r.produto_id, r.variacao_id, r.tamanho, r.cor, r.qtd);
  end loop;
  update public.vendas set status = 'cancelada' where id = p_id;
  return interno.venda_json(p_id);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 8. Trocas e devoluções (Gestão, admin) — tudo numa transação
--    p = { tipo: 'devolucao'|'troca', vendaId, motivo,
--          itens: [{ item, quantidade }],                          -- itens devolvidos da venda original
--          resolucao: 'reembolso'|'vale_presente'|'desconto',       -- devolução: reembolso|vale_presente;
--                                                                   -- troca com crédito sobrando: vale_presente|desconto
--          novos: [{ produtoId, quantidade, precoUnitario?, tamanho?, cor? }],   -- troca: obrigatório
--          pagamentoDiferenca: 'pendente'|'pix'|'credito'|'debito'|'dinheiro'|'boleto'|'crediario'|'outro',
--          recebimentoPrevisto: 'AAAA-MM-DD' (se crediario) }
--    Retorna { troca: {...}, venda: <venda original>, vendaNova: <venda da troca>|null, vale: {...}|null }
-- -----------------------------------------------------------------------------------------------------
create or replace function interno.gerar_codigo_vale()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_codigo text;
  i integer;
begin
  loop
    v_codigo := 'VALE-';
    for i in 1..6 loop
      v_codigo := v_codigo || substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.vales where codigo = v_codigo);
  end loop;
  return v_codigo;
end
$$;

create or replace function public.registrar_troca_devolucao(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo        text;
  v_venda       public.vendas%rowtype;
  v_motivo      text;
  v_resolucao   text;
  v_item        jsonb;
  v_it          public.venda_itens%rowtype;
  v_num_item    integer;
  v_qtd         integer;
  v_vistos      integer[] := '{}';
  v_bruto       numeric(12,2) := 0;
  v_fator       numeric;
  v_valor       numeric(12,2);
  v_disponivel  numeric(12,2);
  v_itens_json  jsonb := '[]'::jsonb;
  r             record;
  v_pag         text;
  v_nova        jsonb;
  v_nova_id     bigint;
  v_nova_sub    numeric(12,2);
  v_nova_frete  numeric(12,2);
  v_abatido     numeric(12,2) := 0;
  v_diferenca   numeric(12,2) := 0;
  v_vale_id     bigint;
  v_vale_valor  numeric(12,2) := 0;
  v_troca_id    bigint;
  v_hoje        date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_admin() then
    raise exception using errcode = 'PT403', message = 'Acesso restrito a administradores.';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 65536 then
    raise exception using errcode = 'PT400', message = 'Dados da troca/devolução inválidos.';
  end if;

  v_tipo := lower(btrim(coalesce(p ->> 'tipo', '')));
  if v_tipo not in ('devolucao', 'troca') then
    raise exception using errcode = 'PT400', message = 'Tipo inválido (use devolucao ou troca).';
  end if;

  if coalesce(p ->> 'vendaId', '') !~ '^[0-9]{1,18}$' then
    raise exception using errcode = 'PT404', message = 'Venda não encontrada.';
  end if;
  select * into v_venda from public.vendas v where v.id = (p ->> 'vendaId')::bigint for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'Venda não encontrada.';
  end if;
  if v_venda.status <> 'concluida' then
    raise exception using errcode = 'PT409', message = 'Só é possível trocar ou devolver itens de vendas concluídas.';
  end if;

  v_motivo := btrim(regexp_replace(coalesce(p ->> 'motivo', ''), '\s+', ' ', 'g'));
  if char_length(v_motivo) > 300 then
    raise exception using errcode = 'PT400', message = 'Motivo: máximo de 300 caracteres.';
  end if;

  -- ---- itens devolvidos
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') < 1 then
    raise exception using errcode = 'PT400', message = 'Selecione pelo menos um item da venda.';
  end if;
  for v_item in select value from jsonb_array_elements(p -> 'itens') loop
    if coalesce(v_item ->> 'item', '') !~ '^[0-9]{1,3}$' then
      raise exception using errcode = 'PT400', message = 'Item da venda inválido.';
    end if;
    v_num_item := (v_item ->> 'item')::integer;
    if v_num_item = any (v_vistos) then
      raise exception using errcode = 'PT400', message = format('Item %s repetido.', v_num_item);
    end if;
    v_vistos := v_vistos || v_num_item;
    select * into v_it from public.venda_itens i where i.venda_id = v_venda.id and i.item = v_num_item for update;
    if not found then
      raise exception using errcode = 'PT404', message = format('Item %s não existe nesta venda.', v_num_item);
    end if;
    if coalesce(v_item ->> 'quantidade', '') !~ '^[0-9]{1,4}$' then
      raise exception using errcode = 'PT400', message = format('Item %s: quantidade inválida.', v_num_item);
    end if;
    v_qtd := (v_item ->> 'quantidade')::integer;
    if v_qtd < 1 or v_qtd > v_it.quantidade - v_it.qtd_devolvida then
      raise exception using errcode = 'PT400',
        message = format('Item %s (%s): quantidade inválida — restam %s para devolver.', v_num_item, v_it.produto_nome,
                         v_it.quantidade - v_it.qtd_devolvida);
    end if;
    update public.venda_itens set qtd_devolvida = qtd_devolvida + v_qtd
    where venda_id = v_venda.id and item = v_num_item;
    v_bruto := v_bruto + round(v_qtd * v_it.preco_unitario, 2);
    v_itens_json := v_itens_json || jsonb_build_array(jsonb_build_object(
      'item', v_num_item, 'produtoId', v_it.produto_codigo, 'produtoNome', v_it.produto_nome,
      'quantidade', v_qtd, 'precoUnitario', v_it.preco_unitario, 'total', round(v_qtd * v_it.preco_unitario, 2),
      'tamanho', v_it.tamanho, 'cor', v_it.cor,
      'produto_id', v_it.produto_id, 'variacao_id', v_it.variacao_id));
  end loop;

  -- valor que volta ao cliente: itens com o desconto da venda rateado (o frete não é devolvido)
  v_fator := case when v_venda.subtotal > 0 then (v_venda.subtotal - v_venda.desconto) / v_venda.subtotal else 0 end;
  v_valor := round(v_bruto * v_fator, 2);
  v_disponivel := greatest(v_venda.total - v_venda.frete - v_venda.valor_devolvido, 0);
  -- última devolução da venda inteira: devolve exatamente o que falta (sem sobra de centavos)
  if not exists (select 1 from public.venda_itens i where i.venda_id = v_venda.id and i.quantidade > i.qtd_devolvida) then
    v_valor := v_disponivel;
  end if;
  v_valor := least(v_valor, v_disponivel);

  -- ---- estoque volta (produto travado antes da variação; ordem estável)
  for r in
    select (x ->> 'produto_id')::bigint as produto_id, (x ->> 'variacao_id')::bigint as variacao_id,
           x ->> 'tamanho' as tamanho, x ->> 'cor' as cor, sum((x ->> 'quantidade')::integer)::integer as qtd
    from jsonb_array_elements(v_itens_json) x
    where x ->> 'produto_id' is not null
    group by 1, 2, 3, 4
    order by 1, 2 nulls first
  loop
    perform 1 from public.produtos pr where pr.id = r.produto_id for update;
    perform interno.repor_estoque(r.produto_id, r.variacao_id, r.tamanho, r.cor, r.qtd);
  end loop;

  update public.vendas set valor_devolvido = valor_devolvido + v_valor where id = v_venda.id;

  -- itens do registro sem as chaves internas
  select coalesce(jsonb_agg(x - 'produto_id' - 'variacao_id'), '[]'::jsonb) into v_itens_json
  from jsonb_array_elements(v_itens_json) x;

  v_resolucao := lower(btrim(coalesce(p ->> 'resolucao', '')));

  if v_tipo = 'devolucao' then
    if v_resolucao = '' then v_resolucao := 'reembolso'; end if;
    if v_resolucao not in ('reembolso', 'vale_presente') then
      raise exception using errcode = 'PT400', message = 'Devolução: escolha reembolso ou vale-presente.';
    end if;
    v_vale_valor := case when v_resolucao = 'vale_presente' then v_valor else 0 end;
    v_diferenca := -v_valor;
  else
    -- ---- troca: produto(s) novo(s) obrigatório(s), registrados como venda nova
    if jsonb_typeof(p -> 'novos') is distinct from 'array' or jsonb_array_length(p -> 'novos') < 1 then
      raise exception using errcode = 'PT400', message = 'Troca: escolha o(s) produto(s) que o cliente vai levar.';
    end if;
    v_pag := lower(btrim(coalesce(p ->> 'pagamentoDiferenca', 'pendente')));
    if v_pag not in ('pendente', 'pix', 'credito', 'debito', 'dinheiro', 'boleto', 'crediario', 'outro') then
      raise exception using errcode = 'PT400', message = 'Troca: forma de pagamento da diferença inválida.';
    end if;

    v_nova := interno.registrar_venda(jsonb_build_object(
      'data', to_char(v_hoje, 'YYYY-MM-DD'),
      'clienteId', case when v_venda.cliente_id is null then null else v_venda.cliente_id::text end,
      'canal', v_venda.canal,
      -- forma provisória: a definitiva depende da diferença (abaixo)
      'pagamento', 'outro',
      'desconto', 0,
      'frete', 0,
      'observacao', left(format('Troca da venda #%s.%s', v_venda.id,
                                case when v_motivo <> '' then ' ' || v_motivo else '' end), 300),
      'itens', p -> 'novos'), false);
    v_nova_id := (v_nova ->> 'id')::bigint;
    -- venda de balcão com nome digitado (sem cadastro): a troca leva o mesmo nome
    update public.vendas set cliente_nome = v_venda.cliente_nome
    where id = v_nova_id and cliente_id is null and v_venda.cliente_nome <> '';

    select v.subtotal, v.frete into v_nova_sub, v_nova_frete from public.vendas v where v.id = v_nova_id;
    v_abatido   := least(v_valor, v_nova_sub);
    v_diferenca := v_nova_sub - v_valor;

    if v_diferenca > 0 then
      if v_pag = 'pendente' then
        v_resolucao := 'pagamento_pendente';
        update public.vendas set credito_troca = v_abatido,
                                 troca_origem_id = v_venda.id, recebido = false, pagamento = 'outro'
        where id = v_nova_id;
      else
        v_resolucao := 'pago';
        if v_pag = 'crediario' then
          if coalesce(p ->> 'recebimentoPrevisto', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
            raise exception using errcode = 'PT400', message = 'Crediário: informe a data programada de recebimento (AAAA-MM-DD).';
          end if;
          if (p ->> 'recebimentoPrevisto')::date < v_hoje then
            raise exception using errcode = 'PT400', message = 'Crediário: a data de recebimento não pode ser anterior a hoje.';
          end if;
          update public.vendas set credito_troca = v_abatido,
                                   troca_origem_id = v_venda.id, pagamento = 'crediario',
                                   recebimento_previsto = (p ->> 'recebimentoPrevisto')::date, recebido = false
          where id = v_nova_id;
        else
          update public.vendas set credito_troca = v_abatido,
                                   troca_origem_id = v_venda.id, pagamento = v_pag, recebido = true
          where id = v_nova_id;
        end if;
      end if;
    else
      -- crédito cobre o produto novo: nada a pagar
      update public.vendas set credito_troca = v_abatido,
                               troca_origem_id = v_venda.id, pagamento = 'outro', recebido = true
      where id = v_nova_id;
      if v_diferenca < 0 then
        if v_resolucao = '' then v_resolucao := 'vale_presente'; end if;
        if v_resolucao not in ('vale_presente', 'desconto') then
          raise exception using errcode = 'PT400', message = 'Troca: o crédito que sobrou vira vale-presente ou desconto.';
        end if;
        v_vale_valor := -v_diferenca;
      else
        v_resolucao := 'sem_diferenca';
      end if;
    end if;
  end if;

  if v_vale_valor > 0 then
    insert into public.vales (codigo, tipo, valor, cliente_id, cliente_nome, venda_origem_id, observacao, criado_por)
    values (interno.gerar_codigo_vale(), case when v_resolucao = 'desconto' then 'desconto' else 'vale_presente' end,
            v_vale_valor, v_venda.cliente_id, v_venda.cliente_nome, v_venda.id,
            left(format('%s da venda #%s', case when v_tipo = 'troca' then 'Troca' else 'Devolução' end, v_venda.id), 300),
            auth.uid())
    returning id into v_vale_id;
  end if;

  insert into public.trocas (tipo, venda_id, venda_nova_id, cliente_nome, valor_devolvido, valor_novo, diferenca,
                             resolucao, vale_id, itens, motivo, criado_por)
  values (v_tipo, v_venda.id, v_nova_id, v_venda.cliente_nome, v_valor, coalesce(v_nova_sub, 0), v_diferenca,
          v_resolucao, v_vale_id, v_itens_json, v_motivo, auth.uid())
  returning id into v_troca_id;

  return jsonb_build_object(
    'troca', (select to_jsonb(t) - 'criado_por' from public.trocas t where t.id = v_troca_id),
    'venda', interno.venda_json(v_venda.id),
    'vendaNova', case when v_nova_id is null then null else interno.venda_json(v_nova_id) end,
    'vale', case when v_vale_id is null then null
                 else (select to_jsonb(x) - 'criado_por' from public.vales x where x.id = v_vale_id) end);
end
$$;

-- Ordem de pagamento em aberto / crediário: marca como recebido.
-- p_pagamento: obrigatório quando a venda ainda está sem forma definida (troca com pagamento em aberto).
create or replace function public.marcar_recebido(p_id bigint, p_pagamento text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_venda public.vendas%rowtype;
  v_pag   text := nullif(lower(btrim(coalesce(p_pagamento, ''))), '');
begin
  if not public.is_admin() then
    raise exception using errcode = 'PT403', message = 'Acesso restrito a administradores.';
  end if;
  select * into v_venda from public.vendas v where v.id = p_id for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'Venda não encontrada.';
  end if;
  if v_venda.status <> 'concluida' then
    raise exception using errcode = 'PT409', message = 'Venda cancelada não tem valor a receber.';
  end if;
  if v_venda.recebido then
    raise exception using errcode = 'PT409', message = 'Esta venda já está recebida.';
  end if;
  if v_pag is not null and v_pag not in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro') then
    raise exception using errcode = 'PT400', message = 'Forma de pagamento inválida.';
  end if;
  if v_venda.pagamento = 'crediario' then
    update public.vendas set recebido = true where id = p_id;
  else
    if v_pag is null then
      raise exception using errcode = 'PT400', message = 'Informe a forma de pagamento recebida.';
    end if;
    update public.vendas set recebido = true, pagamento = v_pag where id = p_id;
  end if;
  return interno.venda_json(p_id);
end
$$;

-- Vale-presente: marcar como usado, cancelar ou reativar.
create or replace function public.alterar_vale(p_id bigint, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, '')));
begin
  if not public.is_admin() then
    raise exception using errcode = 'PT403', message = 'Acesso restrito a administradores.';
  end if;
  if v_status not in ('ativo', 'usado', 'cancelado') then
    raise exception using errcode = 'PT400', message = 'Situação do vale inválida (ativo, usado ou cancelado).';
  end if;
  update public.vales set status = v_status, usado_em = case when v_status = 'usado' then now() else null end
  where id = p_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'Vale não encontrado.';
  end if;
  return (select to_jsonb(x) - 'criado_por' from public.vales x where x.id = p_id);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 9. Privilégios e RLS
-- -----------------------------------------------------------------------------------------------------
revoke all on function interno.repor_estoque(bigint, bigint, text, text, integer) from public;
revoke all on function interno.gerar_codigo_vale() from public;
revoke all on function public.registrar_troca_devolucao(jsonb) from public, anon;
revoke all on function public.marcar_recebido(bigint, text)     from public, anon;
revoke all on function public.alterar_vale(bigint, text)        from public, anon;
grant execute on function public.registrar_troca_devolucao(jsonb) to authenticated;
grant execute on function public.marcar_recebido(bigint, text)     to authenticated;
grant execute on function public.alterar_vale(bigint, text)        to authenticated;

-- visitante continua lendo produtos (a coluna nova entra no grant de tabela já existente)
revoke all on table public.trocas, public.vales from anon, authenticated;
grant select on public.trocas, public.vales to authenticated;

alter table public.trocas enable row level security;
alter table public.vales  enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select * from (values
      ('public', 'trocas', 'trocas_admin_select',
       $p$create policy trocas_admin_select on public.trocas for select to authenticated using ((select public.is_admin()))$p$),
      ('public', 'vales', 'vales_admin_select',
       $p$create policy vales_admin_select on public.vales for select to authenticated using ((select public.is_admin()))$p$)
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

comment on column public.produtos.selo_ultimas is 'Selo "Últimas unidades" na vitrine (manual, marcado no cadastro).';
comment on column public.vendas.recebimento_previsto is 'Crediário: data programada de recebimento.';
comment on column public.vendas.recebido is 'false = valor ainda a receber (crediário ou ordem de pagamento de troca em aberto).';
comment on column public.vendas.valor_devolvido is 'Valor já devolvido por trocas/devoluções (sai do faturamento).';
comment on table public.trocas is 'Trocas e devoluções registradas pela Gestão (registrar_troca_devolucao).';
comment on table public.vales  is 'Vales-presente / descontos gerados por trocas e devoluções.';
