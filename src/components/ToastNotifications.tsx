import { AnimatePresence, motion } from 'framer-motion'
import { Check, Info, TriangleAlert, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useToast, type ToastItem } from '@/context/ToastContext'
import { sized } from '@/data/images'
import { cx } from '@/utils/format'

function ToastCard({ toast }: { toast: ToastItem }) {
  const { dismiss } = useToast()
  const tone = toast.tone ?? 'success'
  const Icon = tone === 'success' ? Check : tone === 'error' ? TriangleAlert : Info

  const actionClass = 'toast__action'
  const action = toast.action
  return (
    <motion.div
      layout
      className={cx('toast', `toast--${tone}`)}
      role="status"
      initial={{ opacity: 0, y: -20, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.96, transition: { duration: 0.22 } }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
    >
      {toast.image ? (
        <span className="toast__thumb">
          <img src={sized(toast.image, 160, 70)} alt="" />
          <span className="toast__badge">
            <Icon size={11} strokeWidth={3} aria-hidden />
          </span>
        </span>
      ) : (
        <span className="toast__icon">
          <Icon size={16} aria-hidden />
        </span>
      )}
      <div className="toast__body">
        <strong className="toast__title">{toast.title}</strong>
        {toast.message && <span className="toast__msg">{toast.message}</span>}
        {action &&
          (action.to ? (
            <Link to={action.to} className={actionClass} onClick={() => dismiss(toast.id)}>
              {action.label}
            </Link>
          ) : (
            <button
              type="button"
              className={actionClass}
              onClick={() => {
                action.onClick?.()
                dismiss(toast.id)
              }}
            >
              {action.label}
            </button>
          ))}
      </div>
      <button type="button" className="toast__close" onClick={() => dismiss(toast.id)} aria-label="Fechar notificação">
        <X size={14} aria-hidden />
      </button>
      <span
        className="toast__progress"
        style={{ animationDuration: `${toast.duration ?? 4200}ms` }}
        aria-hidden
      />
    </motion.div>
  )
}

export default function ToastNotifications() {
  const { toasts } = useToast()
  return (
    <div className="toasts" aria-live="polite" aria-atomic="false">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} />
        ))}
      </AnimatePresence>
    </div>
  )
}
