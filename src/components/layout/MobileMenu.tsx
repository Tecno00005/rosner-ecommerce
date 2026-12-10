import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Heart, ShoppingBag, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { NAV_ITEMS, SITE } from '@/config/site'
import { useCartState } from '@/context/CartContext'
import { useFavorites } from '@/context/FavoritesContext'
import { useUI } from '@/context/UIContext'
import { useEscape } from '@/hooks/useEscape'
import { pad } from '@/utils/format'
import Logo from '@/components/ui/Logo'
import { EASE_OUT } from '@/components/ui/Reveal'
import { InstagramIcon, WhatsAppIcon } from '@/components/ui/SocialIcons'

export default function MobileMenu() {
  const { menuOpen, closeMenu, openCart } = useUI()
  const { count } = useCartState()
  const { count: favCount } = useFavorites()
  useEscape(menuOpen, closeMenu)

  return (
    <AnimatePresence>
      {menuOpen && (
        <>
          <motion.div
            key="backdrop"
            className="backdrop"
            onClick={closeMenu}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          />
          <motion.aside
            key="panel"
            className="mmenu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu de navegação"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
          >
            <div className="mmenu__head">
              <Logo variant="compact" />
              <button type="button" className="hdr__icon" onClick={closeMenu} aria-label="Fechar menu">
                <X size={22} aria-hidden />
              </button>
            </div>

            <nav className="mmenu__nav" aria-label="Menu principal">
              {NAV_ITEMS.map((item, i) => (
                <motion.div
                  key={item.label}
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.15 + i * 0.05, duration: 0.5, ease: EASE_OUT }}
                >
                  <Link to={item.to} className="mmenu__link" onClick={closeMenu}>
                    <span className="mmenu__num">{pad(i + 1)}</span>
                    <span className="mmenu__label">{item.label}</span>
                    <ArrowRight size={18} aria-hidden />
                  </Link>
                </motion.div>
              ))}
              <motion.div
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.15 + NAV_ITEMS.length * 0.05, duration: 0.5, ease: EASE_OUT }}
              >
                <Link to="/loja?categoria=bones" className="mmenu__link mmenu__link--sub" onClick={closeMenu}>
                  <span className="mmenu__num">{pad(NAV_ITEMS.length + 1)}</span>
                  <span className="mmenu__label">Bonés</span>
                  <ArrowRight size={18} aria-hidden />
                </Link>
              </motion.div>
            </nav>

            <div className="mmenu__shortcuts">
              <Link to="/favoritos" className="mmenu__chip" onClick={closeMenu}>
                <Heart size={16} aria-hidden /> Favoritos{favCount > 0 && <b>{favCount}</b>}
              </Link>
              <button type="button" className="mmenu__chip" onClick={openCart}>
                <ShoppingBag size={16} aria-hidden /> Sacola{count > 0 && <b>{count}</b>}
              </button>
            </div>

            <div className="mmenu__foot">
              <div className="mmenu__social">
                <a
                  href={SITE.social.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Instagram ${SITE.social.instagram} (abre em nova aba)`}
                >
                  <InstagramIcon size={18} />
                </a>
                <a
                  href={`https://wa.me/${SITE.social.whatsappDigits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`WhatsApp ${SITE.social.whatsapp} (abre em nova aba)`}
                >
                  <WhatsAppIcon size={18} />
                </a>
              </div>
              <p className="mmenu__slogan">{SITE.slogan}</p>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
