'use client'

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { addMonths, format, subMonths } from 'date-fns'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
} from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getMoneySummary } from '@/lib/money-actions'
import { rupees, type SavingsGoal } from '@/lib/expense-insights/engine'
import { AnimatedAmount } from './AnimatedAmount'
import { CategoryIcons } from './category-icons'
import { DailyBudgetCard } from './DailyBudgetCard'
import { DashboardActionButtons } from './DashboardActionButtons'
import { ExpenseList, type ListExpense } from './ExpenseList'
import { MindfulStreakCard } from './MindfulStreakCard'
import { MoneyEmptyState } from './MoneyEmptyState'
import { BentoCard, SegmentedControl, StaggerReveal } from './MoneyMotion'
import { MoneyNav } from './MoneyNav'
import { SavingsGoalsCard } from './SavingsGoalsCard'
import { SmartInsight, type ConciseObservation } from './SmartInsight'
import { CategoryPieChart, SpendingTrendChart, type ChartPeriod } from './SpendingCharts'
import { cn } from '@/lib/utils'

export type MoneySummaryData = Awaited<ReturnType<typeof getMoneySummary>>

const PERIOD_OPTIONS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const

export function MoneyDashboardClient({
  initialSummary,
  currentMonthKey,
  goals,
  streak,
}: {
  initialSummary: MoneySummaryData
  currentMonthKey: string
  goals: SavingsGoal[] | null
  streak: { current: number; best: number; limit: number } | null
}) {
  const reduceMotion = useReducedMotion()
  const [summary, setSummary] = useState<MoneySummaryData>(initialSummary)
  const [period, setPeriod] = useState<ChartPeriod>('day')
  const [hoveredCatIdx, setHoveredCatIdx] = useState<number | null>(null)
  const [isPending, startTransition] = useTransition()

  // Sync when Next.js Server Component revalidates after mutations
  useEffect(() => {
    setSummary(initialSummary)
  }, [initialSummary])

  const loadMonth = useCallback((monthKey: string) => {
    startTransition(async () => {
      try {
        const next = await getMoneySummary(monthKey)
        setSummary(next)
        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href)
          if (monthKey === currentMonthKey) {
            url.searchParams.delete('month')
          } else {
            url.searchParams.set('month', monthKey)
          }
          window.history.replaceState(null, '', url.toString())
        }
      } catch (err) {
        console.error('Failed to switch month:', err)
      }
    })
  }, [currentMonthKey])

  const refreshCurrentMonth = useCallback(() => {
    loadMonth(summary.selectedMonth)
  }, [loadMonth, summary.selectedMonth])

  const selectedDate = useMemo(
    () => new Date(`${summary.selectedMonth}-01T12:00:00`),
    [summary.selectedMonth]
  )
  const prevMonthKey = format(subMonths(selectedDate, 1), 'yyyy-MM')
  const nextMonthKey = format(addMonths(selectedDate, 1), 'yyyy-MM')
  const prevMonthShort = format(subMonths(selectedDate, 1), 'MMM')
  const canGoNext = summary.selectedMonth < currentMonthKey

  const topCategories = useMemo(
    () => summary.categoryBreakdown.slice(0, 5),
    [summary.categoryBreakdown]
  )

  const recentTransactions = useMemo(() => {
    const list = (summary.monthExpenses as ListExpense[]).slice().sort((a, b) => {
      const da = a.expense_date ?? format(new Date(a.date), 'yyyy-MM-dd')
      const db = b.expense_date ?? format(new Date(b.date), 'yyyy-MM-dd')
      return db.localeCompare(da)
    })
    return list.slice(0, 6)
  }, [summary.monthExpenses])

  const observations: ConciseObservation[] = useMemo(() => {
    const items: ConciseObservation[] = []
    if (summary.highestCategory.amount > 0) {
      const pct =
        summary.monthTotal > 0
          ? Math.round((summary.highestCategory.amount / summary.monthTotal) * 100)
          : 0
      items.push({
        id: 'top-cat',
        text: `${summary.highestCategory.name} accounts for ${pct}% of spending (${rupees(summary.highestCategory.amount)}).`,
        tone: 'neutral',
      })
    }
    if (summary.monthComparisonPct !== null && Math.abs(summary.monthComparisonPct) >= 0.1) {
      const up = summary.monthComparisonPct > 0
      items.push({
        id: 'mom-delta',
        text: `Spending is ${Math.abs(summary.monthComparisonPct).toFixed(1)}% ${up ? 'higher' : 'lower'} than ${prevMonthShort}.`,
        tone: up ? 'caution' : 'positive',
      })
    }
    if (summary.highestDay.amount > 0 && summary.highestDay.date !== 'N/A') {
      items.push({
        id: 'peak-day',
        text: `Highest single day was ${format(new Date(`${summary.highestDay.date}T12:00:00`), 'MMM d')} at ${rupees(summary.highestDay.amount)}.`,
        tone: 'neutral',
      })
    }
    if (summary.isCurrentMonth && summary.todayExpenses.length === 0 && summary.monthExpenses.length > 0) {
      items.push({
        id: 'zero-today',
        text: 'Zero spending logged so far today.',
        tone: 'positive',
      })
    }
    return items.slice(0, 3)
  }, [summary, prevMonthShort])

  const topCatPct =
    summary.monthTotal > 0 && summary.highestCategory.amount > 0
      ? Math.round((summary.highestCategory.amount / summary.monthTotal) * 100)
      : 0

  return (
    <div className="p-4 sm:p-6 md:p-8 lg:p-10 max-w-6xl mx-auto space-y-5 pb-24 md:pb-10 min-w-0 w-full">
      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <StaggerReveal className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="font-money-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Money
            </h1>
            <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-money-mono text-[10px] uppercase tracking-wider text-zinc-400">
              Ledger
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Personal cashflow, spending rhythm, and category clarity.
          </p>
        </StaggerReveal>

        <StaggerReveal delay={0.05} className="flex flex-wrap items-center gap-2.5">
          {/* Month Switcher */}
          <div
            className={cn(
              'inline-flex items-center rounded-full border border-white/10 bg-zinc-950/90 p-0.5 transition-opacity duration-150',
              isPending && 'opacity-70'
            )}
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Previous month"
                    disabled={isPending}
                    onClick={() => loadMonth(prevMonthKey)}
                    className="inline-flex size-8 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                  />
                }
              >
                <ChevronLeft className="size-4" aria-hidden />
              </TooltipTrigger>
              <TooltipContent>Previous month</TooltipContent>
            </Tooltip>

            <span className="min-w-[116px] px-2 text-center font-money-mono text-xs font-medium text-zinc-200 select-none">
              {format(selectedDate, 'MMM yyyy')}
            </span>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Next month"
                    disabled={!canGoNext || isPending}
                    onClick={() => canGoNext && loadMonth(nextMonthKey)}
                    className="inline-flex size-8 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer disabled:opacity-25 disabled:pointer-events-none"
                  />
                }
              >
                <ChevronRight className="size-4" aria-hidden />
              </TooltipTrigger>
              <TooltipContent>{canGoNext ? 'Next month' : 'Current month'}</TooltipContent>
            </Tooltip>
          </div>

          <DashboardActionButtons onSaved={refreshCurrentMonth} />
        </StaggerReveal>
      </header>

      <MoneyNav />

      {/* Asymmetrical Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
        {/* ROW 1 LEFT: Monthly Spending Hero Card (8 cols) */}
        <BentoCard index={0} className="lg:col-span-8 p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-money-mono text-[11px] uppercase tracking-[0.14em] text-zinc-400">
                  Monthly Spending
                </span>
                {summary.monthComparisonPct !== null ? (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-money-mono text-[10px] tabular-nums',
                      summary.monthComparisonPct > 0
                        ? 'border-red-400/20 bg-red-500/10 text-red-300'
                        : 'border-emerald-400/20 bg-emerald-500/10 text-emerald-300'
                    )}
                  >
                    {summary.monthComparisonPct > 0 ? (
                      <ArrowUpRight className="size-3" aria-hidden />
                    ) : (
                      <ArrowDownRight className="size-3" aria-hidden />
                    )}
                    {Math.abs(summary.monthComparisonPct).toFixed(1)}% vs {prevMonthShort}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-money-mono text-[10px] text-zinc-400">
                    {format(selectedDate, 'MMMM')}
                  </span>
                )}
              </div>

              <div className="font-money-display text-4xl sm:text-5xl font-semibold tracking-tight text-white">
                <AnimatedAmount amount={summary.monthTotal} maximumFractionDigits={0} />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-money-mono text-[11px] text-zinc-400">
                <span>
                  Avg{' '}
                  <strong className="font-medium text-zinc-200">
                    <AnimatedAmount amount={Math.round(summary.avgDaily)} maximumFractionDigits={0} />
                  </strong>
                  /day
                </span>
                {summary.highestDay.amount > 0 && summary.highestDay.date !== 'N/A' && (
                  <span>
                    Peak{' '}
                    <strong className="font-medium text-zinc-200">
                      {rupees(summary.highestDay.amount)}
                    </strong>{' '}
                    on {format(new Date(`${summary.highestDay.date}T12:00:00`), 'MMM d')}
                  </span>
                )}
                <span>
                  <strong className="font-medium text-zinc-200">
                    {summary.monthExpenses.length}
                  </strong>{' '}
                  {summary.monthExpenses.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>
            </div>

            <SegmentedControl
              options={PERIOD_OPTIONS}
              value={period}
              onChange={setPeriod}
              layoutId="money-hero-chart-period"
              ariaLabel="Chart time granularity"
            />
          </div>

          <div className="pt-1">
            <SpendingTrendChart
              selectedMonth={summary.selectedMonth}
              daysInMonth={summary.daysInMonth}
              daysElapsed={summary.daysElapsed}
              isCurrentMonth={summary.isCurrentMonth}
              dailyData={summary.dailyData}
              monthlyHistory={summary.monthlyHistory ?? []}
              period={period}
            />
          </div>
        </BentoCard>

        {/* ROW 1 RIGHT: Compact Metrics + Safe to Spend (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-4 min-w-0">
          <div className="grid grid-cols-2 gap-4 min-w-0">
            <BentoCard index={1} className="p-4 flex flex-col justify-between gap-2">
              <span className="font-money-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                Today
              </span>
              <div className="font-money-display text-2xl font-semibold tracking-tight text-white truncate">
                <AnimatedAmount amount={summary.todayTotal} maximumFractionDigits={0} />
              </div>
              <p className="font-money-mono text-[11px] text-zinc-500 truncate">
                {summary.todayExpenses.length}{' '}
                {summary.todayExpenses.length === 1 ? 'expense' : 'expenses'}
              </p>
            </BentoCard>

            <BentoCard index={2} className="p-4 flex flex-col justify-between gap-2">
              <span className="font-money-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                Top Category
              </span>
              <div className="font-money-display text-lg sm:text-xl font-semibold tracking-tight text-white truncate">
                {summary.highestCategory.name}
              </div>
              <p className="font-money-mono text-[11px] text-zinc-400 truncate">
                {summary.highestCategory.amount > 0 ? (
                  <>
                    <AnimatedAmount
                      amount={summary.highestCategory.amount}
                      maximumFractionDigits={0}
                    />{' '}
                    <span className="text-zinc-500">· {topCatPct}%</span>
                  </>
                ) : (
                  <span className="text-zinc-500">No data</span>
                )}
              </p>
            </BentoCard>
          </div>

          <BentoCard index={3} className="flex-1 border-0 bg-transparent p-0">
            <DailyBudgetCard
              budget={summary.dailyBudget}
              isCurrentMonth={summary.isCurrentMonth}
              className="h-full"
            />
          </BentoCard>
        </div>

        {/* ROW 2 LEFT: Category Breakdown Segmented Donut + Bars (5 cols) */}
        <BentoCard index={4} className="lg:col-span-5 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                Category Breakdown
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Where {format(selectedDate, 'MMMM')} spending went
              </p>
            </div>
            <Link
              href="/money/categories"
              className="inline-flex items-center gap-0.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            >
              <span>Explore</span>
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          {topCategories.length === 0 ? (
            <MoneyEmptyState
              iconName="PieChart"
              title="No category split yet"
              description="Add an expense to see how your spending distributes across categories."
              minHeight="min-h-[240px]"
            />
          ) : (
            <div className="space-y-4">
              <CategoryPieChart
                data={topCategories}
                activeIndex={hoveredCatIdx}
                onHoverIndex={setHoveredCatIdx}
                totalAmount={summary.monthTotal}
              />

              <div className="space-y-2.5 pt-1">
                {topCategories.map((cat, idx) => {
                  const Icon = CategoryIcons[cat.category] || HelpCircle
                  const isHovered = hoveredCatIdx === idx
                  return (
                    <div
                      key={cat.category}
                      onPointerEnter={() => setHoveredCatIdx(idx)}
                      onPointerLeave={() => setHoveredCatIdx(null)}
                      className={cn(
                        'space-y-1.5 rounded-xl px-2.5 py-2 transition-colors cursor-default',
                        isHovered ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 min-w-0 font-medium text-zinc-200">
                          <Icon className="size-3.5 text-zinc-400 shrink-0" aria-hidden />
                          <span className="truncate">{cat.category}</span>
                        </span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-money-mono text-[11px] text-zinc-500 tabular-nums">
                            {cat.percentage}%
                          </span>
                          <span className="font-money-display font-semibold text-white tabular-nums">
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
            </div>
          )}
        </BentoCard>

        {/* ROW 2 RIGHT: Wide Recent Transactions Card (7 cols) */}
        <BentoCard index={5} className="lg:col-span-7 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                Recent Transactions
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Latest entries for {format(selectedDate, 'MMMM yyyy')}
              </p>
            </div>
            <Link
              href="/money/expenses"
              className="inline-flex items-center gap-0.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              <span>View all ({summary.monthExpenses.length})</span>
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          <div className="flex-1">
            {recentTransactions.length === 0 ? (
              <MoneyEmptyState
                iconName="Receipt"
                title={`No expenses in ${format(selectedDate, 'MMMM')}`}
                description="Log an expense to see itemized transactions, categories, and payment methods."
                minHeight="min-h-[260px]"
                showGrid={false}
              />
            ) : (
              <ExpenseList
                expenses={recentTransactions}
                showDate={true}
                onMutated={refreshCurrentMonth}
              />
            )}
          </div>
        </BentoCard>

        {/* ROW 3: Insights + Savings Goals + Mindful Streak (4 + 4 + 4 cols) */}
        <BentoCard index={6} className="lg:col-span-4 border-0 bg-transparent p-0">
          <SmartInsight
            data={summary.smartInsight}
            observations={observations}
            className="h-full"
          />
        </BentoCard>

        <BentoCard index={7} className="lg:col-span-4 border-0 bg-transparent p-0">
          <SavingsGoalsCard goals={goals} className="h-full" />
        </BentoCard>

        <BentoCard index={8} className="lg:col-span-4 border-0 bg-transparent p-0">
          <MindfulStreakCard streak={streak} className="h-full" />
        </BentoCard>
      </div>
    </div>
  )
}
