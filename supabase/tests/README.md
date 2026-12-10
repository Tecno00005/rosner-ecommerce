# supabase/tests — banco de testes local (PGlite)

Repete as verificações de segurança e integridade do esquema **sem tocar em nenhum banco real**: as migrações de
`../migrations` rodam num PostgreSQL em memória ([PGlite](https://pglite.dev)), com um stub do que o Supabase já
oferece (`stub_supabase.sql`: papéis `anon`/`authenticated`, `auth.uid()`, tabelas de `storage`). Rode a cada mudança
no SQL.

Esta pasta tem o próprio `package.json` e **não faz parte do build do site** (o `tsconfig.json` da raiz só inclui
`src` e `vite.config.ts`, e o Vite só segue os imports do app).

## Como rodar

```bash
cd supabase/tests
npm install
npm test                 # suíte principal (tests.mjs)
npm run test:importacao  # opcional: aplica migracao-saida/importacao.sql e a conferência pós-importação
npm run test:tudo        # as duas
```

| arquivo | o que é |
|---|---|
| `run.mjs` | cria um banco novo por suíte, aplica **todas** as migrações em ordem de nome **duas vezes** (prova de idempotência) e imprime PASS/FAIL |
| `stub_supabase.sql` | emulação mínima do ambiente Supabase — **só para este teste**, nunca rode num projeto real |
| `tests.mjs` | RLS e grants (anon, usuário comum, admin), checkout do site (`registrar_pedido_site`: preço e frete do banco, idempotência, estoque), `registrar_venda`/`cancelar_venda`, integridade (FK, ids nunca reutilizados), imagens/storage e configurações |
| `pedido_whatsapp_test.mjs` | pedido da vitrine com forma de pagamento (pix, credito, debito, dinheiro; outro valor vira `outro`) e recebimento (retirada = frete 0; entrega = regra de R$ 599). `npm run test:whatsapp` roda só ela |
| `import_test.mjs` | opcional; usa `../../migracao-saida/` (gerada por `scripts/migracao/txt-para-supabase.mjs` e ignorada pelo Git). Sem a pasta, é pulado com um aviso |

Resultado esperado de `npm test`: **53 passed, 0 failed**. A linha `INFO` sobre categorias é só uma observação: as
migrações não semeiam categorias (elas vêm da importação), então a suíte cria as 6 categorias da loja para testar.
