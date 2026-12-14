'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Sparkles } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { displayTitle, kinds, type overview } from '@/lib/expense-insights/engine'
import { requestInsight } from './ExpenseCompanion'
import { AnimatedAmount } from './AnimatedAmount'
import { cn } from '@/lib/utils'

const barShades = {
  need: 'bg-zinc-100',
  want: 'bg-zinc-600',
  mixed: 'bg-zinc-400',
}

const dotShades = {
  need: 'bg-emerald-400/80',
  want: 'bg-amber-400/80',
  mixed: 'bg-zinc-400',
}

export type ConciseObservation = {
  id: string
  text: string
  tone?: 'neutral' | 'positive' | 'caution'
}

export function SmartInsight({
  data,
  observations = [],
  className,
}: {
  data: ReturnType<typeof overview>
  observations?: ConciseObservation[]
  className?: string
}) {
  const total = kinds.reduce((sum, kind) => sum + data.totals[kind], 0)
  const reduceMotion = useReducedMotion()
  const [summary, setSummary] = useState('')
  const [loading, setLoading] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])

  async function toggleSummary(open: boolean) {
    setExpanded(open)
    if (!open) {
      controller.current?.abort()
      setLoading(false)
      return
    }
    if (summary) return
    const current = new AbortController()
    controller.current = current
    setLoading(true)
    try {
      const result = await requestInsight({ mode: 'summary', period: 'week' }, current.signal)
      if (!current.signal.aborted) {
        setSummary(result.message || 'The weekly summary is temporarily unavailable.')
      }
    } catch {
      if (!current.signal.aborted) {
        setSummary('Weekly summary is unavailable offline. Reopen to try again.')
      }
    } finally {
      if (!current.signal.aborted) setLoading(false)
    }
  }

  return (
    <div className={cn('money-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4', className)}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300">
              <Sparkles className="size-3.5" aria-hidden />
            </span>
            <h3 className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
              Spending Insights
            </h3>
          </div>
          <span className="font-money-mono text-[10px] text-zinc-500">Need · Want · Mixed</span>
        </div>

        {total > 0 ? (
          <div className="space-y-3">
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-white/[0.05] p-0.5" aria-hidden>
              {kinds.map((kind) => {
                const pct = (100 * data.totals[kind]) / total
                if (pct <= 0) return null
                return (
                  <motion.div
                    key={kind}
                    className={cn('h-full rounded-full', barShades[kind])}
                    initial={reduceMotion ? false : { width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                  />
                )
              })}
            </div>

            <dl className="grid grid-cols-3 gap-2">
              {kinds.map((kind) => (
                <div
                  key={kind}
                  className="min-w-0 rounded-xl border border-white/[0.06] bg-white/[0.02] px-2.5 py-2"
                >
                  <dt className="flex items-center gap-1.5 text-[11px] capitalize text-zinc-400">
                    <span className={cn('size-1.5 rounded-full', dotShades[kind])} />
                    {kind}
                  </dt>
                  <dd className="mt-1 font-money-display text-sm font-semibold text-white truncate">
                    <AnimatedAmount amount={data.totals[kind]} maximumFractionDigits={0} />
                  </dd>
                </div>
              ))}
            </dl>

            {data.saving > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                <p className="text-xs text-zinc-400 leading-snug">
                  Skip one <span className="text-zinc-200 font-medium">{displayTitle(data.item)}</span>
                </p>
                <span className="font-money-display text-sm font-semibold text-emerald-300 shrink-0">
                  +<AnimatedAmount amount={data.saving} maximumFractionDigits={0} />
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-zinc-500">
            Log an expense to reveal your need vs. want balance and monthly observations.
          </p>
        )}

        {observations.length > 0 && (
          <ul className="space-y-2 border-t border-white/[0.07] pt-3">
            {observations.map((obs) => (
              <li key={obs.id} className="flex items-start gap-2 text-xs text-zinc-400 leading-relaxed">
                <span
                  className={cn(
                    'mt-1.5 size-1.5 rounded-full shrink-0',
                    obs.tone === 'positive'
                      ? 'bg-emerald-400'
                      : obs.tone === 'caution'
                        ? 'bg-amber-400'
                        : 'bg-zinc-500'
                  )}
                  aria-hidden
                />
                <span>{obs.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <details
        className="group rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-xs"
        onToggle={(event) => void toggleSummary(event.currentTarget.open)}
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-zinc-300 hover:text-white focus-visible:outline-none">
          <span>Weekly AI summary</span>
          <ChevronDown
            className={cn(
              'size-3.5 text-zinc-500 transition-transform duration-200',
              expanded && 'rotate-180'
            )}
            aria-hidden
          />
        </summary>
        <div className="mt-2.5 text-xs text-zinc-400 leading-relaxed" aria-live="polite">
          {loading ? (
            <div aria-label="Loading weekly summary" className="space-y-2 py-1">
              <div className="h-2.5 w-full rounded money-skeleton-bar" />
              <div className="h-2.5 w-4/5 rounded money-skeleton-bar" />
            </div>
          ) : (
            summary
          )}
        </div>
      </details>
    </div>
  )
}
