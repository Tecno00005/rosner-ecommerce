import { Link } from 'react-router-dom'
import { asset } from '@/utils/asset'
import { cx } from '@/utils/format'

interface LogoProps {
  variant?: 'header' | 'footer' | 'compact'
  asLink?: boolean
  className?: string
  /** carrega com prioridade (acima da dobra) */
  priority?: boolean
}

/**
 * Logotipo OFICIAL da ROSNER (arte original, apenas com o fundo preto convertido em
 * transparência). Nunca redesenhar em texto: a altura é controlada por CSS e a largura
 * acompanha a proporção original (317 × 159).
 */
export default function Logo({ variant = 'header', asLink = true, className, priority }: LogoProps) {
  const mark = (
    <picture className={cx('logo', `logo--${variant}`, className)}>
      <source srcSet={asset('brand/rosner-logo.webp')} type="image/webp" />
      <img
        className="logo__img"
        src={asset('brand/rosner-logo.png')}
        width={317}
        height={159}
        alt="ROSNER — Moda Masculina"
        decoding="async"
        loading={priority ? 'eager' : 'lazy'}
        draggable={false}
      />
    </picture>
  )

  if (!asLink) return mark
  return (
    <Link to="/" className="logo-link" aria-label="ROSNER Moda Masculina — ir para a página inicial">
      {mark}
    </Link>
  )
}
