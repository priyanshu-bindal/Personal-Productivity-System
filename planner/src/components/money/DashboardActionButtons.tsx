'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { AddExpenseModal } from '@/components/money/AddExpenseModal'
import { cn } from '@/lib/utils'

export function DashboardActionButtons({
  className,
  label = 'Add Expense',
  onSaved,
}: {
  className?: string
  label?: string
  onSaved?: () => void
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [hovered, setHovered] = useState(false)
  const reduceMotion = useReducedMotion()

  return (
    <>
      <motion.button
        type="button"
        onClick={() => setIsOpen(true)}
        onHoverStart={() => setHovered(true)}
        onHoverEnd={() => setHovered(false)}
        whileHover={reduceMotion ? undefined : { scale: 1.015 }}
        whileTap={reduceMotion ? undefined : { scale: 0.965 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          'group inline-flex h-9 items-center justify-center gap-2 rounded-full bg-white px-4 text-xs sm:text-sm font-medium text-zinc-950 shadow-[0_1px_2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.85)] transition-colors duration-150 hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 cursor-pointer shrink-0',
          className
        )}
      >
        <motion.span
          animate={reduceMotion ? undefined : { rotate: hovered ? 90 : 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex items-center justify-center"
          aria-hidden
        >
          <Plus className="size-3.5 stroke-[2.25]" />
        </motion.span>
        <span>{label}</span>
      </motion.button>

      <AddExpenseModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onSuccess={onSaved}
      />
    </>
  )
}
