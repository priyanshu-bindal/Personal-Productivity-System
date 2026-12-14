'use client'

import { useMemo, useState } from 'react'
import { format, isAfter, startOfMonth, subDays } from 'date-fns'
import { Search, X } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { AnimatedAmount } from './AnimatedAmount'
import { ExpenseList, type ListExpense } from './ExpenseList'
import { BentoCard, SegmentedControl } from './MoneyMotion'

type RangeFilter = 'all' | 'month' | '30d' | '7d'

const RANGE_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'month', label: 'This Month' },
  { value: '30d', label: '30 Days' },
  { value: '7d', label: '7 Days' },
] as const

export function ExpensesClient({ expenses }: { expenses: ListExpense[] }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string>('all')
  const [payment, setPayment] = useState<string>('all')
  const [range, setRange] = useState<RangeFilter>('all')

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const e of expenses) if (e.category) set.add(e.category)
    return Array.from(set).sort()
  }, [expenses])

  const payments = useMemo(() => {
    const set = new Set<string>()
    for (const e of expenses) if (e.paymentMethod) set.add(e.paymentMethod)
    return Array.from(set).sort()
  }, [expenses])

  const filtered = useMemo(() => {
    const now = new Date()
    const monthStart = startOfMonth(now)
    const d30 = subDays(now, 30)
    const d7 = subDays(now, 7)
    const q = search.trim().toLowerCase()

    return expenses.filter((item) => {
      if (category !== 'all' && item.category !== category) return false
      if (payment !== 'all' && item.paymentMethod !== payment) return false

      if (range !== 'all') {
        const d = new Date(item.expense_date ? `${item.expense_date}T12:00:00` : item.date)
        if (range === 'month' && format(d, 'yyyy-MM') !== format(monthStart, 'yyyy-MM')) return false
        if (range === '30d' && !isAfter(d, d30)) return false
        if (range === '7d' && !isAfter(d, d7)) return false
      }

      if (q) {
        const hay = `${item.description} ${item.category} ${item.paymentMethod ?? ''} ${item.note ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [expenses, category, payment, range, search])

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, e) => sum + Number(e.amount), 0),
    [filtered]
  )

  const hasFilters = search.trim() !== '' || category !== 'all' || payment !== 'all' || range !== 'all'

  return (
    <div className="space-y-4">
      <BentoCard index={0} className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-zinc-500"
              aria-hidden
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, category, or note…"
              aria-label="Search expenses"
              className="h-9 w-full rounded-full border border-white/10 bg-white/[0.03] pl-9 pr-9 text-xs sm:text-sm text-white placeholder:text-zinc-600 focus:border-white/25 focus:outline-none transition-colors"
            />
            {search && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex size-5 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                    />
                  }
                >
                  <X className="size-3" aria-hidden />
                </TooltipTrigger>
                <TooltipContent>Clear search</TooltipContent>
              </Tooltip>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              options={RANGE_OPTIONS}
              value={range}
              onChange={setRange}
              layoutId="money-expenses-range"
              ariaLabel="Date range filter"
              size="xs"
            />

            <Select value={category} onValueChange={(v) => v && setCategory(v)}>
              <SelectTrigger className="h-8 w-[138px] rounded-full border-white/10 bg-zinc-950/90 text-xs text-zinc-200">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent className="border-white/12 bg-[#121216] text-zinc-100">
                <SelectItem value="all">All Categories</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={payment} onValueChange={(v) => v && setPayment(v)}>
              <SelectTrigger className="h-8 w-[132px] rounded-full border-white/10 bg-zinc-950/90 text-xs text-zinc-200">
                <SelectValue placeholder="Payment" />
              </SelectTrigger>
              <SelectContent className="border-white/12 bg-[#121216] text-zinc-100">
                <SelectItem value="all">All Methods</SelectItem>
                {payments.map((pm) => (
                  <SelectItem key={pm} value={pm}>
                    {pm}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
          <div className="flex items-center gap-3 font-money-mono text-xs text-zinc-400">
            <span>
              <strong className="text-zinc-200 font-medium">{filtered.length}</strong>{' '}
              {filtered.length === 1 ? 'record' : 'records'}
            </span>
            <span className="text-zinc-600">·</span>
            <span>
              Total{' '}
              <strong className="font-money-display text-sm font-semibold text-white">
                <AnimatedAmount amount={filteredTotal} maximumFractionDigits={0} />
              </strong>
            </span>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setCategory('all')
                setPayment('all')
                setRange('all')
              }}
              className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-money-mono text-[10px] uppercase tracking-wider text-zinc-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </BentoCard>

      <BentoCard index={1} className="p-4 sm:p-5">
        <ExpenseList expenses={filtered} showDate={true} />
      </BentoCard>
    </div>
  )
}
