// Suíte: SQL de correção do catálogo (../correcoes/20261209_corrige_catalogo.sql) sobre uma cópia
// dos 6 produtos reais (ids, listas com erro de digitação e caminhos das fotos). Banco em memória.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const SQL = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'correcoes', '20261209_corrige_catalogo.sql'), 'utf8')

export default async function ({ db, check }) {
  const q = async (s, p) => (await db.query(s, p)).rows
  if (!(await q('select 1 from public.categorias')).length) {
    await db.exec(`insert into public.categorias (slug, nome, ordem) values ('roupas','Roupas',1);`)
  }
  const cat = (await q(`select id from public.categorias order by id limit 1`))[0].id
  const P = [
    [3, 'Camiseta Zara', 'Zara', 3, ['G e M'], ['Preta', 'azul claro e branca'], ['3/3_mxez4bd2moqm.jpg', '3/3_mxez4chdg0jv.jpg', '3/3_mxez4d15phqx.jpg']],
    [4, 'Camiseta Quiksilver', 'Quiksilver', 4, ['G e M'], ['Preta', 'branca', 'marrom e cinza'], ['4/4_mxezb80bivoe.jpg', '4/4_mxezb8tg5tv0.jpg', '4/4_mxezb9ltvyyw.jpg', '4/4_mxezba5jawjl.jpg', '4/4_mxezbauh3js4.jpg']],
    [5, 'Camiseta Tommy Hilfiger', 'ROSNER', 2, ['G'], ['Preto e marrom'], ['5/5_mxf08912e9jm.jpg', '5/5_mxf089sfyc9f.jpg']],
    [6, 'Camiseta Polo Ralph Lauren', 'ROSNER', 1, ['GG'], ['Preto'], ['6/6_mxf1s1r0c0xg.jpg']],
    [7, 'Camiseta Aramis', 'ROSNER', 6, ['G e GG'], ['Preto', 'branco e azul marinho'], ['7/7_mxg8b1scewbk.jpg', '7/7_mxg8b2hr635k.jpg', '7/7_mxg8b30ino1b.jpg']],
    [8, 'Camiseta Polo Nike', 'ROSNER', 2, ['M e G'], ['Vermelho e verde'], ['8/8_mxg8ea5yogoa.jpg', '8/8_mxg8eaqv1zkj.jpg']],
  ]
  for (const [id, nome, marca, est, tam, cores, imgs] of P) {
    await db.query(`insert into public.produtos (id, nome, categoria_id, preco, estoque, tamanhos, cores, marca) values ($1::bigint,$2,$3,100,$4,$5,$6,$7)`, [id, nome, cat, est, tam, cores, marca])
    let o = 0
    for (const c of imgs) await db.query(`insert into public.produto_imagens (produto_id, caminho, ordem) values ($1::bigint,$2,$3)`, [id, c, o++])
  }
  const antes = await q(`select id, estoque from public.produtos where id between 3 and 8 order by id`)

  let erro = null
  try { await db.exec(SQL) } catch (e) { erro = e.message }
  check('SQL de correção roda sem erro', !erro, erro)

  const depois = await q(`select id, marca, estoque, tamanhos, cores from public.produtos where id between 3 and 8 order by id`)
  check('totais de estoque preservados', JSON.stringify(depois.map((r) => r.estoque)) === JSON.stringify(antes.map((r) => r.estoque)),
    JSON.stringify(depois.map((r) => r.estoque)))
  check('marcas corrigidas', JSON.stringify(depois.map((r) => r.marca)) === JSON.stringify(['Zara', 'Quiksilver', 'Tommy Hilfiger', 'Polo Ralph Lauren', 'Aramis', 'Nike']),
    JSON.stringify(depois.map((r) => r.marca)))
  check('"G e M" virou M | G', JSON.stringify(depois[0].tamanhos) === '["M","G"]', JSON.stringify(depois[0].tamanhos))
  check('cores separadas (Zara)', JSON.stringify(depois[0].cores) === '["Preta","Azul claro","Branca"]', JSON.stringify(depois[0].cores))
  check('Aramis G | GG', JSON.stringify(depois[4].tamanhos) === '["G","GG"]', JSON.stringify(depois[4].tamanhos))
  const semCor = await q(`select caminho from public.produto_imagens where produto_id between 3 and 8 and cor_id is null`)
  check('todas as 16 fotos ligadas a uma cor', semCor.length === 0, JSON.stringify(semCor))
  const branca4 = await q(`select count(*)::int n from public.produto_imagens i join public.produto_cores c on c.id = i.cor_id where c.produto_id = 4 and c.nome = 'Branca'`)
  check('Quiksilver Branca tem frente e costas', branca4[0].n === 2)
  const grade = (await q(`select grade from public.vw_produtos where id = 3`))[0].grade
  check('vw_produtos.grade da Zara com 3 cores e fotos', grade?.length === 3 && grade[1].nome === 'Azul claro' && grade[1].imagens.length === 1, JSON.stringify(grade))

  const nCores = (await q(`select count(*)::int n from public.produto_cores`))[0].n
  try { await db.exec(SQL) } catch (e) { erro = e.message }
  check('rodar de novo não duplica nem dá erro', !erro && (await q(`select count(*)::int n from public.produto_cores`))[0].n === nCores, erro)
}
