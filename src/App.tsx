import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { BrowserRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import Layout from '@/components/layout/Layout'
import RouteErrorBoundary from '@/components/RouteErrorBoundary'
import { EASE_OUT } from '@/components/ui/Reveal'
import { CartProvider } from '@/context/CartContext'
import { CouponProvider } from '@/context/CouponContext'
import { FavoritesProvider } from '@/context/FavoritesContext'
import { FlyToCartProvider } from '@/context/FlyToCartContext'
import { ToastProvider } from '@/context/ToastContext'
import { UIProvider } from '@/context/UIContext'
import HomePage from '@/pages/HomePage'
import { ROUTER_BASENAME } from '@/utils/asset'
import { forceFullMotion } from '@/utils/motionPref'

// Code-splitting: a home carrega primeiro; as demais páginas vêm em chunks separados.
const loadShop = () => import('@/pages/ShopPage')
const loadProduct = () => import('@/pages/ProductPage')
const loadFavorites = () => import('@/pages/FavoritesPage')
const loadCheckout = () => import('@/pages/CheckoutPage')
const loadOrder = () => import('@/pages/OrderPage')
const loadNotFound = () => import('@/pages/NotFoundPage')
const loadInstitutional = () => import('@/pages/InstitutionalPage')

/** Uma nova tentativa antes de desistir (oscilação de rede); se falhar de novo, o RouteErrorBoundary assume. */
const withRetry =
  <T,>(load: () => Promise<T>) =>
  () =>
    load().catch(() => load())

const ShopPage = lazy(withRetry(loadShop))
const ProductPage = lazy(withRetry(loadProduct))
const FavoritesPage = lazy(withRetry(loadFavorites))
const CheckoutPage = lazy(withRetry(loadCheckout))
const OrderPage = lazy(withRetry(loadOrder))
const NotFoundPage = lazy(withRetry(loadNotFound))
const InstitutionalPage = lazy(withRetry(loadInstitutional))
// Gestão (Área do Cliente): chunk próprio, fora do PREFETCH — visitantes da loja não baixam a gestão.
const GestaoApp = lazy(withRetry(() => import('@/pages/gestao/GestaoApp')))

const PREFETCH = [loadShop, loadProduct, loadCheckout, loadFavorites, loadOrder, loadInstitutional, loadNotFound]

/** Pré-carrega as páginas quando o navegador estiver ocioso: navegação instantânea depois. */
function usePrefetchRoutes() {
  useEffect(() => {
    // Falha no pré-carregamento é silenciosa: a rota tenta de novo ao ser aberta.
    const run = () => PREFETCH.forEach((l) => void l().catch(() => {}))
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 4000 })
    else window.setTimeout(run, 2500)
  }, [])
}

function PageFallback() {
  return (
    <div className="page-fallback" role="status" aria-label="Carregando">
      <span className="page-fallback__ring" aria-hidden />
    </div>
  )
}

const scrollToTop = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })

/**
 * Transição entre páginas: a página atual sai (rápido), a rolagem volta ao topo e a nova entra.
 * `Routes location` congela a rota que está saindo — ela não re-renderiza com a URL nova.
 */
function AnimatedRoutes() {
  const location = useLocation()
  const navType = useNavigationType()
  usePrefetchRoutes()

  // Só o contêiner da PRIMEIRA rota nasce sem entrada (o splash/carregamento já faz esse papel).
  // Não usar `initial={false}` no AnimatePresence: ele vai pelo PresenceContext e bloqueia a
  // entrada de TODOS os motion descendentes (foto do Hero, hotspots, Reveal, grids) no 1º carregamento.
  const firstRoute = useRef(true)
  useEffect(() => {
    firstRoute.current = false
  }, [])

  // Mesma página, só a query mudou por um link/busca (PUSH, ex.: /loja?categoria=…): volta ao topo.
  // REPLACE (filtros da loja) e POP (voltar/avançar) mantêm a posição.
  const prevPathname = useRef(location.pathname)
  useLayoutEffect(() => {
    const samePath = prevPathname.current === location.pathname
    prevPathname.current = location.pathname
    if (samePath && navType === 'PUSH' && !location.hash) scrollToTop()
  }, [location, navType])

  return (
    <AnimatePresence
      mode="wait"
      onExitComplete={() => {
        scrollToTop()
        // Teclado e leitor de tela recomeçam pelo conteúdo da nova página.
        document.getElementById('main')?.focus({ preventScroll: true })
      }}
    >
      <motion.div
        key={location.pathname}
        className="route"
        initial={firstRoute.current ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT } }}
        exit={{ opacity: 0, y: -8, transition: { duration: 0.22, ease: 'easeIn' } }}
      >
        <RouteErrorBoundary>
          <Suspense fallback={<PageFallback />}>
            <Routes location={location}>
              <Route path="/" element={<HomePage />} />
              <Route path="/loja" element={<ShopPage />} />
              <Route path="/produto/:slug" element={<ProductPage />} />
              <Route path="/favoritos" element={<FavoritesPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/pedido/:orderId" element={<OrderPage />} />
              <Route path="/institucional" element={<InstitutionalPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </motion.div>
    </AnimatePresence>
  )
}

/** /gestao e /gestao/… (mas não /gestaoX, que segue para o 404 da loja). */
const isGestaoPath = (pathname: string) => /^\/gestao(\/|$)/.test(pathname)

/**
 * Escolhe a árvore: a gestão tem layout próprio (sem header/footer/splash/RouteProgress da loja)
 * e fica fora do AnimatedRoutes; a vitrine segue exatamente como antes.
 */
function AppTrees() {
  const { pathname } = useLocation()
  const gestao = isGestaoPath(pathname)

  // Ao alternar entre loja e gestão, a nova árvore começa do topo.
  const prevGestao = useRef(gestao)
  useLayoutEffect(() => {
    if (prevGestao.current !== gestao) scrollToTop()
    prevGestao.current = gestao
  }, [gestao])

  if (gestao) {
    return (
      <RouteErrorBoundary>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/gestao/*" element={<GestaoApp />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    )
  }

  return (
    <Layout>
      <AnimatedRoutes />
    </Layout>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion={forceFullMotion ? 'never' : 'user'}>
      <BrowserRouter basename={ROUTER_BASENAME}>
        <ToastProvider>
          <UIProvider>
            <FlyToCartProvider>
              <CartProvider>
                <CouponProvider>
                  <FavoritesProvider>
                    <AppTrees />
                  </FavoritesProvider>
                </CouponProvider>
              </CartProvider>
            </FlyToCartProvider>
          </UIProvider>
        </ToastProvider>
      </BrowserRouter>
    </MotionConfig>
  )
}
