import { copyFileSync, existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * GitHub Pages não reescreve rotas: um acesso direto a /rosner-ecommerce/loja devolve 404.
 * Servir o próprio index.html como 404.html faz o app abrir e o React Router resolver a rota
 * (as URLs dos assets já são absolutas com o `base`, então funcionam em qualquer profundidade).
 */
function spaFallback(): Plugin {
  let outDir = 'dist'
  return {
    name: 'rosner-spa-fallback-404',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const index = resolve(outDir, 'index.html')
      if (existsSync(index)) copyFileSync(index, resolve(outDir, '404.html'))
    },
  }
}

export default defineConfig({
  // Publicação em https://tecno00005.github.io/rosner-ecommerce/
  base: '/rosner-ecommerce/',
  plugins: [react(), spaFallback()],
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
    // React + Framer Motion + Router somam ~540 kB (≈170 kB gzip): esperado para esta vitrine.
    chunkSizeWarningLimit: 700,
  },
})
