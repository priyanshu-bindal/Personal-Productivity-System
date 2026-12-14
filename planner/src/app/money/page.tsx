import { redirect } from 'next/navigation'
import { format } from 'date-fns'
import { getCurrentUser } from '@/lib/auth'
import { getMoneySummary } from '@/lib/money-actions'
import { getMoneyGoalsAndStreak } from '@/lib/money-goals-actions'
import { today } from '@/lib/expense-insights/data'
import { MoneyDashboardClient } from '@/components/money/MoneyDashboardClient'

export const metadata = {
  title: 'Money Dashboard | FocusFlow',
}

export default async function MoneyDashboard({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/auth/signin')

  const params = await searchParams
  const currentMonthKey = format(today(), 'yyyy-MM')
  const requestedMonth =
    params?.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : currentMonthKey

  const [summary, { goals, streak }] = await Promise.all([
    getMoneySummary(requestedMonth),
    getMoneyGoalsAndStreak(),
  ])

  return (
    <MoneyDashboardClient
      initialSummary={summary}
      currentMonthKey={currentMonthKey}
      goals={goals}
      streak={streak}
    />
  )
}
