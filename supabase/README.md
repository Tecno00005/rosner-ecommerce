# supabase/ — banco na nuvem (Supabase)

Esta pasta guarda o esquema do banco que substitui a persistência em TXT do CRM + localStorage: PostgreSQL + Auth +
Storage + RLS no Supabase. O site já tem a fonte de dados `supabase` (Fase 2,
[`docs/FASE2_PLANO_EXECUCAO_SUPABASE.md`](../docs/FASE2_PLANO_EXECUCAO_SUPABASE.md)), mas ela **só liga quando
`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` existem no build**. Sem elas o site funciona exatamente como antes
(modos `local` e `crm`). Análise original: [`docs/AUDITORIA_MIGRACAO_SUPABASE.md`](../docs/AUDITORIA_MIGRACAO_SUPABASE.md).

| arquivo | o que é |
|---|---|
| `migrations/20261206000000_schema_inicial.sql` | tabelas, constraints, índices, gatilhos, `is_admin()`, RLS, bucket `produtos` e RPCs de venda (idempotente, sem DROP/TRUNCATE/DELETE) |
| `tests/` | banco de testes em memória (PGlite) que aplica as migrações e roda as verificações de segurança/integridade — veja [`tests/README.md`](tests/README.md) |
| `../scripts/migracao/txt-para-supabase.mjs` | lê os TXT (somente leitura) e gera CSV/SQL de importação + relatório em `./migracao-saida/` (ignorado pelo Git) |

## Antes de aplicar: rode os testes

```bash
cd supabase/tests && npm install && npm test   # esperado: 53 passed, 0 failed
```

## Como aplicar

1. Crie um projeto em <https://supabase.com> (região São Paulo, `sa-east-1`).
2. Aplique o esquema — escolha **uma** das opções:
   - **SQL Editor** do painel: cole o conteúdo de `migrations/20261206000000_schema_inicial.sql` e execute.
   - **Supabase CLI** (na pasta do site): `npx supabase login` → `npx supabase link --project-ref <ref>` →
     `npx supabase db push`. A CLI cria `supabase/.temp/`; não versione essa pasta.
3. Em *Authentication*: desative "Allow new users to sign up", crie os administradores (Users → Add user) e
   configure *URL Configuration* com `https://tecno00005.github.io/rosner-ecommerce/` e `http://localhost:5173`.
4. Promova cada administrador no SQL Editor:
   `update public.perfis set admin = true where id = (select id from auth.users where email = 'email@exemplo.com');`
5. Migre os dados: `node scripts/migracao/txt-para-supabase.mjs --copiar-imagens` → leia
   `migracao-saida/relatorio-validacao.md` → rode `migracao-saida/importacao.sql` no SQL Editor → envie
   `migracao-saida/imagens/` para o bucket `produtos` → rode `migracao-saida/validacao-pos-importacao.sql`.
   (Para ensaiar antes no banco local: `cd supabase/tests && npm run test:importacao`.)
6. Ligue o site ao banco (próxima seção). Os TXT continuam intactos e o modo `crm` continua funcionando como
   plano de volta.

## Ligar o site ao banco

O site lê só **duas** variáveis, ambas públicas:

| variável | onde pegar |
|---|---|
| `VITE_SUPABASE_URL` | *Project Settings → Data API → Project URL* (`https://xxxx.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | *Project Settings → API Keys → Publishable key* (`sb_publishable_...`) ou, na aba *Legacy*, a **anon public** |

- **Local:** copie `.env.example` para `.env.local` (ignorado pelo Git), preencha e rode `npm run dev`.
- **Site publicado:** *github.com/Tecno00005/rosner-ecommerce → Settings → Secrets and variables → Actions → aba
  Variables → New repository variable*, uma para cada nome acima. O `.github/workflows/deploy.yml` repassa as duas
  ao `npm run build`. Variables vazias = site publicado no modo demonstração local.

Com o banco ligado, a gestão (`/gestao`) pede e-mail e senha de um administrador; a vitrine lê os produtos ativos
direto do banco (sem "Publicar catálogo") e cada pedido do checkout vira uma venda com baixa de estoque.

## Aviso sobre chaves

- **Chave anon / publishable** (`VITE_SUPABASE_ANON_KEY`): é pública por natureza e pode ir para o frontend.
  Quem protege os dados é a RLS deste SQL, não o segredo da chave.
- **service_role / secret key** (`sb_secret_...`): dá acesso TOTAL e ignora a RLS. **Nunca** coloque no código do
  site, em variável `VITE_*`, no GitHub Actions do front ou em qualquer arquivo do repositório. Use só no
  painel/CLI. Se uma chave secreta for configurada por engano em uma variável `VITE_*`, o build FALHA (nada é
  publicado). Mesmo assim, troque (rotate) essa chave no painel: ela já esteve fora do lugar seguro.
- Senha do banco, tokens da CLI e o `token_acesso.txt` do CRM também não entram no Git (`.env*` já está no
  `.gitignore`; `.env.example` fica sem valores só para documentar os nomes das variáveis).
