import { copyFileSync, existsSync, renameSync, writeFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { chaveSecreta } from './src/gestao/data/chaveSupabase'

/**
 * Toda variável VITE_* é copiada para o JavaScript publicado. Se alguma contiver uma chave SECRETA
 * do Supabase (sb_secret_... / service_role), o build FALHA aqui — antes de a chave ir para o site
 * (o deploy não roda). A mensagem nunca imprime a chave.
 */
function barrarChaveSecreta(mode: string): void {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const suspeitas = Object.keys(env).filter((nome) => chaveSecreta(env[nome] ?? ''))
  if (suspeitas.length) {
    throw new Error(
      `[ROSNER] ${suspeitas.join(', ')} contém uma chave SECRETA do Supabase (service_role / sb_secret_). ` +
        'Ela iria para o JavaScript público do site, então o build foi interrompido. Use a chave pública ' +
        '(Publishable key ou "anon public") e TROQUE (rotate) a chave secreta no painel do Supabase.',
    )
  }
}

/** Caminho da loja no domínio. O domínio pode receber outros projetos em outros caminhos. */
const BASE = '/rosner/'

/**
 * O build vai para dist/rosner/ e a raiz de dist/ recebe os arquivos que o GitHub Pages usa para o
 * domínio inteiro:
 * - 404.html: cópia do app. O Pages não reescreve rotas, então um acesso direto a /rosner/loja cai
 *   no 404.html, o app abre e o React Router resolve a rota. Caminhos fora de /rosner/ são
 *   levados para dentro da loja pelo script do index.html (ex.: /loja vira /rosner/loja).
 * - index.html: a raiz do domínio redireciona para a loja.
 * - CNAME: o domínio próprio.
 */
function paginasDaRaiz(): Plugin {
  let outDir = 'dist'
  return {
    name: 'rosner-paginas-da-raiz',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const raiz = resolve(outDir, '..')
      const index = resolve(outDir, 'index.html')
      if (!existsSync(index)) return
      copyFileSync(index, resolve(outDir, '404.html'))
      copyFileSync(index, resolve(raiz, '404.html'))
      const cname = resolve(outDir, 'CNAME')
      if (existsSync(cname)) renameSync(cname, resolve(raiz, 'CNAME'))
      writeFileSync(
        resolve(raiz, 'index.html'),
        '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>ROSNER</title>' +
          `<meta http-equiv="refresh" content="0; url=${BASE}"><link rel="canonical" href="${BASE}">` +
          `<script>location.replace('${BASE}' + location.search + location.hash)</script></head>` +
          `<body><a href="${BASE}">ROSNER Moda Masculina</a></body></html>
`,
      )
    },
  }
}

export default defineConfig(({ mode }) => {
  barrarChaveSecreta(mode)
  return {
    // Publicação em https://lojaregistrada.com.br/rosner/ (GitHub Pages); gestão em /rosner/gestao
    base: BASE,
    plugins: [react(), paginasDaRaiz()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      host: true,
    },
    build: {
      // dist/ é a raiz do domínio; a loja fica em dist/rosner/ (ver paginasDaRaiz)
      outDir: 'dist/rosner',
      emptyOutDir: true,
      // React + Framer Motion + Router somam ~540 kB (≈170 kB gzip): esperado para esta vitrine.
      chunkSizeWarningLimit: 700,
    },
  }
})
