import { useEffect, useState } from 'react'

/**
 * Sincroniza as animações de entrada com a tela de abertura (#splash do index.html):
 * o Hero só "entra" quando o splash começa a sair — assim a animação não acontece escondida.
 */
const hasSplash = (): boolean =>
  typeof document !== 'undefined' &&
  !!document.getElementById('splash') &&
  !document.documentElement.classList.contains('no-splash')

let ready = !hasSplash()
const listeners = new Set<() => void>()

export function markIntroReady(): void {
  if (ready) return
  ready = true
  listeners.forEach((l) => l())
  listeners.clear()
}

export function useIntroReady(): boolean {
  const [isReady, setReady] = useState(ready)
  useEffect(() => {
    if (ready) {
      setReady(true)
      return
    }
    const l = () => setReady(true)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
  return isReady
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

/**
 * Esconde o splash quando a foto do Hero e as fontes estiverem prontas (mín. 1,1 s, máx. 2,6 s).
 * Sem splash (html.no-splash: rota ≠ "/" ou já visto na sessão) libera a intro na hora.
 */
export function hideSplash(): void {
  const el = document.getElementById('splash')
  // Também cobre o fail-safe de CSS do index.html, que já o escondeu se o JS demorou demais.
  if (!el || !hasSplash() || getComputedStyle(el).visibility === 'hidden') {
    el?.remove()
    markIntroReady()
    return
  }
  const started = performance.now()

  const heroReady = new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      const img = document.querySelector<HTMLImageElement>('.hero__img')
      if (!img || img.complete) return resolve()
      img.addEventListener('load', () => resolve(), { once: true })
      img.addEventListener('error', () => resolve(), { once: true })
    })
  })
  const fontsReady = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready ?? Promise.resolve()

  Promise.race([Promise.all([heroReady, fontsReady]), wait(2600)]).then(async () => {
    await wait(Math.max(0, 1100 - (performance.now() - started)))
    el.classList.add('is-hidden')
    markIntroReady()
    try {
      sessionStorage.setItem('rosner:splash', '1')
    } catch {
      /* noop */
    }
    window.setTimeout(() => el.remove(), 800)
  })
}
