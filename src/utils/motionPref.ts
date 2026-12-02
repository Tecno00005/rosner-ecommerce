/**
 * Preferência de movimento.
 *
 * Por padrão o site RESPEITA "reduzir movimento" do sistema operacional (acessibilidade).
 * Para apresentações em computadores com animações desligadas no Windows/macOS, abra o site
 * com `?motion=full` (vale para a sessão do navegador). `?motion=auto` volta ao padrão.
 */
export const forceFullMotion: boolean = (() => {
  try {
    const p = new URLSearchParams(window.location.search).get('motion')
    if (p === 'full') sessionStorage.setItem('rosner:motion', 'full')
    if (p === 'auto') sessionStorage.removeItem('rosner:motion')
    return sessionStorage.getItem('rosner:motion') === 'full'
  } catch {
    return false
  }
})()

if (forceFullMotion) document.documentElement.classList.add('force-motion')
