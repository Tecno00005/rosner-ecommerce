import { useReducedMotionConfig } from 'framer-motion'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { cx, pad } from '@/utils/format'

interface InstSection {
  id: string
  index: string
  title: string
  /** Parte do título destacada em dourado (itálico). */
  accent: string
  body: string[]
}

/** Textos ILUSTRATIVOS: a ROSNER aqui é uma loja demonstrativa, sem políticas reais. */
const SECTIONS: InstSection[] = [
  {
    id: 'sobre',
    index: 'Sobre a ROSNER',
    title: 'Sobre a',
    accent: 'ROSNER',
    body: [
      'A ROSNER nasceu da rua: streetwear premium all black, correntes, óculos, relógios e perfumes árabes reunidos com curadoria própria para quem veste atitude todos os dias.',
      'Cada peça é escolhida pelo desenho, pela presença e pela história que carrega — do sneaker que domina a cidade ao detalhe dourado que assina o look.',
    ],
  },
  {
    id: 'trocas',
    index: 'Trocas e devoluções',
    title: 'Trocas e',
    accent: 'devoluções',
    body: [
      'Em uma operação real, este espaço explicaria prazos de troca, condições das peças (sem uso, com etiqueta e embalagem original) e como solicitar a devolução pelo atendimento.',
      'Como esta é uma vitrine demonstrativa, nenhum pedido é faturado, enviado ou cobrado — portanto não há trocas nem devoluções a processar.',
    ],
  },
  {
    id: 'privacidade',
    index: 'Política de privacidade',
    title: 'Política de',
    accent: 'privacidade',
    body: [
      'Os dados digitados no checkout desta demonstração não são enviados a nenhum servidor: carrinho, favoritos e pedidos ficam salvos apenas no armazenamento local do seu navegador.',
      'Você pode apagar tudo a qualquer momento limpando os dados do site nas configurações do navegador.',
    ],
  },
  {
    id: 'termos',
    index: 'Termos de uso',
    title: 'Termos de',
    accent: 'uso',
    body: [
      'Este site é um projeto de portfólio. Marcas, produtos e preços exibidos servem apenas para ilustrar a experiência de compra e não representam ofertas reais.',
      'Nenhuma compra é concluída de fato e nenhum pagamento é processado.',
    ],
  },
]

/** Soma dos offsetTop até o documento — ignora transforms (a rota entra com y: 16px). */
function documentTop(el: HTMLElement): number {
  let y = 0
  let node: HTMLElement | null = el
  while (node) {
    y += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  return y
}

export default function InstitutionalPage() {
  useDocumentTitle('Institucional')
  const location = useLocation()
  const reduce = useReducedMotionConfig()
  const activeId = (() => {
    try {
      return decodeURIComponent(location.hash.slice(1))
    } catch {
      return location.hash.slice(1) // hash malformado (ex.: #%E0) não pode derrubar a página
    }
  })()

  // Rola até a seção do hash ao montar e a cada clique (location.key muda mesmo no mesmo hash).
  // O alvo respeita o header fixo: scroll-padding-top do <html> + scroll-margin-top da seção.
  useEffect(() => {
    if (!activeId) return
    let frame = requestAnimationFrame(() => {
      // 2º quadro: depois do scrollToTop da troca de rota e do layout da página nova.
      frame = requestAnimationFrame(() => {
        const el = document.getElementById(activeId)
        if (!el) return
        const padTop = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
        const marginTop = parseFloat(getComputedStyle(el).scrollMarginTop) || 0
        window.scrollTo({
          top: Math.max(0, documentTop(el) - padTop - marginTop),
          behavior: reduce ? 'auto' : 'smooth',
        })
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [activeId, location.key, reduce])

  return (
    <div className="page inst">
      <header className="shop__hero">
        <div className="container-wide">
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            Institucional
          </span>
          <h1 className="shop__title">A ROSNER</h1>
          <p className="shop__lead">
            Quem somos, como funcionam trocas, privacidade e termos de uso desta vitrine.
          </p>
          <p className="inst__demo">Textos ilustrativos — esta é uma loja demonstrativa, não uma política real.</p>
        </div>
      </header>

      <div className="container-wide inst__layout">
        <nav className="inst__index" aria-label="Nesta página">
          <span className="inst__index-title">Nesta página</span>
          <ol>
            {SECTIONS.map((s, i) => (
              <li key={s.id}>
                <Link
                  to={`/institucional#${s.id}`}
                  className={cx('inst__index-link', activeId === s.id && 'is-active')}
                  aria-current={activeId === s.id ? 'location' : undefined}
                >
                  <span className="inst__index-num">{pad(i + 1)}</span>
                  {s.index}
                </Link>
              </li>
            ))}
          </ol>
        </nav>

        <div className="inst__content">
          {SECTIONS.map((s, i) => (
            <section key={s.id} id={s.id} className="inst__sec" aria-labelledby={`${s.id}-title`}>
              <span className="inst__num" aria-hidden>
                {pad(i + 1)}
              </span>
              <h2 className="inst__title" id={`${s.id}-title`}>
                {s.title} <em>{s.accent}</em>
              </h2>
              {s.body.map((p) => (
                <p key={p} className="inst__text">
                  {p}
                </p>
              ))}
              <span className="inst__tag">Texto ilustrativo — loja demonstrativa</span>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
