// Banco de testes local: aplica as migrações de ../migrations num PostgreSQL em memória (PGlite), com um
// "stub" do ambiente que o Supabase oferece (papéis anon/authenticated, auth.uid(), storage), e roda as
// suítes de segurança/integridade. NADA aqui fala com um banco real nem com a internet.
//
// Uso: node run.mjs <suite.mjs> [<outra-suite.mjs> ...]
// Cada suíte roda num banco novo, com as migrações aplicadas duas vezes (prova de idempotência).
import { PGlite } from '@electric-sql/pglite'
import { unaccent } from '@electric-sql/pglite/contrib/unaccent'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const PASTA_MIGRACOES = path.join(AQUI, '..', 'migrations')

// Migrações em ordem de nome de arquivo (o prefixo AAAAMMDDhhmmss garante a ordem cronológica).
const migracoes = fs
  .readdirSync(PASTA_MIGRACOES)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => path.join(PASTA_MIGRACOES, f))

const suites = process.argv.slice(2)
if (!suites.length) {
  console.log('Uso: node run.mjs <suite.mjs> [<outra-suite.mjs> ...]')
  process.exit(2)
}
if (!migracoes.length) {
  console.log(`Nenhuma migração .sql encontrada em ${path.relative(process.cwd(), PASTA_MIGRACOES) || '.'}`)
  process.exit(1)
}

const ADMIN = '00000000-0000-0000-0000-00000000000a'
const USER = '00000000-0000-0000-0000-00000000000b'

/** Cria um banco novo com o stub do Supabase e as migrações aplicadas duas vezes. */
async function novoBanco() {
  const db = new PGlite({ extensions: { unaccent, pgcrypto } })
  await db.exec('create extension if not exists pgcrypto;')
  await db.exec(fs.readFileSync(path.join(AQUI, 'stub_supabase.sql'), 'utf8'))
  // Cada migração roda duas vezes seguidas (prova de idempotência), na ordem do nome do arquivo.
  // Não se reaplica uma migração ANTIGA depois de uma nova (no Supabase cada uma roda uma vez, em ordem).
  for (const m of migracoes) {
    for (const passada of [1, 2]) {
      try {
        await db.exec(fs.readFileSync(m, 'utf8'))
      } catch (e) {
        throw new Error(`MIGRAÇÃO FALHOU (passada ${passada}) ${path.basename(m)}: ${e.message}`)
      }
    }
  }
  console.log('  migrações aplicadas (cada uma 2x: idempotência)')
  await db.exec(`insert into auth.users (id, email) values ('${ADMIN}', 'admin@example.test'), ('${USER}', 'user@example.test');`)
  await db.exec(`update public.perfis set admin = true where id = '${ADMIN}';`)
  return db
}

let totalOk = 0
let totalFalhas = 0

for (const suite of suites) {
  console.log(`\n== ${suite}`)
  console.log(`  migrações: ${migracoes.map((m) => path.basename(m)).join(', ')}`)
  let ok = 0
  let falhas = 0
  const resultados = []
  const check = (nome, cond, extra = '') => {
    if (cond) ok++
    else falhas++
    resultados.push(`${cond ? 'PASS' : 'FAIL'}  ${nome}${extra ? '  -- ' + extra : ''}`)
  }
  // Observação informativa: não conta como teste (nem passa, nem falha).
  const info = (texto) => resultados.push(`INFO  ${texto}`)

  let db
  try {
    db = await novoBanco()
  } catch (e) {
    console.log(`  ${e.message}`)
    process.exit(1)
  }

  /** Roda o SQL numa transação como um papel da API (anon/authenticated). Retorna { rows, error }. */
  async function as(role, sub, sql, params = []) {
    try {
      let out
      await db.transaction(async (tx) => {
        await tx.query(`select set_config('role', $1, true)`, [role])
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { sub, role } : { role })])
        out = await tx.query(sql, params)
      })
      return { rows: out.rows, error: null }
    } catch (e) {
      return { rows: null, error: e }
    }
  }
  const anon = (sql, p) => as('anon', null, sql, p)
  const admin = (sql, p) => as('authenticated', ADMIN, sql, p)
  const user = (sql, p) => as('authenticated', USER, sql, p)

  const mod = await import(pathToFileURL(path.resolve(AQUI, suite)).href)
  const pulou = await mod.default({ db, as, anon, admin, user, check, info, ADMIN, USER })
  await db.close()

  if (pulou === 'pulado') {
    console.log(resultados.join('\n'))
    console.log('  (suíte pulada)')
    continue
  }
  console.log(resultados.join('\n'))
  console.log(`\n  ${ok} passed, ${falhas} failed`)
  totalOk += ok
  totalFalhas += falhas
}

if (suites.length > 1) console.log(`\nTOTAL: ${totalOk} passed, ${totalFalhas} failed`)
process.exit(totalFalhas ? 1 : 0)
