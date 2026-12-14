import { notFound, redirect } from 'next/navigation'
import { format } from 'date-fns'
import { getCurrentUser } from '@/lib/auth'
import { getBudgets, getExpenses, getMoneySummary } from '@/lib/money-actions'
import { getMoneyGoalsAndStreak, getQuickAddContext } from '@/lib/money-goals-actions'
import { today } from '@/lib/expense-insights/data'
import { BudgetClient } from '@/components/money/BudgetClient'
import { CategoriesClient } from '@/components/money/CategoriesClient'
import { ExpensesClient } from '@/components/money/ExpensesClient'
import { MoneyDashboardClient } from '@/components/money/MoneyDashboardClient'
import { MoneyHeader } from '@/components/money/MoneyHeader'
import { QuickAddExpense } from '@/components/money/QuickAddExpense'

type Props = {
  params: Promise<{ section?: string[] }>
  searchParams: Promise<{ month?: string }>
}

function moneySection(parts?: string[]) {
  if (!parts?.length) return 'overview'
  const [section] = parts
  if (parts.length !== 1 || !['expenses', 'categories', 'budgets'].includes(section)) notFound()
  return section
}

export async function generateMetadata({ params }: Props) {
  const section = moneySection((await params).section)
  if (section === 'overview') return { title: 'Money Dashboard | FocusFlow' }
  const title = section === 'expenses' ? 'All Expenses' : section === 'categories' ? 'Categories' : 'Budgets'
  return { title: title + ' | Money | FocusFlow' }
}

export default async function MoneyPage({ params, searchParams }: Props) {
  const section = moneySection((await params).section)
  if (!(await getCurrentUser())) redirect('/auth/signin')

  switch (section) {
    case 'expenses': {
      const [expenses, quickAdd] = await Promise.all([getExpenses(), getQuickAddContext()])
      return (
        <>
          <MoneyHeader label="Transactions" description="Complete history, search, and quick natural-language entry." />
          <div className="money-tab-panel order-3 min-w-0 space-y-5">
            <QuickAddExpense {...quickAdd} />
            <ExpensesClient expenses={expenses} />
          </div>
        </>
      )
    }
    case 'categories': {
      const summary = await getMoneySummary()
      return (
        <>
          <MoneyHeader label="Categories" description="Spending distribution by category for the current month." />
          <div className="money-tab-panel order-3 min-w-0">
            <CategoriesClient categoryBreakdown={summary.categoryBreakdown} monthTotal={summary.monthTotal} />
          </div>
        </>
      )
    }
    case 'budgets': {
      const [summary, budgets] = await Promise.all([getMoneySummary(), getBudgets()])
      return (
        <>
          <MoneyHeader label="Budgets" description="Set monthly spending limits by category and track utilization." />
          <div className="money-tab-panel order-3 min-w-0">
            <BudgetClient budgets={budgets} categoryBreakdown={summary.categoryBreakdown} />
          </div>
        </>
      )
    }
    default: {
      const { month } = await searchParams
      const currentMonthKey = format(today(), 'yyyy-MM')
      const requestedMonth = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : currentMonthKey
      const [summary, { goals, streak }] = await Promise.all([getMoneySummary(requestedMonth), getMoneyGoalsAndStreak()])
      return (
        <MoneyDashboardClient initialSummary={summary} currentMonthKey={currentMonthKey} goals={goals} streak={streak} />
      )
    }
  }
}
