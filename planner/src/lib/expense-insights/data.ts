import { createHash } from 'node:crypto'
import { endOfMonth, format, startOfMonth } from 'date-fns'
import type { createClient } from '@/lib/supabase/server'
import { buildInsight, classify, detectPatterns, expenseCategories, indiaDateKey, type Expense, type ExpenseCategory, type Insight, type ItemMemory, type QuickCategoryHint, type SavingsGoal } from './engine.ts'
import { similarityThreshold, type RecordRow } from './retrieval.ts'
import { normalize } from './engine.ts'

export async function loadEvidence(db: Database, owner: string, from: string, to: string, category?: string,
  search?: { term?:string; question:string }) {
  if (search && process.env.EXPENSE_RETRIEVAL === 'pgvector') {
    const params = { first_day:from, last_day:to, scope_category:category ?? null,
      search_text:normalize(search.term || search.question).slice(0,512),
      item_only:!!search.term, min_score:similarityThreshold() }
    const result = await loadAll<RecordRow>((start,end)=>db.rpc('expense_evidence',params)
      .order('expense_date').order('id').range(start,end))
    if (result.complete) return result
    console.warn('expense_retrieval',{outcome:'local_fallback'})
  }
  return loadAll<RecordRow>((start, end) => {
    const query = db.from('expenses').select('id,description,note,amount,category,expense_date,kind,kind_source')
      .eq('user_id', owner).is('deleted_at', null).gte('expense_date', from).lte('expense_date', to)
    if (category) query.eq('category', category)
    return query.order('expense_date').order('id').range(start, end)
  })
}

export type Database = Awaited<ReturnType<typeof createClient>>
export type StoredExpense = Expense & {
  payment_method?: string | null
  updated_at: string | null
  ai_feedback: { instant?: string; explain?: string; local?: string } | null
  ai_input_hash: string | null
}

export function encodeFeedback({ headline, body, message, stats, smartTip }: Insight) {
  return JSON.stringify({ headline, body: body ?? message, stats, smartTip })
}

export function decodeFeedback(value: string | undefined) {
  if (typeof value !== 'string') return { message: '' }
  try {
    const data = JSON.parse(value)
    if (typeof data?.body === 'string') {
      return {
        message: data.body, body: data.body,
        headline: typeof data.headline === 'string' ? data.headline : '',
        smartTip: data.smartTip === true,
        stats: typeof data.stats?.count === 'number' && typeof data.stats?.total === 'number'
          ? { count: data.stats.count, total: data.stats.total } : undefined,
      }
    }
  } catch {
    // Existing rows store plain text.
  }
  return { message: value, body: value }
}

export const expenseFields = 'id,description,amount,category,expense_date,payment_method,kind,kind_source,updated_at,ai_feedback,ai_input_hash'
export const hash = (input: unknown) => createHash('sha256').update(JSON.stringify(input)).digest('hex')

export function today() {
  return new Date(`${indiaDateKey(new Date())}T12:00:00`)
}

async function loadAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const results: T[] = []
  const size = 500
  for (let from = 0; ; from += size) {
    const { data, error } = await query(from, from + size - 1)
    if (error) return { rows: results, complete: false }
    results.push(...(data ?? []))
    if (!data || data.length < size) return { rows: results, complete: true }
  }
}

export function loadMemory(db: Database, userId: string) {
  return loadAll<ItemMemory>((from, to) => db.from('item_classifications').select('*')
    .eq('user_id', userId).order('normalized_description').range(from, to))
}

export function loadPeriod(db: Database, userId: string, start: Date, end: Date) {
  return loadAll<StoredExpense>((from, to) => db.from('expenses').select(expenseFields)
    .eq('user_id', userId).is('deleted_at', null).gte('expense_date', format(start, 'yyyy-MM-dd'))
    .lte('expense_date', format(end, 'yyyy-MM-dd')).order('expense_date', { ascending: false }).order('id').range(from, to))
}

export async function getExpenseInsight(db: Database, userId: string, expense: Expense) {
  const date = new Date(`${expense.expense_date}T12:00:00`)
  const month = format(startOfMonth(date), 'yyyy-MM-dd')
  const [period, memory, budget] = await Promise.all([
    loadPeriod(db, userId, startOfMonth(date), endOfMonth(date)),
    loadMemory(db, userId),
    db.from('budgets').select('monthly_limit').eq('user_id', userId).eq('category', expense.category)
      .eq('month', month).maybeSingle(),
  ])
  const classification = classify(expense.description, memory.rows, expense)
  const now = today()
  const elapsed = format(now, 'yyyy-MM') === format(date, 'yyyy-MM') ? now.getDate() : endOfMonth(date).getDate()
  const monthlyLimit = Number(budget.data?.monthly_limit)
  const milestones = monthlyLimit > 0 ? await db.from('expense_budget_milestones').select('threshold_percent')
    .eq('user_id', userId).eq('category', expense.category).eq('month', month) : null
  const claimed = milestones?.error ? [80, 100] : milestones?.data?.map(row => row.threshold_percent)
  const patterns = detectPatterns(expense, period.rows, elapsed, monthlyLimit, claimed)
  const insight = buildInsight(expense, classification, patterns)
  const complete = period.complete && memory.complete && !budget.error
  return { classification, patterns, insight: { ...insight, needsAI: complete && insight.needsAI }, rows: period.rows, memories: memory.rows, complete }
}

export async function loadSavingsGoals(db: Database, userId: string) {
  return loadAll<SavingsGoal>((from, to) => db.from('savings_goals').select('id,name,target_amount,saved_amount,target_date')
    .eq('user_id', userId).is('deleted_at', null).order('created_at', { ascending: false }).order('id').range(from, to))
}

export function loadMindfulHistory(db: Database, userId: string) {
  return loadAll<Expense>((from, to) => db.from('expenses').select('id,description,amount,category,expense_date,kind,kind_source')
    .eq('user_id', userId).is('deleted_at', null).order('expense_date').order('id').range(from, to))
}

export async function loadQuickAddContext(db: Database, userId: string) {
  const [recent, memories] = await Promise.all([
    db.from('expenses').select('id,description,category,kind,kind_source').eq('user_id', userId)
      .is('deleted_at', null).order('created_at', { ascending: false }).limit(250),
    loadMemory(db, userId),
  ])
  const hints = new Map<string, QuickCategoryHint>()
  for (const row of recent.data ?? []) {
    const category = row.category as ExpenseCategory
    if (!expenseCategories.includes(category)) continue
    const { key } = classify(row.description, memories.rows, row)
    if (!hints.has(key)) hints.set(key, { key, category })
  }
  return { date: indiaDateKey(new Date()), hints: [...hints.values()], complete: !recent.error && memories.complete }
}

export function loadChatExpenses(db: Database, userId: string, from: string, to: string, category?: ExpenseCategory) {
  return loadAll<Pick<Expense, 'description' | 'amount' | 'category'>>((start, end) => {
    const query = db.from('expenses').select('description,amount,category').eq('user_id', userId)
      .is('deleted_at', null).gte('expense_date', from).lte('expense_date', to)
    if (category) query.eq('category', category)
    return query.order('expense_date').order('id').range(start, end)
  })
}
