// Suíte opcional: aplica a importação gerada por scripts/migracao/txt-para-supabase.mjs (pasta migracao-saida/ na
// raiz do site, ignorada pelo Git porque contém clientes e vendas) e roda a conferência pós-importação.
// Sem a pasta, a suíte é pulada com um aviso.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PASTA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'migracao-saida')
const IMPORTACAO = path.join(PASTA, 'importacao.sql')
const VALIDACAO = path.join(PASTA, 'validacao-pos-importacao.sql')

export default async function ({ db, check, info }) {
  if (!fs.existsSync(IMPORTACAO) || !fs.existsSync(VALIDACAO)) {
    info('migracao-saida/ não encontrada (gere com: node scripts/migracao/txt-para-supabase.mjs) — teste de importação pulado')
    return 'pulado'
  }

  // Duas passadas: a importação precisa ser idempotente.
  for (const passada of [1, 2]) {
    try {
      await db.exec(fs.readFileSync(IMPORTACAO, 'utf8'))
      check(`import applies (pass ${passada})`, true)
    } catch (e) {
      check(`import applies (pass ${passada})`, false, e.message)
    }
  }

  // A conferência é um único SELECT (union all) com uma coluna "ok" por verificação.
  const v = await db.query(fs.readFileSync(VALIDACAO, 'utf8').split(';')[0])
  const ruins = v.rows.filter((r) => !r.ok)
  check('post-import validation all ok', ruins.length === 0, JSON.stringify(ruins))

  // As sequências precisam continuar depois dos ids importados (nada de colisão no próximo cadastro).
  const cat = (await db.query(`select id from public.categorias order by ordem, id limit 1`)).rows[0]?.id
  if (cat == null) {
    check('import created categories', false)
    return
  }
  const maxProd = (await db.query(`select coalesce(max(id), 0)::int n from public.produtos`)).rows[0].n
  const r = await db.query(`insert into public.produtos (nome, categoria_id, preco) values ('x', $1, 1) returning id`, [cat])
  check('next product id after import works', r.rows[0].id > maxProd, `${r.rows[0].id} (maior importado: ${maxProd})`)
  const maxSub = (await db.query(`select coalesce(max(id), 0)::int n from public.subcategorias`)).rows[0].n
  const r2 = await db.query(
    `insert into public.subcategorias (categoria_id, nome) values ($1, 'Subcategoria de teste') returning id`,
    [cat],
  )
  check('next subcategory id after import works', r2.rows[0].id > maxSub, `${r2.rows[0].id} (maior importado: ${maxSub})`)
}
