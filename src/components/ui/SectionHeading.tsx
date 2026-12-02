import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { cx } from '@/utils/format'
import Reveal from './Reveal'

interface SectionHeadingProps {
  eyebrow?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  align?: 'left' | 'center'
  action?: { label: string; to: string }
  className?: string
}

export default function SectionHeading({
  eyebrow,
  title,
  subtitle,
  align = 'left',
  action,
  className,
}: SectionHeadingProps) {
  return (
    <Reveal className={cx('sec-head', `sec-head--${align}`, className)}>
      <div className="sec-head__text">
        {eyebrow && (
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            {eyebrow}
          </span>
        )}
        <h2 className="sec-head__title">{title}</h2>
        {subtitle && <p className="sec-head__sub">{subtitle}</p>}
      </div>
      {action && (
        <Link to={action.to} className="link-arrow">
          {action.label}
          <ArrowUpRight size={16} aria-hidden />
        </Link>
      )}
    </Reveal>
  )
}
