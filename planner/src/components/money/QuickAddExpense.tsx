'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Sparkles } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  displayTitle, expenseCategories, expensePayments, indiaDateKey, needsSmartParse, parseQuickExpense, paymentLabels, rupees,
  type ExpenseCategory, type ExpensePayment, type QuickCategoryHint, type QuickExpense,
} from '@/lib/expense-insights/engine'
import { addExpense } from '@/lib/money-actions'

const field = 'min-w-0 space-y-1 rounded-xl border border-white/[0.08] bg-white/[0.025] px-2.5 py-1.5 font-money-mono text-[10px] uppercase tracking-wider text-zinc-500'
const select = 'block h-7 w-full min-w-0 rounded-md bg-transparent px-1 font-sans text-xs font-medium text-zinc-100 focus-visible:outline-2 focus-visible:outline-white/40'

export function QuickAddExpense({ date, hints }: { date: string; hints: QuickCategoryHint[] }) {
  const router = useRouter()
  const [text, setText] = useState('')
  const [overrides, setOverrides] = useState<Partial<QuickExpense>>({})
  const [saving, setSaving] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [status, setStatus] = useState('')
  const [goalNote, setGoalNote] = useState('')
  const smartRequest = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const entered = text.trim()
  const parsed = parseQuickExpense(text, entered ? indiaDateKey(new Date()) : date, hints)
  const draft = { ...parsed, ...overrides }
  const needsHelp = !!entered && needsSmartParse(parsed) && needsSmartParse(draft)

  useEffect(() => () => smartRequest.current?.abort(), [])

  function stopParsing() {
    smartRequest.current?.abort()
    setParsing(false)
  }

  function edit<K extends keyof QuickExpense>(key: K, value: QuickExpense[K]) {
    stopParsing()
    setOverrides((previous) => ({ ...previous, [key]: value }))
  }

  async function smartParse() {
    if (parsing || !needsHelp) return
    const controller = new AbortController()
    smartRequest.current = controller
    setParsing(true)
    setStatus('')
    try {
      const response = await fetch('/api/expense-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'quick_parse', text: entered }),
        signal: controller.signal,
      })
      const result = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok || result.unavailable || !result.draft) {
        setStatus('Smart Parse is unavailable. You can edit the preview and save it.')
        return
      }
      setOverrides((previous) => ({ ...result.draft, ...previous }))
      setStatus('Review the suggestion before saving.')
    } catch {
      if (!controller.signal.aborted) setStatus('Smart Parse is unavailable. You can edit the preview and save it.')
    } finally {
      if (!controller.signal.aborted) setParsing(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (
      !entered ||
      !draft.description.trim() ||
      draft.amount === null ||
      !Number.isFinite(draft.amount) ||
      draft.amount < 0.01 ||
      draft.amount > 9_999_999_999.99 ||
      !draft.category ||
      !draft.date
    ) {
      setStatus('Add an item, a valid amount, a category, and a date before saving.')
      return
    }

    stopParsing()
    setSaving(true)
    setStatus('')
    setGoalNote('')
    try {
      const { expense, insight } = await addExpense({
        description: draft.description.trim(),
        amount: draft.amount,
        date: draft.date,
        paymentMethod: paymentLabels[draft.payment],
        category: draft.category,
      })
      setText('')
      setOverrides({})
      setStatus(`${displayTitle(expense.description)} · ${rupees(Number(expense.amount))} recorded.`)
      setGoalNote(insight.goalNote ?? '')
      router.refresh()
    } catch {
      setStatus('Couldn’t add the expense. Please try again.')
    } finally {
      setSaving(false)
      input.current?.focus()
    }
  }

  return (
    <div className="money-card rounded-2xl p-4 sm:p-5 min-w-0">
      <div className="flex items-center gap-2 mb-3">
        <span className="inline-flex size-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300">
          <Plus className="size-3.5" aria-hidden />
        </span>
        <h3 className="font-money-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
          Quick Natural Entry
        </h3>
      </div>

      <form onSubmit={save} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Input
            ref={input}
            aria-label="Quick expense"
            placeholder="e.g. cold drink 30 upi or metro 45"
            value={text}
            maxLength={160}
            readOnly={saving}
            className="min-w-0 flex-1 h-9 rounded-full border-white/10 bg-white/[0.03] px-4 text-sm text-white placeholder:text-zinc-600 focus-visible:border-white/30 focus-visible:ring-0"
            onChange={(event) => {
              stopParsing()
              setText(event.target.value)
              setOverrides({})
              setStatus('')
              setGoalNote('')
            }}
          />
          <button
            type="submit"
            disabled={!entered || saving}
            className="h-9 rounded-full bg-white px-4 text-xs font-medium text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-40 cursor-pointer shrink-0"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>

        {entered && (
          <fieldset disabled={saving} className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-5">
            <legend className="sr-only">Editable expense preview</legend>
            <label className={field}>
              Item
              <Input
                aria-label="Item"
                className="h-7 border-0 bg-transparent px-1 font-sans text-xs font-medium text-zinc-100 focus-visible:ring-0"
                maxLength={120}
                value={overrides.description ?? displayTitle(parsed.description)}
                onChange={(event) => edit('description', event.target.value)}
              />
            </label>
            <label className={field}>
              Amount (₹)
              <Input
                aria-label="Amount"
                className="h-7 border-0 bg-transparent px-1 font-money-display text-xs font-semibold text-white focus-visible:ring-0"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                max="9999999999.99"
                value={draft.amount ?? ''}
                onChange={(event) =>
                  edit('amount', event.target.value === '' ? null : Number(event.target.value))
                }
              />
            </label>
            <label className={field}>
              Category
              <select
                aria-label="Category"
                className={select}
                value={draft.category ?? ''}
                onChange={(event) => edit('category', (event.target.value as ExpenseCategory) || null)}
              >
                <option value="" className="bg-zinc-900">Choose…</option>
                {expenseCategories.map((category) => (
                  <option key={category} value={category} className="bg-zinc-900">
                    {displayTitle(category)}
                  </option>
                ))}
              </select>
            </label>
            <label className={field}>
              Payment
              <select
                aria-label="Payment"
                className={select}
                value={draft.payment}
                onChange={(event) => edit('payment', event.target.value as ExpensePayment)}
              >
                {expensePayments.map((payment) => (
                  <option key={payment} value={payment} className="bg-zinc-900">
                    {paymentLabels[payment]}
                  </option>
                ))}
              </select>
            </label>
            <label className={field}>
              Date
              <Input
                aria-label="Date"
                className="h-7 border-0 bg-transparent px-1 font-money-mono text-xs text-zinc-100 focus-visible:ring-0"
                type="date"
                value={draft.date}
                onChange={(event) => edit('date', event.target.value)}
              />
            </label>
          </fieldset>
        )}

        {needsHelp && (
          <button
            type="button"
            disabled={parsing || saving}
            onClick={() => void smartParse()}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="size-3.5" aria-hidden />
            {parsing ? 'Parsing…' : 'Smart parse'}
          </button>
        )}

        <div aria-live="polite" className="space-y-1 text-xs text-zinc-400">
          {status && <p>{status}</p>}
          {goalNote && <p className="text-emerald-300/90">{goalNote}</p>}
        </div>
      </form>
    </div>
  )
}
