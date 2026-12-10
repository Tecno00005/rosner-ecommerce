-- =====================================================================================================
-- ROSNER: pedido da loja virtual com forma de pagamento e recebimento escolhidos pelo cliente.
--
-- SOMENTE "create or replace" de interno.registrar_venda (mesma assinatura e mesmos privilégios).
-- Nenhum DROP, TRUNCATE ou DELETE de dados. Pode ser executada mais de uma vez (idempotente).
--
-- Mudanças, só no ramo da vitrine (p_publico = true):
--   * pagamento: aceita p ->> 'pagamento' em (pix, credito, debito, dinheiro); qualquer outro valor
--     (ou ausente) vira 'outro', como antes. O pagamento é combinado pelo WhatsApp da loja.
--   * recebimento: p ->> 'entrega' em ('retirada', 'entrega'); ausente ou inválido = 'entrega'.
--   * frete: 0 na retirada na loja; na entrega, a regra de antes (>= 599 grátis, senão 29,90).
--   * observação: 'Pedido RSN-... feito na loja virtual. Recebimento: Retirada na loja.' ou
--     '... Recebimento: Entrega em Imbituva.'
-- O ramo da Gestão (p_publico = false) não muda.
-- =====================================================================================================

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
  if v_pagamento not in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'outro') then
    raise exception using errcode = 'PT400', message = 'Forma de pagamento inválida (use pix, credito, debito, dinheiro, boleto ou outro).';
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

  -- ---- frete. Vitrine: recalculado aqui com a MESMA regra do checkout (retirada na loja = sem frete)
  if p_publico then
    v_frete := case when v_entrega = 'retirada' or v_subtotal >= 599 then 0 else 29.90 end;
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
                               subtotal, desconto, frete, total, pedido_site, observacao, criado_por)
    values (v_data, v_cliente_id, coalesce(v_cliente_nome, ''), v_canal, v_pagamento, 'concluida',
            v_subtotal, v_desconto, v_frete, v_total, v_pedido, v_obs,
            case when p_publico then null else auth.uid() end)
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

-- create or replace mantém os privilégios; reforça que ninguém chama o núcleo direto pela API
revoke all on function interno.registrar_venda(jsonb, boolean) from public;
