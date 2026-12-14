'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CircleHelp, Coins, EyeOff, Leaf, Sparkles } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { rememberExpenseItem } from '@/lib/money-actions'
import { kinds, rupees, type Insight, type Kind } from '@/lib/expense-insights/engine'

const labels: Record<Kind, string> = { need: 'Need', want: 'Want', mixed: 'Mixed' }
const colors = {
  need: { tone: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300', text: 'text-emerald-700 dark:text-emerald-300', bar: 'bg-emerald-500/80' },
  want: { tone: 'bg-amber-500/12 text-amber-800 dark:text-amber-300', text: 'text-amber-800 dark:text-amber-300', bar: 'bg-amber-500/80' },
  mixed: { tone: 'bg-sky-500/12 text-sky-700 dark:text-sky-300', text: 'text-sky-700 dark:text-sky-300', bar: 'bg-sky-500/80' },
}
type InsightRequest = { mode: 'instant' | 'explain' | 'summary'; result: Promise<Insight & { unavailable?: boolean }> }
const updating = new Map<string, InsightRequest>()
const insightEvent = 'focusflow-expense-insight'
type Update = { id: string; insight?: Insight; pending?: boolean }

function publish(update: Update) {
  window.dispatchEvent(new CustomEvent(insightEvent, { detail: update }))
}

export async function requestInsight(
  input: { mode: 'instant' | 'explain'; expenseId: string } | { mode: 'summary'; period: 'week' | 'month' },
  signal: AbortSignal,
): Promise<Insight & { unavailable?: boolean }> {
  const expenseId = 'expenseId' in input ? input.expenseId : undefined
  const pending = expenseId ? updating.get(expenseId) : undefined
  if (pending) {
    if (pending.mode === input.mode) return pending.result
    await pending.result.catch(() => undefined)
    signal.throwIfAborted()
    return requestInsight(input, signal)
  }
  const request = fetch('/api/expense-agent', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal,
  }).then(response => {
    if (!response.ok) throw new Error('Insight is unavailable')
    return response.json()
  })
  if (expenseId) updating.set(expenseId, { mode: input.mode, result: request })
  try {
    return await request
  } finally {
    if (expenseId) updating.delete(expenseId)
  }
}

function ClassificationControl({ kind, disabled, onChange }: { kind: Kind; disabled: boolean; onChange: (kind: Kind) => void }) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Expense classification</legend>
      <div className="relative grid grid-cols-3 rounded-xl border border-border/60 bg-muted/40 p-1">
        <div aria-hidden className="pointer-events-none absolute inset-1">
          <div className={`h-full w-1/3 rounded-lg border border-current/15 motion-safe:transition-transform motion-safe:duration-200 ${colors[kind].tone}`}
            style={{ transform: `translateX(${kinds.indexOf(kind) * 100}%)` }} />
        </div>
        {kinds.map(option => (
          <label key={option} className="relative cursor-pointer text-center text-xs font-medium has-aria-disabled:cursor-wait">
            <input className="peer sr-only" type="radio" name={name} value={option} checked={kind === option} aria-disabled={disabled} onChange={() => { if (!disabled) onChange(option) }} />
            <span className={`block rounded-lg px-1 py-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring ${kind === option ? colors[option].text : 'text-muted-foreground'}`}>{labels[option]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const ghost = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50'

function WhyAction({ id, insight }: { id: string; insight: Insight }) {
  const [answer, setAnswer] = useState<{ insight: Insight; message: string }>()
  const [pendingInsight, setPendingInsight] = useState<Insight>()
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [id, insight])

  async function explain() {
    if (answer?.insight === insight || (controller.current && !controller.current.signal.aborted)) return
    if (insight.muted) {
      setAnswer({ insight, message: 'Comments are paused for this item.' })
      return
    }
    const current = new AbortController()
    controller.current = current
    setPendingInsight(insight)
    try {
      const result = await requestInsight({ mode: 'explain', expenseId: id }, current.signal)
      if (!current.signal.aborted) setAnswer({ insight, message: result.message || (result.unavailable ? 'The explanation is temporarily unavailable.' : 'There’s nothing more to add for this expense.') })
    } catch {
      if (!current.signal.aborted) setAnswer({ insight, message: insight.message || 'The explanation is unavailable offline.' })
    } finally {
      if (controller.current === current) {
        controller.current = null
        setPendingInsight(undefined)
      }
    }
  }

  return (
    <Popover onOpenChange={open => { if (open) void explain() }}>
      <Tooltip>
        <TooltipTrigger render={<PopoverTrigger className={ghost} />}><Sparkles className="size-3.5" aria-hidden />Why?</TooltipTrigger>
        <TooltipContent className="motion-reduce:animate-none">See how this was classified</TooltipContent>
      </Tooltip>
      <PopoverContent className="max-w-[calc(100vw-2rem)] motion-reduce:animate-none" aria-live="polite">
        {pendingInsight === insight
          ? <div aria-label="Loading explanation" className="space-y-2 motion-safe:animate-pulse"><div className="h-2 rounded bg-muted" /><div className="h-2 w-3/4 rounded bg-muted" /></div>
          : <p>{answer?.insight === insight ? answer.message : ''}</p>}
      </PopoverContent>
    </Popover>
  )
}

function InsightCard({ id, insight, pending, onMute, saving, stagger = false }: {
  id: string; insight: Insight; pending: boolean; onMute: () => void; saving: boolean; stagger?: boolean
}) {
  const color = colors[insight.kind]
  const Icon = insight.kind === 'need' ? Leaf : insight.kind === 'want' ? Coins : CircleHelp
  const { count, total } = insight.stats ?? { count: 0, total: 0 }
  const dots = Math.min(count, 8)
  return (
    <section data-confirm-stage={stagger ? 'insight' : undefined} aria-busy={pending}
      className="relative min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-card pl-3.5 pr-3 pt-3.5 dark:bg-zinc-950/45">
      <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] ${color.bar}`} />
      {pending && <span aria-hidden className="expense-insight-shimmer absolute inset-x-0 top-0 h-px" />}
      <div className="flex items-start gap-2.5">
        <Icon className={`mt-0.5 size-4 shrink-0 ${color.text}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div aria-live="polite" className={stagger ? 'min-h-[7.5rem]' : 'min-h-[5.75rem]'}>
            <div key={insight.headline + insight.message} className="motion-safe:animate-in motion-safe:fade-in duration-200">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="break-words text-sm font-semibold text-foreground">{insight.headline || (pending ? 'Checking this expense' : 'Expense insight')}</p>
                {insight.smartTip && insight.message && <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${color.tone}`}><Sparkles className="size-2.5" aria-hidden />Smart tip</span>}
              </div>
              <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{insight.body ?? insight.message}</p>
            </div>
          </div>
          {count > 0 && (
            <div className="space-y-2 pb-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                <span>{count}x this month</span><span>{rupees(total)} total</span>
                {pending && <span role="status" aria-label="Thinking" className="inline-flex gap-1.5"><span className="expense-thinking-dot">&middot;</span><span className="expense-thinking-dot">&middot;</span><span className="expense-thinking-dot">&middot;</span></span>}
              </div>
              <div className="flex items-center gap-1.5" aria-hidden>
                {Array.from({ length: dots }, (_, i) => <span key={i} style={{ animationDelay: `${i * 55}ms` }} className={`expense-repeat-dot h-1 w-3 rounded-full ${i === dots - 1 ? 'expense-repeat-current' : 'opacity-45'} ${color.bar}`} />)}
                {count > dots && <span className="text-[10px] text-muted-foreground">+{count - dots}</span>}
              </div>
            </div>
          )}
        </div>
      </div>
      <div data-confirm-stage={stagger ? 'actions' : undefined} className="flex flex-wrap items-center gap-x-1 border-t border-border/55 py-1">
        <WhyAction id={id} insight={insight} />
        <Tooltip>
          <TooltipTrigger className={ghost} disabled={saving} onClick={onMute}><EyeOff className="size-3.5" aria-hidden />Don&apos;t comment on this</TooltipTrigger>
          <TooltipContent className="motion-reduce:animate-none">Pause future comments on this item</TooltipContent>
        </Tooltip>
      </div>
    </section>
  )
}

function useExpensePreference(id: string, insight: Insight, apply: (insight: Insight) => void, stop?: () => void) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  async function save(preference: Kind | 'mute' | 'resume') {
    if (saving || preference === insight.kind) return
    stop?.()
    setSaving(true)
    setStatus('')
    const updated = { ...insight, kind: preference === 'mute' || preference === 'resume' ? insight.kind : preference,
      muted: preference === 'mute' || (preference !== 'resume' && insight.muted), headline: '', body: '', message: '', smartTip: false, needsAI: false }
    apply(updated)
    try {
      await rememberExpenseItem(id, preference)
      publish({ id, insight: updated, pending: false })
      setStatus(preference === 'mute' ? 'Comments paused for this item.' : preference === 'resume' ? 'Comments resumed.' : 'Got it, I’ll remember this.')
      router.refresh()
    } catch {
      apply(insight)
      setStatus('Couldn’t save your preference. Please try again.')
    } finally {
      setSaving(false)
    }
  }
  return { saving, status, save }
}

export function ExpenseConfirmation({ id, insight: initial }: { id: string; insight: Insight }) {
  const [insight, setInsight] = useState(initial)
  const [pending, setPending] = useState(initial.needsAI)
  const controller = useRef<AbortController | null>(null)

  useEffect(() => {
    publish({ id, insight: initial, pending: initial.needsAI })
    if (!initial.needsAI) return
    const current = new AbortController()
    controller.current = current
    const timer = window.setTimeout(async () => {
      try {
        const result = await requestInsight({ mode: 'instant', expenseId: id }, current.signal)
        if (!current.signal.aborted && !result.unavailable) {
          const updated = { ...result, stats: result.stats ?? initial.stats }
          setInsight(updated)
          publish({ id, insight: updated, pending: false })
        }
      } catch {
        // Keep the local message when offline or canceled.
      } finally {
        if (!current.signal.aborted) setPending(false)
        publish({ id, pending: false })
      }
    }, 0)
    return () => {
      window.clearTimeout(timer)
      current.abort()
      publish({ id, pending: false })
    }
  }, [id, initial])

  const { saving, status, save } = useExpensePreference(id, insight, setInsight, () => {
    controller.current?.abort()
    setPending(false)
    publish({ id, pending: false })
  })

  return (
    <>
      <div data-confirm-stage="control">
        <ClassificationControl kind={insight.kind} disabled={saving} onChange={kind => void save(kind)} />
        <p className="mt-1 min-h-4 text-xs text-muted-foreground" aria-live="polite">{status}</p>
      </div>
      {!insight.muted && (insight.message || pending) && <InsightCard id={id} insight={insight} pending={pending} saving={saving} onMute={() => void save('mute')} stagger />}
    </>
  )
}

export function ExpenseRowCompanion({ id, description, insight: initial }: { id: string; description: string; insight: Insight }) {
  const [live, setLive] = useState<{ initial: Insight; insight: Insight }>()
  const [pending, setPending] = useState(false)
  const insight = live?.initial === initial ? live.insight : initial
  const { saving, status, save } = useExpensePreference(id, insight, next => setLive({ initial, insight: next }))

  useEffect(() => {
    const listener = (event: Event) => {
      const update = (event as CustomEvent<Update>).detail
      if (update.id !== id) return
      if (update.insight) setLive({ initial, insight: update.insight })
      if (update.pending !== undefined) setPending(update.pending)
    }
    window.addEventListener(insightEvent, listener)
    return () => window.removeEventListener(insightEvent, listener)
  }, [id, initial])

  const hasInsight = !insight.muted && !!(insight.message || pending)
  const color = colors[insight.kind]
  return (
    <div className="mt-1.5 max-w-sm space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Popover>
          <PopoverTrigger aria-label={`Change classification for ${description}. Current: ${labels[insight.kind]}`}
            className={`inline-flex items-center gap-1.5 rounded-full border border-current/15 px-2.5 py-1 text-xs font-medium hover:shadow-[0_0_10px_-5px_currentColor] focus-visible:outline-2 focus-visible:outline-ring ${color.tone}`}>
            <span className="size-1.5 rounded-full bg-current" aria-hidden />{labels[insight.kind]}
          </PopoverTrigger>
          <PopoverContent className="w-60 max-w-[calc(100vw-2rem)] motion-reduce:animate-none">
            <ClassificationControl kind={insight.kind} disabled={saving} onChange={kind => void save(kind)} />
            {insight.muted && <button type="button" className={ghost} disabled={saving} onClick={() => void save('resume')}>Resume comments</button>}
          </PopoverContent>
        </Popover>
        {insight.muted ? (
          <Popover>
            <PopoverTrigger className={ghost}><EyeOff className="size-3.5" aria-hidden />Muted</PopoverTrigger>
            <PopoverContent side="top" sideOffset={8} collisionAvoidance={{ side: 'shift', align: 'shift' }}
              className="w-max max-w-[calc(100vw-2rem)] motion-reduce:animate-none">
              <p>Comments are paused for this item.</p>
            </PopoverContent>
          </Popover>
        ) : !hasInsight && <WhyAction id={id} insight={insight} />}
      </div>
      {hasInsight && <InsightCard id={id} insight={insight} pending={pending} saving={saving} onMute={() => void save('mute')} />}
      <div aria-live="polite">{status && <p className="text-xs text-muted-foreground">{status}</p>}</div>
    </div>
  )
}
