import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'

interface UIContextValue {
  cartOpen: boolean
  menuOpen: boolean
  searchOpen: boolean
  openCart: () => void
  closeCart: () => void
  openMenu: () => void
  closeMenu: () => void
  openSearch: () => void
  closeSearch: () => void
}

const UIContext = createContext<UIContextValue | null>(null)

export function UIProvider({ children }: { children: ReactNode }) {
  const [cartOpen, setCartOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const { pathname } = useLocation()

  // Fecha painéis ao trocar de página.
  useEffect(() => {
    setCartOpen(false)
    setMenuOpen(false)
    setSearchOpen(false)
  }, [pathname])

  // Trava a rolagem do corpo enquanto algum painel estiver aberto.
  useEffect(() => {
    const locked = cartOpen || menuOpen || searchOpen
    document.documentElement.classList.toggle('is-locked', locked)
    return () => document.documentElement.classList.remove('is-locked')
  }, [cartOpen, menuOpen, searchOpen])

  const openCart = useCallback(() => {
    setMenuOpen(false)
    setSearchOpen(false)
    setCartOpen(true)
  }, [])
  const closeCart = useCallback(() => setCartOpen(false), [])
  const openMenu = useCallback(() => setMenuOpen(true), [])
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const openSearch = useCallback(() => setSearchOpen(true), [])
  const closeSearch = useCallback(() => setSearchOpen(false), [])

  const value = useMemo(
    () => ({
      cartOpen,
      menuOpen,
      searchOpen,
      openCart,
      closeCart,
      openMenu,
      closeMenu,
      openSearch,
      closeSearch,
    }),
    [cartOpen, menuOpen, searchOpen, openCart, closeCart, openMenu, closeMenu, openSearch, closeSearch],
  )

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>
}

export function useUI(): UIContextValue {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI deve ser usado dentro de <UIProvider>')
  return ctx
}
