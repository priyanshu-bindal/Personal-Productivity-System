'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { LayoutGrid, Receipt, PieChart, Wallet } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { ExpenseChat } from './ExpenseChat'

const tabs = [
  { name: 'Overview', href: '/money', icon: LayoutGrid },
  { name: 'Expenses', href: '/money/expenses', icon: Receipt },
  { name: 'Categories', href: '/money/categories', icon: PieChart },
  { name: 'Budgets', href: '/money/budgets', icon: Wallet },
]

export function MoneyNav() {
  const pathname = usePathname()
  const reduceMotion = useReducedMotion()

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5">
      <nav
        aria-label="Money sections"
        className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-white/10 bg-zinc-950/90 p-1 scrollbar-none"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = pathname === tab.href

          return (
            <Link
              key={tab.name}
              href={tab.href}
              className={cn(
                'relative flex items-center gap-1.5 rounded-full px-3 py-1.5 sm:px-3.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
                isActive ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="money-tab-active-indicator"
                  className="absolute inset-0 rounded-full bg-white shadow-sm"
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 420, damping: 34 }
                  }
                  aria-hidden
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden />
              <span className="relative z-10">{tab.name}</span>
            </Link>
          )
        })}
      </nav>
      <ExpenseChat />
    </div>
  )
}
