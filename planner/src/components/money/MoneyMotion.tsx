'use client'

import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const

export function BentoCard({
  children,
  index = 0,
  className,
}: {
  children: ReactNode
  index?: number
  className?: string
}) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : {
              duration: 0.24,
              delay: Math.min(index * 0.045, 0.27),
              ease: EASE_OUT_EXPO,
            }
      }
      className={cn(
        'money-card rounded-2xl min-w-0',
        className
      )}
    >
      {children}
    </motion.div>
  )
}

export function StaggerReveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode
  delay?: number
  className?: string
}) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : { duration: 0.22, delay, ease: EASE_OUT_EXPO }
      }
      className={className}
    >
      {children}
    </motion.div>
  )
}

export type SegmentedOption<T extends string> = {
  value: T
  label: string
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  size = 'sm',
  className,
}: {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  layoutId: string
  ariaLabel: string
  size?: 'xs' | 'sm'
  className?: string
}) {
  const reduceMotion = useReducedMotion()
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center rounded-full border border-white/10 bg-zinc-950/90 p-0.5',
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative rounded-full font-medium transition-colors duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
              size === 'xs' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1 text-xs',
              active ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 34 }
                }
                className="absolute inset-0 rounded-full bg-white shadow-sm"
                aria-hidden
              />
            )}
            <span className="relative z-10">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
