import { useEffect } from 'react'

/** Executa `handler` ao pressionar Esc enquanto `active` for verdadeiro. */
export function useEscape(active: boolean, handler: () => void): void {
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handler()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, handler])
}
