# supabase/ — proposta de banco (NADA FOI EXECUTADO)

Esta pasta guarda a **proposta** de migração da persistência (TXT do CRM + localStorage) para o Supabase.
**Nenhum projeto Supabase foi criado, nenhuma chave foi gerada e nenhum SQL rodou.** O site continua
funcionando exatamente como antes (modos `crm` e `local`). Análise completa:
[`docs/AUDITORIA_MIGRACAO_SUPABASE.md`](../docs/AUDITORIA_MIGRACAO_SUPABASE.md).

| arquivo | o que é |
|---|---|
| `migrations/20261206000000_schema_inicial.sql` | tabelas, constraints, índices, gatilhos, `is_admin()`, RLS, bucket `produtos` e RPCs de venda (idempotente, sem DROP/TRUNCATE/DELETE) |
| `../scripts/migracao/txt-para-supabase.mjs` | lê os TXT (somente leitura) e gera CSV/SQL de importação + relatório em `./migracao-saida/` (ignorado pelo Git) |

## Como aplicar no futuro (depois de revisar)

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
6. Só então implemente a fonte `supabase` no site (etapas na seção 9 da auditoria). Os TXT continuam intactos
   e o modo `crm` continua funcionando como plano de volta.

## Aviso sobre chaves

- **Chave anon / publishable** (`VITE_SUPABASE_ANON_KEY`): é pública por natureza e pode ir para o frontend.
  Quem protege os dados é a RLS deste SQL, não o segredo da chave.
- **service_role / secret key**: dá acesso TOTAL e ignora a RLS. **Nunca** coloque no código do site, em
  variável `VITE_*`, no GitHub Actions do front ou em qualquer arquivo do repositório. Use só no painel/CLI.
- Senha do banco, tokens da CLI e o `token_acesso.txt` do CRM também não entram no Git (`.env*` já está no
  `.gitignore`; use `.env.example` sem valores para documentar nomes de variáveis).
