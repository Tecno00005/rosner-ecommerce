import { AnimatePresence, motion, useAnimate } from 'framer-motion'
import { Heart, Menu, Search, ShoppingBag } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { NAV_ITEMS, type NavItem } from '@/config/site'
import { useCartState } from '@/context/CartContext'
import { useFavorites } from '@/context/FavoritesContext'
import { useCartBump } from '@/context/FlyToCartContext'
import { useUI } from '@/context/UIContext'
import { useScrolled } from '@/hooks/useScrolled'
import { cx } from '@/utils/format'
import Logo from '@/components/ui/Logo'
import SearchBox from './SearchBox'

const ICON = { size: 20, strokeWidth: 1.5 } as const

function Badge({ value, soft }: { value: number; soft?: boolean }) {
  return (
    <AnimatePresence mode="popLayout">
      {value > 0 && (
        <motion.span
          key={value}
          className={cx('hdr__badge', soft && 'hdr__badge--soft')}
          initial={{ scale: 0.3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.3, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 20 }}
        >
          {value}
        </motion.span>
      )}
    </AnimatePresence>
  )
}

/** Ícone da sacola que dá um "pulso" quando um produto pousa nela. */
function CartIcon() {
  const bump = useCartBump()
  const [scope, animate] = useAnimate<HTMLSpanElement>()
  useEffect(() => {
    if (bump > 0 && scope.current) {
      animate(scope.current, { scale: [1, 1.3, 0.92, 1], rotate: [0, -10, 6, 0] }, { duration: 0.55 })
    }
  }, [bump, animate, scope])
  return (
    <span ref={scope} className="hdr__cart-icon">
      <ShoppingBag {...ICON} aria-hidden />
    </span>
  )
}

export default function Header() {
  const scrolled = useScrolled(24)
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const { count } = useCartState()
  const { count: favCount } = useFavorites()
  const { openCart, openMenu, openSearch } = useUI()

  const isHome = pathname === '/'
  const activeCategory = pathname === '/loja' ? params.get('categoria') : null
  const isActive = (item: NavItem): boolean =>
    item.category ? activeCategory === item.category : pathname === item.to

  return (
    <header className={cx('hdr', scrolled && 'hdr--scrolled', !isHome && 'hdr--inner')}>
      <div className="hdr__inner">
        <button type="button" className="hdr__icon hdr__menu" onClick={openMenu} aria-label="Abrir menu">
          <Menu size={22} strokeWidth={1.5} aria-hidden />
        </button>

        <div className="hdr__logo">
          <Logo variant="header" priority />
        </div>

        <nav className="hdr__nav" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item)
            return (
              <Link
                key={item.label}
                to={item.to}
                className={cx('hdr__link', active && 'is-active')}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="hdr-active"
                    className="hdr__indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    aria-hidden
                  />
                )}
              </Link>
            )
          })}
        </nav>

        <div className="hdr__actions">
          <div className="hdr__search-inline">
            <SearchBox variant="inline" />
          </div>
          <button type="button" className="hdr__icon hdr__search-btn" onClick={openSearch} aria-label="Pesquisar">
            <Search {...ICON} aria-hidden />
          </button>
          <Link to="/favoritos" className="hdr__icon hdr__fav" aria-label={`Favoritos (${favCount})`}>
            <Heart {...ICON} aria-hidden />
            <Badge value={favCount} soft />
          </Link>
          <button
            type="button"
            className="hdr__icon hdr__cart"
            onClick={openCart}
            data-cart-target
            aria-label={`Abrir sacola (${count} ${count === 1 ? 'item' : 'itens'})`}
          >
            <CartIcon />
            <Badge value={count} />
          </button>
        </div>
      </div>
    </header>
  )
}
