-- =====================================================================================================
-- Correção do catálogo atual (Fase 3) — rodar UMA vez no SQL Editor do Supabase, DEPOIS da migração
-- 20261209000000_variacoes.sql. Não apaga nada: só UPDATE de marca e INSERT de cores/variações, e liga
-- cada foto existente à sua cor. Pode rodar de novo sem duplicar: produto que já tem cores é pulado.
--
-- O que faz:
--   1) Marca: 5 Tommy Hilfiger, 6 Polo Ralph Lauren, 7 Aramis, 8 Nike (estavam como ROSNER).
--   2) Tamanhos com erro de digitação ("G e M") viram tamanhos separados (G | M) na grade.
--   3) Cores ("azul claro e branca") viram cores separadas, cada uma com o tom real e as suas fotos.
--
-- QUANTIDADES: o sistema antigo só guardava o total; a divisão por cor × tamanho abaixo é uma
-- ESTIMATIVA que mantém o total atual de cada produto. Confira a tabela "qtd" e ajuste antes de rodar
-- (ou rode assim e corrija depois na gestão: Produtos → editar → Cores e tamanhos).
-- =====================================================================================================

begin;

-- 1) Marcas -------------------------------------------------------------------------------------------
update public.produtos set marca = 'Tommy Hilfiger'    where id = 5 and marca = 'ROSNER';
update public.produtos set marca = 'Polo Ralph Lauren' where id = 6 and marca = 'ROSNER';
update public.produtos set marca = 'Aramis'            where id = 7 and marca = 'ROSNER';
update public.produtos set marca = 'Nike'              where id = 8 and marca = 'ROSNER';

-- 2) e 3) Grade ---------------------------------------------------------------------------------------
do $$
declare
  -- produto, ordem, cor, hex, fotos (arquivos já existentes no produto)
  cores constant jsonb := '[
    {"p":3,"o":0,"nome":"Preta",        "hex":"#111111","fotos":["3/3_mxez4bd2moqm.jpg"]},
    {"p":3,"o":1,"nome":"Azul claro",   "hex":"#8EC5E8","fotos":["3/3_mxez4chdg0jv.jpg"]},
    {"p":3,"o":2,"nome":"Branca",       "hex":"#FFFFFF","fotos":["3/3_mxez4d15phqx.jpg"]},
    {"p":4,"o":0,"nome":"Bordô",        "hex":"#7A1F2B","fotos":["4/4_mxezb80bivoe.jpg"]},
    {"p":4,"o":1,"nome":"Cinza mescla", "hex":"#B9BABC","fotos":["4/4_mxezb8tg5tv0.jpg"]},
    {"p":4,"o":2,"nome":"Branca",       "hex":"#FFFFFF","fotos":["4/4_mxezb9ltvyyw.jpg","4/4_mxezba5jawjl.jpg"]},
    {"p":4,"o":3,"nome":"Preta",        "hex":"#111111","fotos":["4/4_mxezbauh3js4.jpg"]},
    {"p":5,"o":0,"nome":"Azul marinho", "hex":"#1B2A4A","fotos":["5/5_mxf08912e9jm.jpg"]},
    {"p":5,"o":1,"nome":"Terracota",    "hex":"#B5532F","fotos":["5/5_mxf089sfyc9f.jpg"]},
    {"p":6,"o":0,"nome":"Preta",        "hex":"#111111","fotos":["6/6_mxf1s1r0c0xg.jpg"]},
    {"p":7,"o":0,"nome":"Preta",        "hex":"#111111","fotos":["7/7_mxg8b1scewbk.jpg"]},
    {"p":7,"o":1,"nome":"Azul marinho", "hex":"#1B2A4A","fotos":["7/7_mxg8b2hr635k.jpg"]},
    {"p":7,"o":2,"nome":"Branca",       "hex":"#FFFFFF","fotos":["7/7_mxg8b30ino1b.jpg"]},
    {"p":8,"o":0,"nome":"Vermelha",     "hex":"#C62828","fotos":["8/8_mxg8ea5yogoa.jpg"]},
    {"p":8,"o":1,"nome":"Verde",        "hex":"#2E5E3E","fotos":["8/8_mxg8eaqv1zkj.jpg"]}
  ]';
  -- >>> CONFIRA AS QUANTIDADES <<<  produto, cor, tamanho, quantidade
  qtd constant jsonb := '[
    {"p":3,"cor":"Preta","t":"M","q":0},        {"p":3,"cor":"Preta","t":"G","q":1},
    {"p":3,"cor":"Azul claro","t":"M","q":0},   {"p":3,"cor":"Azul claro","t":"G","q":1},
    {"p":3,"cor":"Branca","t":"M","q":0},       {"p":3,"cor":"Branca","t":"G","q":1},
    {"p":4,"cor":"Bordô","t":"M","q":0},        {"p":4,"cor":"Bordô","t":"G","q":1},
    {"p":4,"cor":"Cinza mescla","t":"M","q":0}, {"p":4,"cor":"Cinza mescla","t":"G","q":1},
    {"p":4,"cor":"Branca","t":"M","q":0},       {"p":4,"cor":"Branca","t":"G","q":1},
    {"p":4,"cor":"Preta","t":"M","q":0},        {"p":4,"cor":"Preta","t":"G","q":1},
    {"p":5,"cor":"Azul marinho","t":"G","q":1},
    {"p":5,"cor":"Terracota","t":"G","q":1},
    {"p":6,"cor":"Preta","t":"GG","q":1},
    {"p":7,"cor":"Preta","t":"G","q":1},        {"p":7,"cor":"Preta","t":"GG","q":1},
    {"p":7,"cor":"Azul marinho","t":"G","q":1}, {"p":7,"cor":"Azul marinho","t":"GG","q":1},
    {"p":7,"cor":"Branca","t":"G","q":1},       {"p":7,"cor":"Branca","t":"GG","q":1},
    {"p":8,"cor":"Vermelha","t":"M","q":1},     {"p":8,"cor":"Vermelha","t":"G","q":0},
    {"p":8,"cor":"Verde","t":"M","q":0},        {"p":8,"cor":"Verde","t":"G","q":1}
  ]';
  c jsonb;
  v jsonb;
  v_cor bigint;
  v_pid bigint;
  pulados bigint[] := '{}';
begin
  for v_pid in select distinct (x->>'p')::bigint from jsonb_array_elements(cores) x loop
    if not exists (select 1 from public.produtos where id = v_pid) then
      raise notice 'produto % não existe — pulado', v_pid;
      pulados := pulados || v_pid;
    elsif exists (select 1 from public.produto_cores where produto_id = v_pid) then
      raise notice 'produto % já tem cores — pulado (nada alterado)', v_pid;
      pulados := pulados || v_pid;
    end if;
  end loop;

  for c in select x from jsonb_array_elements(cores) x order by (x->>'p')::int, (x->>'o')::int loop
    v_pid := (c->>'p')::bigint;
    continue when v_pid = any (pulados);

    insert into public.produto_cores (produto_id, nome, hex, ordem)
    values (v_pid, c->>'nome', c->>'hex', (c->>'o')::int)
    returning id into v_cor;

    for v in select x from jsonb_array_elements(qtd) x
             where (x->>'p')::bigint = v_pid and x->>'cor' = c->>'nome' loop
      insert into public.produto_variacoes (produto_id, cor_id, tamanho, estoque)
      values (v_pid, v_cor, v->>'t', (v->>'q')::int);
    end loop;

    update public.produto_imagens
       set cor_id = v_cor
     where produto_id = v_pid
       and caminho in (select jsonb_array_elements_text(c->'fotos'));
  end loop;
end $$;

-- Conferência: o estoque de cada produto passa a ser a soma das variações.
select p.id, p.nome, p.marca, p.estoque, p.tamanhos, p.cores,
       (select count(*) from public.produto_imagens i where i.produto_id = p.id and i.cor_id is not null) as fotos_com_cor
  from public.produtos p
 where p.id between 3 and 8
 order by p.id;

commit;
