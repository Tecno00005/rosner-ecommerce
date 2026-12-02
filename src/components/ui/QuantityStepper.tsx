import { Minus, Plus } from 'lucide-react'
import { cx } from '@/utils/format'

interface QuantityStepperProps {
  value: number
  min?: number
  max: number
  onChange: (next: number) => void
  size?: 'sm' | 'md'
  label?: string
}

export default function QuantityStepper({
  value,
  min = 1,
  max,
  onChange,
  size = 'md',
  label = 'Quantidade',
}: QuantityStepperProps) {
  return (
    <div className={cx('qty', `qty--${size}`)} role="group" aria-label={label}>
      <button
        type="button"
        className="qty__btn"
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label="Diminuir quantidade"
      >
        <Minus size={14} aria-hidden />
      </button>
      <span className="qty__value" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className="qty__btn"
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label="Aumentar quantidade"
      >
        <Plus size={14} aria-hidden />
      </button>
    </div>
  )
}
