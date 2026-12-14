'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { format } from 'date-fns'
import { HelpCircle, MoreVertical, Pencil, Trash2 } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { deleteExpense } from '@/lib/money-actions'
import type { Insight } from '@/lib/expense-insights/engine'
import { CategoryIcons } from './category-icons'
import { ExpenseRowCompanion } from './ExpenseCompanion'
import { MoneyEmptyState } from './MoneyEmptyState'
import { AddExpenseModal, type EditableExpense } from './AddExpenseModal'
import { cn } from '@/lib/utils'

export type ListExpense = {
  id: string
  description: string
  amount: number
  category: string
  date: Date
  expense_date?: string
  paymentMethod: string | null
  note?: string | null
  companion: Insight
}

export function ExpenseList({
  expenses,
  showDate = false,
  compact = false,
  preview = false,
  onMutated,
}: {
  expenses: ListExpense[]
  showDate?: boolean
  compact?: boolean
  preview?: boolean
  onMutated?: () => void
}) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [, startTransition] = useTransition()
  const [editing, setEditing] = useState<EditableExpense | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const handleDelete = (id: string) => {
    if (!confirm('Are you sure you want to delete this expense?')) return
    setDeletingId(id)
    startTransition(async () => {
      try {
        await deleteExpense(id)
        router.refresh()
        onMutated?.()
      } finally {
        setDeletingId(null)
      }
    })
  }

  if (expenses.length === 0) {
    return (
      <MoneyEmptyState
        iconName="Receipt"
        title="No expenses logged yet"
        description="Log your spending to keep track of your personal budget."
        minHeight="min-h-[190px]"
        showGrid={false}
      />
    )
  }

  return (
    <>
      <div className="@container/ledger">
        {/* Mobile & Compact Card List */}
        <div className={cn(
          'space-y-2',
          showDate && '@min-[37rem]/ledger:hidden',
          preview && 'money-dark-scrollbar max-h-[38rem] overflow-y-auto'
        )}>
          <AnimatePresence initial={false}>
            {expenses.map((expense) => {
              const Icon = CategoryIcons[expense.category] || HelpCircle
              const isDeleting = deletingId === expense.id
              return (
                <motion.div
                  key={expense.id}
                  layout={reduceMotion ? false : 'position'}
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: isDeleting ? 0.45 : 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="rounded-xl border border-white/[0.07] bg-white/[0.02] hover:border-white/15 transition-colors"
                >
                  <div className="p-3 sm:p-3.5 flex items-start gap-3">
                    <div className="size-9 rounded-full border border-white/10 bg-white/[0.04] text-zinc-200 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="size-4" aria-hidden />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm text-zinc-100 truncate">
                        {expense.description}
                      </p>
                      <div className="flex flex-wrap items-center font-money-mono text-[11px] text-zinc-500 gap-x-1.5 gap-y-0.5 mt-0.5">
                        <span className="text-zinc-400">{expense.category}</span>
                        <span>·</span>
                        <span>{expense.paymentMethod || 'Other'}</span>
                        {showDate && (
                          <>
                            <span>·</span>
                            <span>
                              {format(
                                new Date(expense.expense_date ? `${expense.expense_date}T12:00:00` : expense.date),
                                'MMM d'
                              )}
                            </span>
                          </>
                        )}
                      </div>
                      {!compact && (
                        <ExpenseRowCompanion
                          id={expense.id}
                          description={expense.description}
                          insight={expense.companion}
                        />
                      )}
                    </div>
                    <div className="text-right shrink-0 flex items-center gap-1">
                      <span className="font-money-display font-semibold text-sm sm:text-base text-white tabular-nums">
                        ₹{Number(expense.amount).toLocaleString('en-IN')}
                      </span>
                      <DropdownMenu>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <DropdownMenuTrigger
                                aria-label={`Actions for ${expense.description}`}
                                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-full size-7 inline-flex items-center justify-center text-zinc-500 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                              />
                            }
                          >
                            <MoreVertical className="size-3.5" aria-hidden />
                          </TooltipTrigger>
                          <TooltipContent>Transaction actions</TooltipContent>
                        </Tooltip>
                        <DropdownMenuContent align="end" className="border-white/12 bg-[#121216] text-zinc-100">
                          <DropdownMenuItem
                            onClick={() => setEditing(expense)}
                            className="cursor-pointer"
                          >
                            <Pencil className="mr-2 size-3.5" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-red-400 focus:text-red-300 focus:bg-red-500/10 cursor-pointer"
                            onClick={() => handleDelete(expense.id)}
                          >
                            <Trash2 className="mr-2 size-3.5" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>

        {/* Desktop View: Clean Monochrome Table */}
        <div
          className={cn(
            'overflow-x-auto rounded-xl border border-white/[0.08] bg-white/[0.015]',
            preview && 'money-dark-scrollbar max-h-[38rem]',
            showDate ? 'hidden @min-[37rem]/ledger:block' : 'hidden'
          )}
        >
          <table className="w-full text-sm text-left">
            <thead className={cn(
              'border-b border-white/[0.08] font-money-mono text-[10px] uppercase tracking-wider text-zinc-500',
              preview ? 'sticky top-0 z-10 bg-[#151517]' : 'bg-white/[0.02]'
            )}>
              <tr>
                <th className="px-4 py-2.5 font-medium">Description</th>
                <th className="px-3 py-2.5 font-medium">Category</th>
                <th className="px-3 py-2.5 font-medium">Payment</th>
                <th className="px-3 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                <th className="px-2 py-2.5 font-medium w-[44px]" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              <AnimatePresence initial={false}>
                {expenses.map((expense) => {
                  const Icon = CategoryIcons[expense.category] || HelpCircle
                  const isDeleting = deletingId === expense.id
                  const displayDate = format(
                    new Date(expense.expense_date ? `${expense.expense_date}T12:00:00` : expense.date),
                    'MMM d, yyyy'
                  )
                  return (
                    <motion.tr
                      key={expense.id}
                      layout={reduceMotion ? false : 'position'}
                      initial={reduceMotion ? false : { opacity: 0 }}
                      animate={{ opacity: isDeleting ? 0.45 : 1 }}
                      exit={reduceMotion ? undefined : { opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className="hover:bg-white/[0.03] transition-colors group"
                    >
                      <td className="px-4 py-3 font-medium text-zinc-100">
                        <p className="wrap-anywhere leading-snug">{expense.description}</p>
                        {!compact && (
                          <ExpenseRowCompanion
                            id={expense.id}
                            description={expense.description}
                            insight={expense.companion}
                          />
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2 text-xs text-zinc-300">
                          <span className="inline-flex size-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300">
                            <Icon className="size-3" aria-hidden />
                          </span>
                          <span>{expense.category}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="inline-flex rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-0.5 font-money-mono text-[11px] text-zinc-400">
                          {expense.paymentMethod || 'Other'}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap font-money-mono text-xs text-zinc-500">
                        {displayDate}
                      </td>
                      <td className="px-4 py-3 font-money-display font-semibold text-right text-white tabular-nums whitespace-nowrap">
                        ₹{Number(expense.amount).toLocaleString('en-IN')}
                      </td>
                      <td className="px-2 py-3 text-right">
                        <DropdownMenu>
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <DropdownMenuTrigger
                                  aria-label={`Actions for ${expense.description}`}
                                  className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-full size-7 inline-flex items-center justify-center text-zinc-500 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                                />
                              }
                            >
                              <MoreVertical className="size-3.5" aria-hidden />
                            </TooltipTrigger>
                            <TooltipContent>Edit or delete</TooltipContent>
                          </Tooltip>
                          <DropdownMenuContent align="end" className="border-white/12 bg-[#121216] text-zinc-100">
                            <DropdownMenuItem
                              onClick={() => setEditing(expense)}
                              className="cursor-pointer"
                            >
                              <Pencil className="mr-2 size-3.5" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-red-400 focus:text-red-300 focus:bg-red-500/10 cursor-pointer"
                              onClick={() => handleDelete(expense.id)}
                            >
                              <Trash2 className="mr-2 size-3.5" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </motion.tr>
                  )
                })}
              </AnimatePresence>
            </tbody>
          </table>
        </div>
      </div>

      <AddExpenseModal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        expense={editing}
        onSuccess={onMutated}
      />
    </>
  )
}
