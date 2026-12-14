import type { ReactNode } from 'react'
import { DashboardActionButtons } from './DashboardActionButtons'

export function MoneyHeader({ label, description, children }: {
  label: string
  description: string
  children?: ReactNode
}) {
  return (
    <header className="order-1 flex flex-col gap-4 @min-[44rem]:flex-row @min-[44rem]:items-center @min-[44rem]:justify-between">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <h1 className="font-money-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">Money</h1>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-money-mono text-[10px] uppercase tracking-wider text-zinc-400">
            {label}
          </span>
        </div>
        <p className="mt-1 text-xs sm:text-sm text-zinc-400">{description}</p>
      </div>
      <div className="flex min-h-[38px] flex-wrap items-center gap-2.5 @min-[44rem]:shrink-0">
        {children ?? <DashboardActionButtons />}
      </div>
    </header>
  )
}
