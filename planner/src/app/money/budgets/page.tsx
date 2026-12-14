import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { getBudgets, getMoneySummary } from '@/lib/money-actions'
import { BudgetClient } from '@/components/money/BudgetClient'
import { DashboardActionButtons } from '@/components/money/DashboardActionButtons'
import { StaggerReveal } from '@/components/money/MoneyMotion'
import { MoneyNav } from '@/components/money/MoneyNav'

export const metadata = {
  title: 'Budgets | Money | FocusFlow',
}

export default async function BudgetsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/auth/signin')

  const [summary, budgets] = await Promise.all([getMoneySummary(), getBudgets()])

  return (
    <div className="p-4 sm:p-6 md:p-8 lg:p-10 max-w-6xl mx-auto space-y-5 pb-24 md:pb-10 min-w-0 w-full">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <StaggerReveal>
          <div className="flex items-center gap-2.5">
            <h1 className="font-money-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Money
            </h1>
            <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-money-mono text-[10px] uppercase tracking-wider text-zinc-400">
              Budgets
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Set monthly spending limits by category and track utilization.
          </p>
        </StaggerReveal>

        <StaggerReveal delay={0.05}>
          <DashboardActionButtons />
        </StaggerReveal>
      </header>

      <MoneyNav />

      <BudgetClient
        budgets={budgets}
        categoryBreakdown={summary.categoryBreakdown}
      />
    </div>
  )
}
