'use client'

import { useState, type FormEvent } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { activeSavingsGoal, displayTitle, rupees, type SavingsGoal } from '@/lib/expense-insights/engine'
import { addToSavingsGoal, deleteSavingsGoal, saveSavingsGoal } from '@/lib/money-goals-actions'
import { AnimatedAmount } from './AnimatedAmount'
import { cn } from '@/lib/utils'

type GoalDialog = { mode: 'create' } | { mode: 'edit' | 'add' | 'delete'; goal: SavingsGoal }
const titles = {
  create: 'New savings goal',
  edit: 'Edit savings goal',
  add: 'Add to savings goal',
  delete: 'Delete savings goal',
}

export function SavingsGoalsCard({
  goals,
  className,
}: {
  goals: SavingsGoal[] | null
  className?: string
}) {
  const reduceMotion = useReducedMotion()
  const [dialog, setDialog] = useState<GoalDialog | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const active = goals && activeSavingsGoal(goals)
  const selected = dialog && 'goal' in dialog ? dialog.goal : undefined

  function open(next: GoalDialog) {
    setError('')
    setDialog(next)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dialog || saving) return
    const fields = new FormData(event.currentTarget)
    setSaving(true)
    setError('')
    try {
      if (dialog.mode === 'delete') await deleteSavingsGoal(dialog.goal.id)
      else if (dialog.mode === 'add') await addToSavingsGoal(dialog.goal.id, Number(fields.get('amount')))
      else {
        await saveSavingsGoal(
          {
            name: String(fields.get('name') ?? ''),
            target_amount: Number(fields.get('amount')),
            target_date: String(fields.get('date') ?? '') || null,
          },
          selected?.id
        )
      }
      setDialog(null)
    } catch {
      setError('Couldn’t save that change. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={cn('money-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4', className)}>
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300">
              <Target className="size-3.5" aria-hidden />
            </span>
            <h3 className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
              Savings Goals
            </h3>
          </div>
          {goals && (
            <button
              type="button"
              onClick={() => open({ mode: 'create' })}
              className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus className="size-3" aria-hidden />
              New goal
            </button>
          )}
        </div>

        {goals === null ? (
          <p className="text-xs text-zinc-500">Savings goals are temporarily unavailable.</p>
        ) : goals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-4 text-center space-y-2">
            <p className="text-xs text-zinc-400">Set a target to track what you’re saving toward.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {goals.map((goal) => {
              const saved = Number(goal.saved_amount)
              const target = Number(goal.target_amount)
              const progress = Math.min(100, (100 * saved) / Math.max(1, target))
              return (
                <div
                  key={goal.id}
                  className="space-y-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <h4 className="truncate text-sm font-medium text-white">
                        {displayTitle(goal.name)}
                      </h4>
                      {goal.id === active?.id && (
                        <span className="rounded-full border border-white/15 bg-white/[0.08] px-2 py-0.5 font-money-mono text-[9px] uppercase tracking-wider text-zinc-200">
                          Active
                        </span>
                      )}
                      {progress >= 100 && (
                        <span className="font-money-mono text-[10px] text-emerald-300">
                          Reached
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label={`Edit ${goal.name}`}
                              onClick={() => open({ mode: 'edit', goal })}
                              className="inline-flex size-7 items-center justify-center rounded-full text-zinc-500 hover:bg-white/10 hover:text-zinc-200 transition-colors cursor-pointer"
                            />
                          }
                        >
                          <Pencil className="size-3" aria-hidden />
                        </TooltipTrigger>
                        <TooltipContent>Edit goal</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label={`Delete ${goal.name}`}
                              onClick={() => open({ mode: 'delete', goal })}
                              className="inline-flex size-7 items-center justify-center rounded-full text-zinc-500 hover:bg-red-500/15 hover:text-red-300 transition-colors cursor-pointer"
                            />
                          }
                        >
                          <Trash2 className="size-3" aria-hidden />
                        </TooltipTrigger>
                        <TooltipContent>Delete goal</TooltipContent>
                      </Tooltip>
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-money-display text-lg font-semibold text-white tabular-nums">
                      <AnimatedAmount amount={saved} maximumFractionDigits={0} />
                      <span className="ml-1.5 font-money-mono text-[11px] font-normal text-zinc-500">
                        / {rupees(target)}
                      </span>
                    </p>
                    <span className="font-money-mono text-[11px] text-zinc-400 tabular-nums">
                      {Math.round(progress)}%
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={`${displayTitle(goal.name)} progress`}
                    aria-valuenow={Math.floor(progress)}
                    className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
                  >
                    <motion.div
                      className={cn(
                        'h-full rounded-full',
                        progress >= 100 ? 'bg-emerald-400' : 'bg-white'
                      )}
                      initial={reduceMotion ? false : { width: '0%' }}
                      animate={{ width: `${progress}%` }}
                      transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {goal.target_date ? (
                      <p className="font-money-mono text-[10px] text-zinc-500">
                        Target{' '}
                        <time dateTime={goal.target_date}>
                          {new Intl.DateTimeFormat('en-IN', {
                            dateStyle: 'medium',
                            timeZone: 'UTC',
                          }).format(new Date(goal.target_date))}
                        </time>
                      </p>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={() => open({ mode: 'add', goal })}
                      className="rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
                    >
                      + Contribute
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Dialog open={dialog !== null} onOpenChange={(isOpen) => { if (!isOpen && !saving) setDialog(null) }}>
        <DialogContent className="rounded-2xl border-white/12 bg-[#0d0d10] text-zinc-100 motion-reduce:animate-none">
          {dialog && (
            <>
              <DialogHeader>
                <DialogTitle className="font-money-display">{titles[dialog.mode]}</DialogTitle>
              </DialogHeader>
              <form key={dialog.mode + (selected?.id ?? '')} onSubmit={submit} className="space-y-4">
                {dialog.mode === 'delete' ? (
                  <p className="text-sm text-zinc-400">
                    Delete <span className="text-white font-medium">{displayTitle(dialog.goal.name)}</span>?
                  </p>
                ) : (
                  <>
                    {dialog.mode !== 'add' && (
                      <div className="grid gap-2">
                        <Label htmlFor="savings-name" className="text-xs text-zinc-400">Name</Label>
                        <Input
                          id="savings-name"
                          name="name"
                          defaultValue={selected?.name}
                          required
                          maxLength={80}
                          className="rounded-xl border-white/10 bg-white/[0.03]"
                        />
                      </div>
                    )}
                    <div className="grid gap-2">
                      <Label htmlFor="savings-amount" className="text-xs text-zinc-400">
                        {dialog.mode === 'add' ? 'Amount to add (₹)' : 'Target amount (₹)'}
                      </Label>
                      <Input
                        id="savings-amount"
                        name="amount"
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        step="0.01"
                        max="9999999999.99"
                        defaultValue={dialog.mode === 'edit' ? selected?.target_amount : undefined}
                        required
                        className="rounded-xl border-white/10 bg-white/[0.03] font-money-display"
                      />
                    </div>
                    {dialog.mode !== 'add' && (
                      <div className="grid gap-2">
                        <Label htmlFor="savings-date" className="text-xs text-zinc-400">Target date (optional)</Label>
                        <Input
                          id="savings-date"
                          name="date"
                          type="date"
                          defaultValue={selected?.target_date ?? ''}
                          className="rounded-xl border-white/10 bg-white/[0.03] font-money-mono text-xs"
                        />
                      </div>
                    )}
                  </>
                )}
                {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
                <DialogFooter className="border-white/10 bg-transparent">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => setDialog(null)}
                    className="rounded-full"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={saving}
                    className="rounded-full bg-white text-zinc-950 hover:bg-zinc-200"
                  >
                    {saving
                      ? 'Saving…'
                      : dialog.mode === 'delete'
                        ? 'Delete goal'
                        : dialog.mode === 'add'
                          ? 'Add amount'
                          : 'Save goal'}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
