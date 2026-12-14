'use client'

import { useState, type FormEvent } from 'react'
import { Flame } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { rupees } from '@/lib/expense-insights/engine'
import { saveDailyWantsLimit } from '@/lib/money-goals-actions'
import { cn } from '@/lib/utils'

export function MindfulStreakCard({
  streak,
  className,
}: {
  streak: { current: number; best: number; limit: number } | null
  className?: string
}) {
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setStatus('')
    try {
      await saveDailyWantsLimit(Number(new FormData(event.currentTarget).get('limit')))
      setStatus('Daily limit updated.')
    } catch {
      setStatus('Couldn’t save the limit. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={cn('money-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4', className)}>
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-amber-300">
              <Flame className="size-3.5" aria-hidden />
            </span>
            <h3 className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
              Mindful Streak
            </h3>
          </div>
        </div>

        {streak ? (
          <>
            <dl className="grid grid-cols-2 gap-2.5">
              {[
                ['Current', streak.current],
                ['Best', streak.best],
              ].map(([label, count]) => (
                <div
                  key={label}
                  className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"
                >
                  <dt className="font-money-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    {label}
                  </dt>
                  <dd className="mt-1 font-money-display text-2xl font-semibold text-white tabular-nums">
                    {count}{' '}
                    <span className="font-money-mono text-[11px] font-normal text-zinc-500">
                      {count === 1 ? 'day' : 'days'}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Counts days when wants stay within{' '}
              <span className="font-money-mono text-zinc-200">{rupees(streak.limit)}</span>.
            </p>
          </>
        ) : (
          <p className="text-xs text-zinc-500">Your mindful streak is temporarily unavailable.</p>
        )}
      </div>

      {streak && (
        <div className="space-y-2 border-t border-white/[0.07] pt-3">
          <form onSubmit={save} className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-[11px] text-zinc-400">
              <span className="font-money-mono text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Daily wants limit (₹)
              </span>
              <Input
                key={streak.limit}
                name="limit"
                type="number"
                inputMode="decimal"
                defaultValue={streak.limit}
                min="0"
                max="9999999999.99"
                step="0.01"
                required
                className="h-9 rounded-xl border-white/10 bg-white/[0.03] font-money-mono text-xs text-white"
              />
            </label>
            <button
              type="submit"
              disabled={saving}
              className="h-9 shrink-0 rounded-xl border border-white/12 bg-white/[0.05] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white hover:text-zinc-950 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </form>
          {status && (
            <p aria-live="polite" className="text-[11px] text-zinc-400">
              {status}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
