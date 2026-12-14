'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { rupees } from '@/lib/expense-insights/engine'
import { cn } from '@/lib/utils'

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

function RollingDigit({
  digit,
  animateOnMount,
  reduceMotion,
}: {
  digit: number
  animateOnMount: boolean
  reduceMotion: boolean | null
}) {
  if (reduceMotion) {
    return <span>{digit}</span>
  }

  return (
    <span
      className="relative inline-block h-[1.15em] w-[0.62em] overflow-hidden align-top leading-[1.15em]"
      aria-hidden
    >
      <motion.span
        className="flex flex-col items-center"
        initial={animateOnMount ? { y: '0%' } : false}
        animate={{ y: `-${digit * 10}%` }}
        transition={{
          duration: 0.28,
          ease: [0.22, 1, 0.36, 1],
        }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="block h-[1.15em] leading-[1.15em]">
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  )
}

export function AnimatedAmount({
  amount,
  animateOnMount = false,
  className,
  maximumFractionDigits = 2,
}: {
  amount: number
  animateOnMount?: boolean
  className?: string
  maximumFractionDigits?: number
}) {
  const reduceMotion = useReducedMotion()
  const safe = Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0
  const formatted =
    maximumFractionDigits === 2
      ? rupees(safe)
      : `₹${safe.toLocaleString('en-IN', { maximumFractionDigits })}`

  if (reduceMotion) {
    return <span className={cn('tabular-nums', className)}>{formatted}</span>
  }

  const chars = Array.from(formatted)
  const totalChars = chars.length

  return (
    <span className={cn('inline-flex items-baseline tabular-nums', className)}>
      <span className="sr-only">{formatted}</span>
      <span aria-hidden className="inline-flex items-baseline">
        {chars.map((char, index) => {
          const isDigit = char >= '0' && char <= '9'
          // Key from the right so adding/removing leading digits preserves slot alignment
          const slotKey = `pos-${totalChars - index}`
          if (!isDigit) {
            return (
              <span key={`${slotKey}-${char}`} className="inline-block leading-[1.15em]">
                {char}
              </span>
            )
          }
          return (
            <RollingDigit
              key={slotKey}
              digit={Number(char)}
              animateOnMount={animateOnMount}
              reduceMotion={reduceMotion}
            />
          )
        })}
      </span>
    </span>
  )
}
