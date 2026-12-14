'use client'

import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { HelpCircle } from 'lucide-react'
import { AnimatedAmount } from './AnimatedAmount'
import { CategoryIcons } from './category-icons'
import { MoneyEmptyState } from './MoneyEmptyState'
import { BentoCard } from './MoneyMotion'
import { CategoryPieChart } from './SpendingCharts'
import { cn } from '@/lib/utils'

export function CategoriesClient({
  categoryBreakdown,
  monthTotal,
}: {
  categoryBreakdown: { category: string; amount: number; percentage: number }[]
  monthTotal: number
}) {
  const reduceMotion = useReducedMotion()
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
      <BentoCard index={0} className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between">
        <div>
          <h2 className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
            Distribution
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Hover or tap a segment to inspect its share.
          </p>
        </div>

        <div className="my-auto py-4">
          <CategoryPieChart
            data={categoryBreakdown}
            activeIndex={hoveredIdx}
            onHoverIndex={setHoveredIdx}
            totalAmount={monthTotal}
          />
        </div>
      </BentoCard>

      <BentoCard index={1} className="lg:col-span-7 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
              All Categories
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Ranked by spend for the current month.
            </p>
          </div>
          <span className="font-money-mono text-xs text-zinc-400">
            {categoryBreakdown.length} active
          </span>
        </div>

        {categoryBreakdown.length === 0 ? (
          <MoneyEmptyState
            iconName="PieChart"
            title="No categories yet"
            description="Start logging expenses and your spending categories will appear here."
            minHeight="min-h-[240px]"
          />
        ) : (
          <div className="space-y-3">
            {categoryBreakdown.map((cat, i) => {
              const Icon = CategoryIcons[cat.category] || HelpCircle
              const isHovered = hoveredIdx === i
              return (
                <div
                  key={cat.category}
                  onPointerEnter={() => setHoveredIdx(i)}
                  onPointerLeave={() => setHoveredIdx(null)}
                  className={cn(
                    'space-y-2 rounded-xl border p-3 transition-colors cursor-default',
                    isHovered
                      ? 'border-white/20 bg-white/[0.04]'
                      : 'border-white/[0.06] bg-white/[0.015]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="font-money-mono text-[11px] text-zinc-500 w-5">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span className="inline-flex size-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-200 shrink-0">
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <span className="text-sm font-medium text-white truncate">
                        {cat.category}
                      </span>
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-money-mono text-xs text-zinc-400 tabular-nums">
                        {cat.percentage}%
                      </span>
                      <span className="font-money-display text-base font-semibold text-white tabular-nums">
                        <AnimatedAmount amount={cat.amount} maximumFractionDigits={0} />
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <motion.div
                      className={cn(
                        'h-full rounded-full transition-colors',
                        isHovered ? 'bg-white' : 'bg-zinc-300/85'
                      )}
                      initial={reduceMotion ? false : { width: 0 }}
                      animate={{ width: `${cat.percentage}%` }}
                      transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </BentoCard>
    </div>
  )
}
