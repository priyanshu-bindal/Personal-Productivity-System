'use client'

import Link from 'next/link'
import { useEffect, useOptimistic, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { LayoutGrid, Receipt, PieChart, Wallet } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { ExpenseChat } from './ExpenseChat'
import { MoneyTabSkeleton } from './MoneyTabSkeleton'

const tabs = [
  { name: 'Overview', href: '/money', icon: LayoutGrid },
  { name: 'Expenses', href: '/money/expenses', icon: Receipt },
  { name: 'Categories', href: '/money/categories', icon: PieChart },
  { name: 'Budgets', href: '/money/budgets', icon: Wallet },
]

export function MoneyNav() {
  const pathname = usePathname()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [selected, select] = useOptimistic(pathname)
  const [showLoader, setShowLoader] = useState(false)
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setShowLoader(true), 150)
    return () => {
      clearTimeout(timer)
      setShowLoader(false)
    }
  }, [pending])
  const reduceMotion = useReducedMotion()

  const navigation = (
    <div className="@container/nav order-2 flex min-w-0 flex-wrap items-center justify-between gap-2.5">
      <nav
        aria-label="Money sections"
        aria-busy={pending}
        className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-white/10 bg-zinc-950/90 p-1 scrollbar-none"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = selected === tab.href

          return (
            <Link
              key={tab.name}
              href={tab.href}
              prefetch={pathname !== tab.href}
              data-money-tab=""
              aria-current={pathname === tab.href ? 'page' : undefined}
              onNavigate={(event) => {
                event.preventDefault()
                if (selected === tab.href) return
                startTransition(() => {
                  select(tab.href)
                  router.push(tab.href, { scroll: false })
                })
              }}
              className={cn(
                'relative flex items-center gap-1.5 rounded-full px-1.5 py-1.5 text-[11px] @min-[20rem]/nav:px-2.5 @min-[20rem]/nav:text-xs @min-[28rem]/nav:px-3.5 font-medium whitespace-nowrap transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
                isActive ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="money-tab-active-indicator"
                  initial={false}
                  style={{ borderRadius: 999 }}
                  className="absolute inset-0 rounded-full bg-white shadow-sm"
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 420, damping: 34 }
                  }
                  aria-hidden
                />
              )}
              <Icon className="relative z-10 hidden size-3.5 @min-[28rem]/nav:block" aria-hidden />
              <span className="relative z-10">{tab.name}</span>
            </Link>
          )
        })}
      </nav>
      <ExpenseChat />
    </div>
  )

  return (
    <>
      {navigation}
      {pending && showLoader && <MoneyTabSkeleton path={selected} />}
    </>
  )
}
