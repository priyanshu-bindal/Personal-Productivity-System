'use client'

import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, Wallet } from 'lucide-react'
import { rupees, type safeToSpend } from '@/lib/expense-insights/engine'
import { AnimatedAmount } from './AnimatedAmount'
import { cn } from '@/lib/utils'

export function DailyBudgetCard({
  budget,
  isCurrentMonth = true,
  className,
}: {
  budget: ReturnType<typeof safeToSpend> | undefined
  isCurrentMonth?: boolean
  className?: string
}) {
  const reduceMotion = useReducedMotion()
  const radius = 21
  const circumference = 2 * Math.PI * radius

  return (
    <div className={cn('money-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between', className)}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300">
            <Wallet className="size-3.5" aria-hidden />
          </span>
          <span className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
            {isCurrentMonth ? 'Safe to spend' : 'Monthly budget'}
          </span>
        </div>
        <Link
          href="/money/budgets"
          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-zinc-400 hover:text-white transition-colors"
        >
          <span>Budgets</span>
          <ArrowUpRight className="size-3" aria-hidden />
        </Link>
      </div>

      {budget ? (
        <div className="flex items-center gap-4">
          <div className="relative size-14 shrink-0">
            <svg viewBox="0 0 52 52" className="size-full -rotate-90" aria-hidden="true">
              <circle
                cx="26"
                cy="26"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="4"
              />
              <motion.circle
                cx="26"
                cy="26"
                r={radius}
                fill="none"
                stroke={budget.nearLimit ? '#FBBF24' : '#FAFAFA'}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={reduceMotion ? false : { strokeDashoffset: circumference }}
                animate={{
                  strokeDashoffset: circumference * (1 - Math.min(1, Math.max(0, budget.progress))),
                }}
                transition={{ duration: reduceMotion ? 0 : 0.4, ease: [0.22, 1, 0.36, 1] }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center font-money-mono text-[10px] text-zinc-300 tabular-nums">
              {Math.round(budget.progress * 100)}%
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="font-money-display text-2xl font-semibold tracking-tight text-white">
              <AnimatedAmount amount={isCurrentMonth ? budget.amount : budget.remaining} />
              {isCurrentMonth && (
                <span className="ml-1 font-money-mono text-[11px] font-normal text-zinc-500">
                  /day
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 leading-snug">
              {isCurrentMonth ? (
                <>
                  <span className="font-money-mono text-zinc-200">{rupees(budget.remaining)}</span>{' '}
                  left across {budget.days} {budget.days === 1 ? 'day' : 'days'}
                </>
              ) : (
                <>
                  <span className="font-money-mono text-zinc-200">{rupees(budget.remaining)}</span>{' '}
                  remaining of limit
                </>
              )}
            </p>
            <p
              className={cn(
                'font-money-mono text-[11px] tabular-nums',
                budget.nearLimit ? 'text-amber-300/90' : 'text-zinc-500'
              )}
            >
              {rupees(budget.used)} / {rupees(budget.limit)} used
            </p>
          </div>
        </div>
      ) : budget === null ? (
        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="text-xs text-zinc-400 leading-relaxed">
            Set category budgets to unlock your daily safe-to-spend pace.
          </p>
          <Link
            href="/money/budgets"
            className="shrink-0 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 transition-colors"
          >
            Set budget
          </Link>
        </div>
      ) : (
        <p className="text-xs text-zinc-500">Budget totals are temporarily unavailable.</p>
      )}
    </div>
  )
}
