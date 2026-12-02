import { motion } from 'framer-motion'
import type { ReactNode } from 'react'

interface RevealProps {
  children: ReactNode
  className?: string
  delay?: number
  y?: number
  x?: number
  once?: boolean
}

export const EASE_OUT = [0.22, 0.8, 0.24, 1] as const

/** Scroll reveal: entra suavemente quando o bloco aparece na viewport. */
export default function Reveal({ children, className, delay = 0, y = 28, x = 0, once = true }: RevealProps) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, x }}
      whileInView={{ opacity: 1, y: 0, x: 0 }}
      viewport={{ once, margin: '0px 0px -60px 0px' }}
      transition={{ duration: 0.85, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  )
}
