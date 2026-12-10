import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Fontes locais (só os pesos realmente usados — menos arquivos para baixar)
import '@fontsource-variable/inter'
import '@fontsource/cormorant-garamond/500.css'
import '@fontsource/cormorant-garamond/500-italic.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800.css'
import '@fontsource/barlow-condensed/800-italic.css'

import '@/styles/index.css'
import { iniciarCatalogo } from '@/catalog/loader'
import { hideSplash } from '@/utils/intro'
import App from './App'

// Chunk que não carrega (ex.: novo deploy trocou os arquivos com o site aberto): recarrega a página
// UMA vez por sessão. Se falhar de novo, o erro segue para o RouteErrorBoundary (sem loop de reload).
// Só vale depois de a página ficar visível/ociosa por um tempo: o pré-carregamento em segundo plano
// (idle prefetch) não deve derrubar quem está navegando se a rede oscilar.
const appStartedAt = performance.now()
window.addEventListener('vite:preloadError', () => {
  if (performance.now() - appStartedAt < 6000) return // prefetch ocioso começa ~2,5–4 s após o load
  try {
    if (sessionStorage.getItem('rosner:chunk-reload')) return
    sessionStorage.setItem('rosner:chunk-reload', '1')
    window.setTimeout(() => sessionStorage.removeItem('rosner:chunk-reload'), 15000)
  } catch {
    return // sem sessionStorage não há como evitar loop: deixa o boundary tratar
  }
  window.location.reload()
})

// Catálogo da vitrine (banco na nuvem / CRM / publicado): carrega em segundo plano, sem bloquear o
// 1º render. Na loja real o store nasce com o cache da nuvem ou vazio (nunca com produtos de exemplo).
iniciarCatalogo()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

requestAnimationFrame(() => hideSplash())
