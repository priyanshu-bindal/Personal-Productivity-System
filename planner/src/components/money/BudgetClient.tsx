'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { AlertTriangle, Check, Edit2, HelpCircle, Plus, Trash2, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { deleteBudget, setBudget } from '@/lib/money-actions'
import { AnimatedAmount } from './AnimatedAmount'
import { CategoryIcons } from './category-icons'
import { BentoCard } from './MoneyMotion'
import { cn } from '@/lib/utils'

const CATEGORIES = [
  'Food', 'Transport', 'Shopping', 'Education', 'Entertainment',
  'Bills', 'Health', 'Travel', 'Personal', 'Subscriptions', 'Family', 'Other',
]

export function BudgetClient({
  budgets,
  categoryBreakdown,
}: {
  budgets: { id: string; category: string; monthlyLimit: number }[]
  categoryBreakdown: { category: string; amount: number }[]
}) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [isPending, startTransition] = useTransition()
  const [editingCategory, setEditingCategory] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')

  const handleSave = (category: string) => {
    const limit = parseFloat(editValue)
    if (isNaN(limit) || limit <= 0) {
      alert('Please enter a valid budget amount.')
      return
    }

    startTransition(async () => {
      await setBudget(category, limit)
      setEditingCategory(null)
      router.refresh()
    })
  }

  const handleDelete = (id: string) => {
    startTransition(async () => {
      await deleteBudget(id)
      router.refresh()
    })
  }

  const getBudgetData = (category: string) => {
    const budget = budgets.find(
      (b) => b.category?.toLowerCase() === category.toLowerCase()
    )
    const spent =
      categoryBreakdown.find(
        (c) => c.category?.toLowerCase() === category.toLowerCase()
      )?.amount || 0
    return { budget, spent }
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {CATEGORIES.map((category, idx) => {
        const { budget, spent } = getBudgetData(category)
        const isEditing = editingCategory === category
        const Icon = CategoryIcons[category] || HelpCircle

        if (!budget && !isEditing) {
          return (
            <BentoCard
              key={category}
              index={idx}
              className="border-dashed border-white/10 bg-white/[0.015] p-5 flex flex-col items-center justify-center text-center space-y-3 min-h-[164px]"
            >
              <div className="inline-flex size-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300">
                <Icon className="size-4" aria-hidden />
              </div>
              <div>
                <div className="text-sm font-medium text-zinc-200">{category}</div>
                <div className="font-money-mono text-[11px] text-zinc-500 mt-0.5">
                  No monthly cap
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingCategory(category)
                  setEditValue('')
                }}
                className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
              >
                <Plus className="size-3" aria-hidden />
                Set Budget
              </button>
            </BentoCard>
          )
        }

        const limit = budget ? budget.monthlyLimit : 0
        const percentage = limit > 0 ? Math.round((spent / limit) * 100) : 0
        const isExceeded = percentage > 100
        const isNear = percentage >= 80 && !isExceeded

        return (
          <BentoCard
            key={category}
            index={idx}
            className={cn(
              'p-5 space-y-4',
              isExceeded && 'border-red-400/30'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex size-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-200 shrink-0">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="font-medium text-base text-white truncate">{category}</span>
              </div>

              {!isEditing && budget && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label={`Edit ${category} budget`}
                          onClick={() => {
                            setEditingCategory(category)
                            setEditValue(budget.monthlyLimit.toString())
                          }}
                          className="inline-flex size-7 items-center justify-center rounded-full text-zinc-500 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                        />
                      }
                    >
                      <Edit2 className="size-3.5" aria-hidden />
                    </TooltipTrigger>
                    <TooltipContent>Edit budget</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label={`Remove ${category} budget`}
                          disabled={isPending}
                          onClick={() => handleDelete(budget.id)}
                          className="inline-flex size-7 items-center justify-center rounded-full text-zinc-500 hover:bg-red-500/15 hover:text-red-300 transition-colors cursor-pointer"
                        />
                      }
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </TooltipTrigger>
                    <TooltipContent>Remove budget</TooltipContent>
                  </Tooltip>
                </div>
              )}
            </div>

            {isEditing ? (
              <div className="flex items-center gap-2 pt-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-money-display text-zinc-400 text-sm">
                    ₹
                  </span>
                  <Input
                    type="number"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    className="h-9 rounded-xl border-white/12 bg-white/[0.03] pl-7 font-money-display text-sm text-white"
                    placeholder="0.00"
                    autoFocus
                  />
                </div>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Save budget"
                        onClick={() => handleSave(category)}
                        disabled={isPending}
                        className="inline-flex size-9 items-center justify-center rounded-full bg-white text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
                      />
                    }
                  >
                    <Check className="size-4" aria-hidden />
                  </TooltipTrigger>
                  <TooltipContent>Save limit</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Cancel editing"
                        onClick={() => setEditingCategory(null)}
                        disabled={isPending}
                        className="inline-flex size-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                      />
                    }
                  >
                    <X className="size-4" aria-hidden />
                  </TooltipTrigger>
                  <TooltipContent>Cancel</TooltipContent>
                </Tooltip>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="font-money-display text-2xl font-semibold tracking-tight text-white">
                    <AnimatedAmount amount={spent} maximumFractionDigits={0} />
                  </div>
                  <div className="font-money-mono text-xs text-zinc-500">
                    / ₹{limit.toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                    <motion.div
                      className={cn(
                        'h-full rounded-full',
                        isExceeded
                          ? 'bg-red-400'
                          : isNear
                            ? 'bg-amber-400'
                            : 'bg-white'
                      )}
                      initial={reduceMotion ? false : { width: 0 }}
                      animate={{ width: `${Math.min(percentage, 100)}%` }}
                      transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-money-mono text-[11px]">
                    <span className="text-zinc-400 tabular-nums">{percentage}% used</span>
                    {isExceeded ? (
                      <span className="inline-flex items-center gap-1 text-red-300">
                        <AlertTriangle className="size-3" aria-hidden />
                        Over budget
                      </span>
                    ) : (
                      <span className="text-zinc-500 tabular-nums">
                        ₹{Math.max(0, limit - spent).toLocaleString('en-IN')} left
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </BentoCard>
        )
      })}
    </div>
  )
}
