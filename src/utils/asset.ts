/**
 * Resolve o caminho de um arquivo de `public/` respeitando o `base` do Vite
 * (em produção: /rosner/ em lojaregistrada.com.br). Use para qualquer URL de asset escrita em código.
 */
export const BASE_URL = import.meta.env.BASE_URL

export function asset(path: string): string {
  return BASE_URL + path.replace(/^\/+/, '')
}

/** `basename` do React Router: o base do Vite sem a barra final ('' em desenvolvimento na raiz). */
export const ROUTER_BASENAME = BASE_URL.replace(/\/+$/, '')
