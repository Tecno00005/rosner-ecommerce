import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { cx } from '@/utils/format'

type Variant = 'gold' | 'outline' | 'ghost' | 'dark'
type Size = 'sm' | 'md' | 'lg'

interface CommonProps {
  variant?: Variant
  size?: Size
  full?: boolean
  /** Exibe seta à direita (true) ou um ícone customizado. */
  arrow?: boolean
  icon?: ReactNode
  className?: string
  children: ReactNode
}

type ButtonProps = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & { to?: undefined }
type LinkProps = CommonProps & { to: string; onClick?: () => void }

export default function Button(props: ButtonProps | LinkProps) {
  const { variant = 'gold', size = 'md', full, arrow, icon, className, children } = props
  const classes = cx('btn', `btn--${variant}`, `btn--${size}`, full && 'btn--full', className)
  const inner = (
    <>
      {icon && <span className="btn__icon">{icon}</span>}
      <span className="btn__label">{children}</span>
      {arrow && <ArrowRight className="btn__arrow" size={size === 'lg' ? 18 : 16} aria-hidden />}
    </>
  )

  if ('to' in props && props.to) {
    return (
      <Link to={props.to} className={classes} onClick={props.onClick}>
        {inner}
      </Link>
    )
  }

  const {
    variant: _v,
    size: _s,
    full: _f,
    arrow: _a,
    icon: _i,
    className: _c,
    children: _ch,
    to: _to,
    ...rest
  } = props as ButtonProps
  void [_v, _s, _f, _a, _i, _c, _ch, _to]
  return (
    <button type="button" className={classes} {...rest}>
      {inner}
    </button>
  )
}
