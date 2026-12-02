import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useUI } from '@/context/UIContext'
import { useEscape } from '@/hooks/useEscape'
import { EASE_OUT } from '@/components/ui/Reveal'
import SearchBox from './SearchBox'

/** Busca em tela cheia (tablet e celular, onde o campo do header fica recolhido). */
export default function SearchOverlay() {
  const { searchOpen, closeSearch } = useUI()
  useEscape(searchOpen, closeSearch)

  return (
    <AnimatePresence>
      {searchOpen && (
        <>
          <motion.div
            key="backdrop"
            className="backdrop backdrop--strong"
            onClick={closeSearch}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          />
          <motion.div
            key="panel"
            className="sover"
            role="dialog"
            aria-modal="true"
            aria-label="Pesquisar"
            initial={{ y: '-100%' }}
            animate={{ y: 0 }}
            exit={{ y: '-100%' }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
          >
            <div className="sover__inner">
              <div className="sover__bar">
                <span className="eyebrow">
                  <span className="eyebrow__line" aria-hidden />
                  Pesquisar
                </span>
                <button type="button" className="hdr__icon" onClick={closeSearch} aria-label="Fechar pesquisa">
                  <X size={22} aria-hidden />
                </button>
              </div>
              <SearchBox variant="overlay" autoFocus onDone={closeSearch} />
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
