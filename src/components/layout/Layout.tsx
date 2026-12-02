import { motion } from 'framer-motion'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import CartDrawer from '@/components/CartDrawer'
import ToastNotifications from '@/components/ToastNotifications'
import Footer from './Footer'
import Header from './Header'
import MobileMenu from './MobileMenu'
import SearchOverlay from './SearchOverlay'

/** Filete dourado que atravessa o topo a cada troca de página. */
function RouteProgress() {
  const { pathname } = useLocation()
  const prev = useRef(pathname)
  const [navs, setNavs] = useState(0)
  useEffect(() => {
    if (prev.current !== pathname) {
      prev.current = pathname
      setNavs((n) => n + 1)
    }
  }, [pathname])
  if (!navs) return null
  return (
    <motion.span
      key={navs}
      className="route-progress"
      aria-hidden
      initial={{ scaleX: 0, opacity: 1 }}
      animate={{ scaleX: 1, opacity: [1, 1, 0] }}
      transition={{ duration: 0.9, ease: [0.22, 0.8, 0.24, 1], times: [0, 0.7, 1] }}
    />
  )
}

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#main" className="skip-link">
        Pular para o conteúdo
      </a>
      <RouteProgress />
      <Header />
      <MobileMenu />
      <SearchOverlay />
      {/* tabIndex -1: recebe foco do skip link e da troca de rota (App.tsx), sem entrar na ordem do Tab. */}
      <main id="main" className="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
      <CartDrawer />
      <ToastNotifications />
    </>
  )
}
