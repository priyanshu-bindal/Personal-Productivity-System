import { cn } from '@/lib/utils'

const card = 'money-card min-w-0 space-y-4 rounded-2xl p-4 sm:p-5'

function Bar({ className }: { className: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-full bg-white/[0.065]', className)}>
      <span className="expense-insight-shimmer absolute inset-0 opacity-15" />
    </div>
  )
}

function Rows({ className }: { className?: string }) {
  return (
    <div className={cn(card, className)}>
      <Bar className="h-3 w-1/3" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-t border-white/5 pt-4">
          <Bar className="size-8 shrink-0" />
          <div className="flex-1 space-y-2">
            <Bar className={i % 2 ? 'h-3 w-1/3' : 'h-3 w-1/2'} />
            <Bar className="h-2 w-1/4" />
          </div>
          <Bar className="h-3 w-14" />
        </div>
      ))}
    </div>
  )
}

function Breakdown({ className }: { className: string }) {
  return (
    <div className={cn(card, className)}>
      <Bar className="h-3 w-2/5" />
      <Bar className="mx-auto aspect-square w-44 max-w-full after:absolute after:inset-4 after:rounded-full after:bg-[var(--money-surface)]" />
      <Bar className="h-2 w-full" />
    </div>
  )
}

function Panel({ path }: { path: string }) {
  switch (path) {
    case '/money/expenses':
      return (
        <div className="space-y-5">
          <div className={card}>
            <Bar className="h-4 w-28" />
            <Bar className="h-9 w-full" />
          </div>
          <div className="money-card grid grid-cols-2 gap-3 rounded-2xl p-4 sm:grid-cols-4">
            <Bar className="col-span-2 h-9" />
            <Bar className="h-9" />
            <Bar className="h-9" />
          </div>
          <Rows />
        </div>
      )
    case '/money/categories':
      return (
        <div className="grid gap-4 lg:grid-cols-12">
          <Breakdown className="lg:col-span-5" />
          <Rows className="lg:col-span-7" />
        </div>
      )
    case '/money/budgets':
      return (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={cn(card, 'min-h-[164px]')}>
              <Bar className="size-8" />
              <Bar className="h-4 w-1/2" />
              <Bar className="h-2" />
            </div>
          ))}
        </div>
      )
    default:
      return (
        <div className="money-overview">
          <div className="money-stack">
            <div className={cn(card, 'order-1 col-span-full')}>
              <Bar className="h-3 w-1/3" />
              <Bar className="h-12 w-2/5" />
              <Bar className="h-3 w-1/2" />
              <Bar className="h-60 rounded-xl" />
            </div>
            <Rows className="order-4 col-span-full" />
          </div>
          <div className="money-stack">
            <div className="order-2 grid grid-cols-2 gap-4">
              {[0, 1].map(i => (
                <div className={card} key={i}>
                  <Bar className="h-3 w-2/3" />
                  <Bar className="h-6 w-1/2" />
                  <Bar className="h-2 w-3/4" />
                </div>
              ))}
            </div>
            <div className={cn(card, 'order-3')}>
              <Bar className="h-4 w-1/3" />
              <Bar className="h-10 rounded-xl" />
            </div>
            <Breakdown className="order-5" />
          </div>
        </div>
      )
  }
}

export function MoneyTabSkeleton({ path }: { path: string }) {
  return (
    <div role="status" className="money-tab-skeleton pointer-events-none order-3 min-w-0">
      <span className="sr-only">Loading Money section…</span>
      <div aria-hidden="true">
        <Panel path={path} />
      </div>
    </div>
  )
}
