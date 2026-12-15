import { invalidateMoney } from '@/lib/money-cache'
import { endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns'
import { z } from 'zod'
import { getExpenseSession } from '@/lib/supabase/expense-session'
import { decodeFeedback, encodeFeedback, expenseFields, getExpenseInsight, hash, loadQuickAddContext, loadMemory, loadPeriod, today, type Database, type StoredExpense } from '@/lib/expense-insights/data'
import { buildTemplateMessage, classify, displayTitle, needsSmartParse, parseQuickExpense, overview, rupees, shouldCallAI, sum } from '@/lib/expense-insights/engine'
import { thresholds } from '@/lib/expense-insights/config'
import { askProvider, askQuickParse, quickParseOutput } from '@/lib/expense-insights/provider'

const body = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('instant'), expenseId: z.string().uuid() }),
  z.object({ mode: z.literal('explain'), expenseId: z.string().uuid() }),
  z.object({ mode: z.literal('quick_parse'), text: z.string().trim().min(1).max(160) }),
  z.object({ mode: z.literal('summary'), period: z.enum(['week', 'month']).default('week') }),
])

async function explainOrUpgrade(db: Database, userId: string, expense: StoredExpense, mode: 'instant' | 'explain', signal: AbortSignal) {
  const { classification, patterns, insight, rows, memories, complete } = await getExpenseInsight(db, userId, expense)
  const needExplanation = 'This fits under everyday essentials, so it counts toward needs.'
  const fallback = mode === 'explain'
    ? classification.muted ? 'Comments are paused for this item.'
      : classification.source === 'user' ? `You marked this item as ${insight.kind}.`
      : classification.kind === 'need' ? needExplanation
      : insight.message || (classification.kind ? 'This item can be essential or optional depending on how you use it.' : 'There is limited context for this item, so it is marked mixed for now.')
    : insight.message
  const result = { ...insight, headline: mode === 'explain' ? 'Why this classification?' : insight.headline, body: fallback, message: fallback, needsAI: false }
  if (classification.muted || classification.source === 'user' || !complete) return result

  const inputHash = hash([expense.description, Number(expense.amount), expense.category])
  const cached = expense.ai_input_hash === inputHash ? expense.ai_feedback : null
  if (typeof cached?.[mode] === 'string') return { ...result, ...decodeFeedback(cached[mode]) }
  if (mode === 'instant' && !insight.needsAI) return result

  const claim = !classification.kind
    ? `item:${hash(classification.key)}`
    : `${mode}:${expense.id}:${inputHash}`
  const budgetClaim = mode === 'instant' && patterns.budgetThresholds.length ? {
    month: expense.expense_date.slice(0, 7) + '-01', category: expense.category,
    thresholds: patterns.budgetThresholds, allowRegular: shouldCallAI(classification, patterns, false),
  } : undefined
  const { attempted, feedback } = await askProvider(userId, mode, claim, {
    mode, item: displayTitle(expense.description).slice(0, thresholds.itemLength),
    amount: Number(expense.amount), category: expense.category, known_kind: classification.kind,
    patterns, category_budget: patterns.categoryBudget,
    recent_items: rows.filter(row => row.id !== expense.id && !classify(row.description, memories, row).muted)
      .slice(0, thresholds.recentItems).map(row => displayTitle(row.description).slice(0, thresholds.itemLength)),
    corrections: memories.filter(memory => memory.source === 'user' && !memory.muted)
      .slice(0, 4).map(memory => ({ item: displayTitle(memory.normalized_description).slice(0, thresholds.itemLength), kind: memory.kind })),
  }, signal, budgetClaim).catch(() => ({ attempted: false, feedback: null }))
  if (!attempted) return result

  const kind = classification.kind ?? feedback?.kind ?? 'mixed'
  if (!classification.kind) {
    await db.from('item_classifications').upsert({
      user_id: userId, normalized_description: classification.key, kind,
      source: feedback ? 'ai' : 'rule', confidence: feedback?.confidence ?? 0,
    }, { onConflict: 'user_id,normalized_description', ignoreDuplicates: true })
    await invalidateMoney(userId)
  }

  // Refresh both the user preference and expense before publishing any provider result.
  const [memory, current] = await Promise.all([
    loadMemory(db, userId),
    db.from('expenses').select(expenseFields).eq('user_id', userId).eq('id', expense.id).is('deleted_at', null).maybeSingle(),
  ])
  if (!current.data || !memory.complete) return result
  const row = current.data as StoredExpense
  if (inputHash !== hash([row.description, Number(row.amount), row.category])) return { ...result, message: '', body: '', headline: '' }
  const latest = classify(row.description, memory.rows, row)
  if (latest.muted || latest.source === 'user') {
    return { ...result, kind: latest.kind ?? kind, muted: latest.muted, message: '', body: '', headline: '' }
  }
  const resolved = latest.kind ?? kind
  const template = mode === 'explain' && resolved === 'need'
    ? { headline: 'Essential', body: needExplanation }
    : buildTemplateMessage(row, resolved, patterns)
  const useFeedback = !!feedback?.body && resolved !== 'need' && resolved === kind
  const copy = useFeedback ? { headline: feedback.headline, body: feedback.body }
    : feedback || resolved !== insight.kind ? template : { headline: result.headline ?? '', body: fallback }
  const upgraded = { ...result, ...copy, message: copy.body, kind: resolved, smartTip: useFeedback && !!copy.body }

  const { data: saved } = await db.rpc('save_expense_ai_feedback', {
    expense_id: row.id, expected_description: row.description, expected_amount: Number(row.amount),
    expected_category: row.category, item_key: latest.key, input_hash: inputHash,
    feedback_mode: mode, feedback_message: encodeFeedback(upgraded), resolved_kind: resolved,
    resolved_source: latest.source,
  })
  if (saved) await invalidateMoney(userId)
  return saved ? upgraded : { ...result, kind: resolved, headline: '', body: '', message: '' }
}

async function summarize(db: Database, userId: string, period: 'week' | 'month', signal: AbortSignal) {
  const startedAt = new Date().toISOString()
  const now = today()
  const start = period === 'week' ? startOfWeek(now, { weekStartsOn: 1 }) : startOfMonth(now)
  const end = period === 'week' ? endOfWeek(now, { weekStartsOn: 1 }) : endOfMonth(now)
  const key = format(start, 'yyyy-MM-dd')
  const [expenses, memory, cached] = await Promise.all([
    loadPeriod(db, userId, start, end),
    loadMemory(db, userId),
    db.from('ai_insights').select('payload').eq('user_id', userId).eq('period_type', period).eq('period_key', key).maybeSingle(),
  ])
  const rows = expenses.rows
  if (!expenses.complete || !memory.complete) return { message: 'Spending insights are temporarily unavailable.', kind: 'mixed', needsAI: false }
  const { totals } = overview(rows, memory.rows)
  const fallback = rows.length
    ? `You logged ${rows.length} ${rows.length === 1 ? 'expense' : 'expenses'} totaling ${rupees(sum(rows))} this ${period}.`
    : `No expenses logged this ${period} yet.`
  const fingerprint = hash(rows.map(row => [row.id, row.updated_at, row.expense_date, row.description, row.amount, row.category]))
  if (cached.data?.payload?.fingerprint === fingerprint) return cached.data.payload.result
  const { feedback, attempted } = rows.length ? await askProvider(userId, `summary_${period}`,
    `summary:${period}:${key}:${fingerprint}`, { period, expense_count: rows.length, total: sum(rows), totals }, signal)
    .catch(() => ({ feedback: null, attempted: false })) : { feedback: null, attempted: false }
  const summaryBody = feedback?.body || fallback
  const result = { headline: feedback?.headline || '', body: summaryBody, message: summaryBody, kind: 'mixed', needsAI: false }
  if (attempted || !rows.length) {
    await db.rpc('cache_expense_ai_summary', {
      summary_type: period, summary_key: key, summary_count: rows.length,
      summary_payload: { fingerprint, result }, started_at: startedAt,
    })
  }
  return result
}

async function smartParse(db: Database, userId: string, text: string, signal: AbortSignal) {
  const { date, hints } = await loadQuickAddContext(db, userId)
  const local = parseQuickExpense(text, date, hints)
  if (!needsSmartParse(local)) return { draft: local }

  const claim = `quick_parse:${hash(text)}`
  const cached = await db.from('ai_usage_log').select('quick_parse_result')
    .eq('user_id', userId).eq('claim_key', claim).maybeSingle()
  if (cached.error) return { draft: local, unavailable: true }
  const stored = quickParseOutput.safeParse(cached.data?.quick_parse_result)
  const model = stored.success ? stored.data : cached.data ? null
    : (await askQuickParse(userId, claim, text, signal).catch(() => ({ feedback: null }))).feedback
  if (!model) return { draft: local, unavailable: true }

  return { draft: {
    ...local,
    description: model.description || local.description,
    amount: local.amount ?? (model.amount === null ? null : Math.round(model.amount * 100) / 100 || null),
    category: local.category ?? model.category,
  } }
}

export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Invalid expense companion request' }, { status: 400 })
  try {
    const session = await getExpenseSession(request)
    if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const { db, user } = session
    const input = parsed.data
    if (input.mode === 'quick_parse') return Response.json(await smartParse(db, user.id, input.text, request.signal))
    if (input.mode === 'summary') return Response.json(await summarize(db, user.id, input.period, request.signal))

    const { data, error } = await db.from('expenses').select(expenseFields)
      .eq('id', input.expenseId).eq('user_id', user.id).is('deleted_at', null).maybeSingle()
    if (!error && !data) return Response.json({ error: 'Expense not found' }, { status: 404 })
    if (data) return Response.json(await explainOrUpgrade(db, user.id, data as StoredExpense, input.mode, request.signal))
  } catch (error) {
    console.error('Expense companion request failed', error instanceof Error ? error.name : 'Unknown error')
  }
  return Response.json({ kind: 'mixed', message: '', needsAI: false, unavailable: true })
}
