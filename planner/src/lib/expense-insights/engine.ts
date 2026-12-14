import { thresholds } from './config.ts'

export const kinds = ['need', 'want', 'mixed'] as const
export type Kind = typeof kinds[number]
export type Source = 'user' | 'ai' | 'rule'
export type ItemMemory = {
  normalized_description: string
  kind: Kind | null
  source: Source
  confidence: number
  muted: boolean
}
export type Expense = {
  id: string
  description: string
  amount: number
  category: string
  expense_date: string
  deleted_at?: string | null
  kind?: Kind | null
  kind_source?: Source | null
}
export type InsightCopy = { headline: string; body: string }
export type InsightStats = { count: number; total: number }
export type Insight = {
  kind: Kind
  message: string
  headline?: string
  body?: string
  stats?: InsightStats
  smartTip?: boolean
  goalNote?: string
  needsAI: boolean
  muted: boolean
}

export function normalize(description: string) {
  return description.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').trim().replace(/\s+/g, ' ')
}

export function itemKey(description: string) {
  const key = normalize(description).replace(/\s/g, '')
  return ['gilgappe', 'golgappe', 'golgappa', 'golgappay', 'panipuri'].includes(key) ? 'golgappe' : key
}

export function sameItem(a: string, b: string) {
  if (a === b) return true
  if (Math.min(a.length, b.length) < thresholds.fuzzyMinLength || Math.abs(a.length - b.length) > 1) return false
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a]
  let offset = 0
  for (let i = 0; i < shorter.length; i++) {
    if (shorter[i] === longer[i + (a.length === b.length ? 0 : offset)]) continue
    if (offset) return false
    offset = 1
    if (a.length !== b.length && shorter[i] !== longer[i + offset]) return false
  }
  return true
}

const dictionary: Record<Kind, { category: ExpenseCategory; items: string[] }[]> = {
  need: [
    { category: 'food', items: ['milk', 'doodh', 'atta', 'rice', 'dal', 'groceries', 'sabzi'] },
    { category: 'transport', items: ['bus', 'auto', 'metro'] },
    { category: 'bills', items: ['rent', 'electricity', 'recharge'] },
    { category: 'health', items: ['medicine'] },
    { category: 'education', items: ['school fees'] },
  ],
  want: [{ category: 'food', items: ['chips', 'cold drink', 'gol gappe', 'samosa', 'snacks', 'ice cream', 'chocolate', 'pizza', 'popcorn', 'soft drink'] }],
  mixed: [
    { category: 'food', items: ['coffee', 'chai', 'tea', 'takeaway'] },
    { category: 'shopping', items: ['clothes'] },
    { category: 'bills', items: ['mobile data'] },
  ],
}

export function classify(description: string, memories: ItemMemory[] = [], expense?: Pick<Expense, 'kind' | 'kind_source'>) {
  const key = itemKey(description)
  const matches = memories.filter(row => sameItem(key, row.normalized_description))
    .sort((a, b) => Number(b.source === 'user') - Number(a.source === 'user') ||
      Number(b.normalized_description === key) - Number(a.normalized_description === key))
  const memory = matches[0]
  const muted = matches.some(row => row.muted)
  const common = { key: memory?.normalized_description ?? key, muted }
  if (memory?.kind && memory.source === 'user') return { ...common, kind: memory.kind, source: memory.source, confidence: 1 }
  if (expense?.kind && expense.kind_source === 'user') return { ...common, kind: expense.kind, source: 'user' as const, confidence: 1 }
  if (memory?.kind) return { ...common, kind: memory.kind, source: memory.source, confidence: memory.confidence }
  for (const kind of kinds) {
    if (dictionary[kind].some(entry => dictionaryMatch(description, entry.items))) {
      return { ...common, kind, source: 'rule' as const, confidence: 0.9 }
    }
  }
  if (expense?.kind && expense.kind_source === 'ai') return { ...common, kind: expense.kind, source: 'ai' as const, confidence: 0.5 }
  return { ...common, kind: null, source: 'rule' as const, confidence: 0 }
}

export const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
export const sum = (rows: Expense[]) => rows.reduce((total, row) => total + Number(row.amount), 0)

const cents = (amount: number) => Math.round(amount * 100)

export function detectPatterns(expense: Expense, rows: Expense[], elapsedDays: number, budget?: number, claimedThresholds: number[] = []) {
  const monthRows = [...rows.filter(row => row.id !== expense.id && row.expense_date.slice(0, 7) === expense.expense_date.slice(0, 7)), expense]
  const categoryRows = monthRows.filter(row => row.category === expense.category)
  const repeated = monthRows.filter(row => sameItem(itemKey(row.description), itemKey(expense.description)))
  const priorAmounts = categoryRows.filter(row => row.id !== expense.id).map(row => Number(row.amount)).sort((a, b) => a - b)
  const middle = Math.floor(priorAmounts.length / 2)
  const median = priorAmounts.length ? (priorAmounts[middle] + priorAmounts[Math.floor((priorAmounts.length - 1) / 2)]) / 2 : 0
  const categoryTotal = sum(categoryRows)
  const monthlyTotal = sum(monthRows)
  const usedCents = categoryRows.reduce((total, row) => total + cents(Number(row.amount)), 0)
  const limitCents = cents(budget ?? 0)
  const categoryBudget = limitCents > 0 ? { limit: limitCents / 100, used: usedCents / 100 } : null
  const budgetThresholds = categoryBudget ? thresholds.budgetFractions.map(fraction => Math.round(fraction * 100))
    .filter(percent => !claimedThresholds.includes(percent) && usedCents * 100 >= limitCents * percent
      && (usedCents - cents(Number(expense.amount))) * 100 < limitCents * percent) : []
  return {
    repeatCount: repeated.length, repeatTotal: sum(repeated), monthlyTotal, categoryTotal,
    averageDaily: monthlyTotal / Math.max(1, elapsedDays), median,
    spike: median > 0 && Number(expense.amount) >= thresholds.spike * median,
    categoryBudget, budgetThresholds,
  }
}

export function shouldCallAI(classification: ReturnType<typeof classify>, patterns: ReturnType<typeof detectPatterns>, includeBudget = true) {
  return !classification.muted && classification.source !== 'user' &&
    (!classification.kind || (classification.kind === 'want' && patterns.repeatCount >= thresholds.repeat) ||
      patterns.spike || (includeBudget && patterns.budgetThresholds.length > 0))
}

export function displayTitle(value: string) {
  return value.trim().replace(/(^|[\s\-/])(\p{L})([\p{L}\p{M}]*)/gu,
    (_, separator: string, first: string, rest: string) => separator + first.toUpperCase() + rest.toLowerCase())
}

export function buildTemplateMessage(expense: Expense, kind: Kind, patterns: ReturnType<typeof detectPatterns>): InsightCopy {
  const amount = rupees(Number(expense.amount))
  const budget = patterns.categoryBudget
  if (budget && patterns.budgetThresholds.length > 0) {
    const category = displayTitle(expense.category)
    const used = rupees(budget.used)
    const limit = rupees(budget.limit)
    const headline = budget.used > budget.limit ? 'Over budget' : budget.used === budget.limit ? 'Budget reached' : 'Near the budget limit'
    return { headline: kind === 'need' ? 'Essential' : headline, body: `${category} spending is ${used} of your ${limit} budget this month.` }
  }
  if (kind === 'need') return { headline: 'Essential', body: 'Nothing to change here.' }
  if (kind === 'want') {
    if (patterns.repeatCount < 2) return { headline: 'Logged', body: 'A small treat. All good.' }
    const total = rupees(patterns.repeatTotal)
    if (patterns.repeatCount === 2) {
      return { headline: '2nd one this month', body: `That's ${total} so far. Skipping one next time keeps ${amount} in your pocket.` }
    }
    return { headline: 'Becoming a habit?', body: `That's ${total} so far. Try skipping one purchase this month to keep ${amount} in your pocket.` }
  }
  if (patterns.spike) return { headline: 'A bigger purchase', body: `This was ${amount}. The usual midpoint in this category is ${rupees(patterns.median)}.` }
  return { headline: '', body: '' }
}

export function buildInsight(expense: Expense, classification: ReturnType<typeof classify>, patterns: ReturnType<typeof detectPatterns>): Insight {
  const kind = classification.kind ?? 'mixed'
  const copy = classification.muted || classification.source === 'user'
    ? { headline: '', body: '' }
    : buildTemplateMessage(expense, kind, patterns)
  return {
    kind, muted: classification.muted, ...copy, message: copy.body,
    stats: { count: patterns.repeatCount, total: patterns.repeatTotal },
    needsAI: shouldCallAI(classification, patterns),
  }
}

export function safeToSpend(budgets: { category: string; monthly_limit: number }[], rows: Pick<Expense, 'category' | 'amount'>[], remainingDays: number) {
  const active = budgets.filter(budget => cents(Number(budget.monthly_limit)) > 0)
  if (active.length === 0) return null

  const categories = new Set(active.map(budget => budget.category.toLowerCase()))
  const limit = active.reduce((total, budget) => total + cents(Number(budget.monthly_limit)), 0)
  const used = rows.reduce((total, row) => categories.has(row.category.toLowerCase())
    ? total + cents(Number(row.amount)) : total, 0)
  const remaining = Math.max(0, limit - used)
  const days = Math.max(1, remainingDays)
  return {
    limit: limit / 100, used: used / 100, remaining: remaining / 100, days,
    amount: Math.floor(remaining / days) / 100,
    progress: Math.min(1, used / limit),
    nearLimit: used / limit >= thresholds.budgetFractions[0],
  }
}

export function overview(rows: Expense[], memories: ItemMemory[]) {
  const totals: Record<Kind, number> = { need: 0, want: 0, mixed: 0 }
  const wants = new Map<string, Expense[]>()
  for (const row of rows) {
    const classification = classify(row.description, memories, row)
    const kind = classification.kind ?? 'mixed'
    totals[kind] += Number(row.amount)
    if (kind !== 'want' || classification.muted || classification.source === 'user') continue
    const key = Array.from(wants.keys()).find(key => sameItem(key, classification.key)) ?? classification.key
    wants.set(key, [...(wants.get(key) ?? []), row])
  }
  const repeat = Array.from(wants.values()).filter(group => group.length >= thresholds.repeat).sort((a, b) => sum(b) - sum(a))[0]
  return { totals, saving: repeat ? sum(repeat) / repeat.length : 0, item: repeat?.[0].description.slice(0, thresholds.itemLength) ?? '' }
}

function dictionaryMatch(description: string, words: string[]) {
  const key = itemKey(description)
  const normalized = normalize(description)
  return words.some(word => sameItem(key, itemKey(word)) || ` ${normalized} `.includes(` ${word} `))
}

export const expenseCategories = ['food', 'transport', 'shopping', 'education', 'entertainment', 'bills', 'health', 'travel', 'personal', 'subscriptions', 'family', 'other'] as const
export type ExpenseCategory = typeof expenseCategories[number]
export const expensePayments = ['cash', 'upi', 'debit_card', 'credit_card', 'bank_transfer', 'other'] as const
export type ExpensePayment = typeof expensePayments[number]
export const paymentLabels: Record<ExpensePayment, string> = {
  cash: 'Cash', upi: 'UPI', debit_card: 'Debit Card', credit_card: 'Credit Card', bank_transfer: 'Bank Transfer', other: 'Other',
}
const kolkataDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
const dayMillis = 86_400_000
export const indiaDateKey = (instant: Date) => kolkataDate.format(instant)
const dayNumber = (key: string) => Date.parse(`${key}T00:00:00Z`) / dayMillis
export const previousDateKey = (key: string) => new Date((dayNumber(key) - 1) * dayMillis).toISOString().slice(0, 10)

export type QuickCategoryHint = { key: string; category: ExpenseCategory }
export type QuickExpense = {
  description: string; amount: number | null; category: ExpenseCategory | null; payment: ExpensePayment; date: string
}

export function parseQuickExpense(text: string, date: string, hints: QuickCategoryHint[] = []): QuickExpense {
  let item = text.trimEnd()
  let relativeDate: string | undefined
  let paymentWord: string | undefined
  for (let i = 0; i < 2; i++) {
    const dateMatch = !relativeDate && item.match(/\b(today|yesterday)\s*$/i)
    const paymentMatch = !paymentWord && item.match(/\b(upi|cash|credit card|debit card|card|bank transfer)\s*$/i)
    if (dateMatch) {
      relativeDate = dateMatch[1].toLowerCase()
      item = item.slice(0, dateMatch.index).trimEnd()
    } else if (paymentMatch) {
      paymentWord = paymentMatch[1].toLowerCase()
      item = item.slice(0, paymentMatch.index).trimEnd()
    } else break
  }
  const payment = paymentWord === 'card' ? 'credit_card' : (paymentWord?.replace(' ', '_') as ExpensePayment | undefined) ?? 'upi'
  const amounts = [...item.matchAll(/(?:^|\s)(?:(?:rs\.?|inr|\u20b9)\s*)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?=\s|$)/gi)]
  const amountToken = amounts.at(-1)
  const raw = amountToken?.[1] ?? ''
  const validGrouping = /^\d+(?:\.\d{1,2})?$|^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$|^\d{1,2}(?:,\d{2})*,\d{3}(?:\.\d{1,2})?$/.test(raw)
  const parsedAmount = validGrouping ? Number(raw.replace(/,/g, '')) : 0
  const amount = parsedAmount > 0 && parsedAmount <= 9_999_999_999.99 ? parsedAmount : null
  const description = amountToken && amount !== null
    ? (item.slice(0, amountToken.index) + ' ' + item.slice(amountToken.index! + amountToken[0].length)).trim().replace(/\s+/g, ' ')
    : item.trim()
  const itemMatch = hints.find(hint => hint.key === itemKey(description))
    ?? hints.find(hint => sameItem(hint.key, itemKey(description)))
  const category = itemMatch?.category ?? kinds.flatMap(kind => dictionary[kind]).find(entry => dictionaryMatch(description, entry.items))?.category ?? null
  return {
    description, amount, category, payment,
    date: relativeDate === 'yesterday' ? previousDateKey(date) : date,
  }
}

export function needsSmartParse(parsed: QuickExpense) {
  return parsed.amount === null || parsed.category === null
}

export type SavingsGoal = {
  id: string; name: string; target_amount: number; saved_amount: number; target_date: string | null
}
export const activeSavingsGoal = (goals: SavingsGoal[]) => goals.find(goal => Number(goal.saved_amount) < Number(goal.target_amount))

export function goalComparison(goal: SavingsGoal | undefined, expense: Expense, repeats: InsightStats, kind: Kind) {
  if (!goal || !activeSavingsGoal([goal]) || kind !== 'want' || repeats.count < 2) return ''
  const share = 100 * repeats.total / Number(goal.target_amount)
  const percent = share < 0.1 ? 'less than 0.1%' : `about ${share.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`
  return `${repeats.count} purchases of ${displayTitle(expense.description.slice(0, thresholds.itemLength))} came to ${rupees(repeats.total)}, ${percent} of your ${displayTitle(goal.name)} goal.`
}

export function mindfulStreak(rows: Expense[], memories: ItemMemory[], dailyLimit: number, today: string, settingsStart?: string) {
  const todayNumber = dayNumber(today)
  const wants = new Map<number, number>()
  let start = settingsStart ? dayNumber(settingsStart) : Infinity

  for (const row of rows) {
    if (row.deleted_at || row.expense_date > today) continue
    const day = dayNumber(row.expense_date)
    start = Math.min(start, day)
    if (classify(row.description, memories, row).kind === 'want') {
      wants.set(day, (wants.get(day) ?? 0) + cents(Number(row.amount)))
    }
  }

  if (start > todayNumber) return { current: 0, best: 0 }
  const breaks = [...wants.entries()].filter(([, spending]) => spending > cents(dailyLimit))
    .map(([day]) => day).sort((a, b) => a - b)
  let best = 0
  for (const day of breaks) {
    best = Math.max(best, day - start)
    start = day + 1
  }
  const current = todayNumber - start + 1
  return { current, best: Math.max(best, current) }
}

export const expenseChatPeriods = ['this_week', 'this_month', 'last_month'] as const
export type ExpenseChatPeriod = typeof expenseChatPeriods[number]
type ChatExpense = Pick<Expense, 'description' | 'amount' | 'category'>

export function expenseChatRange(date: string, period: ExpenseChatPeriod) {
  const current = new Date(date + 'T00:00:00Z')
  const year = current.getUTCFullYear()
  const month = current.getUTCMonth()
  const key = (time: number) => new Date(time).toISOString().slice(0, 10)
  if (period === 'last_month') return { from: key(Date.UTC(year, month - 1, 1)), to: key(Date.UTC(year, month, 0)) }
  if (period === 'this_week') {
    const daysSinceMonday = (current.getUTCDay() + 6) % 7
    return { from: key(current.getTime() - daysSinceMonday * dayMillis), to: date }
  }
  return { from: key(Date.UTC(year, month, 1)), to: date }
}

const chatTotal = (rows: ChatExpense[]) => rows.reduce((total, row) => total + cents(Number(row.amount)), 0) / 100
const chatLabel = (name: string) => displayTitle(name.replace(/\s+/g, ' ').slice(0, thresholds.itemLength))

export function spendingFacts(rows: ChatExpense[], from: string, to: string, category?: ExpenseCategory) {
  const label = category ? chatLabel(category) + ' spending' : 'Total spending'
  const period = from === to ? `on ${from}` : `from ${from} to ${to}`
  const matching = category ? rows.filter(row => row.category === category) : rows
  const total = `${label} ${period} was ${rupees(chatTotal(matching))} across ${matching.length} ${matching.length === 1 ? 'expense' : 'expenses'}.`
  if (category) return [total]
  const totals = new Map<string, number>()
  for (const row of matching) totals.set(row.category, (totals.get(row.category) ?? 0) + cents(Number(row.amount)))
  return [total, ...[...totals].sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => `${chatLabel(name)} spending ${period} was ${rupees(amount / 100)}.`)]
}

export function budgetFacts(
  budgets: { category: string; monthly_limit: number }[], rows: ChatExpense[], month: string,
) {
  const active = budgets.filter(budget => Number(budget.monthly_limit) > 0)
  if (!active.length) return [`You have no category budgets set for ${month}.`]
  const rollup = safeToSpend(active, rows, 1)
  const total = rollup ? `Across budgeted categories in ${month}, you used ${rupees(rollup.used)} of ${rupees(rollup.limit)}.` : ''
  return [total, ...active.map(budget => {
    const limit = Number(budget.monthly_limit)
    const used = chatTotal(rows.filter(row => row.category === budget.category))
    const balance = (cents(limit) - cents(used)) / 100
    const status = balance < 0 ? `${rupees(-balance)} over` : `${rupees(balance)} remaining`
    return `${chatLabel(budget.category)} budget for ${month}: ${rupees(used)} used of ${rupees(limit)}, ${status}.`
  })]
}

export function topItemFacts(rows: ChatExpense[], period: ExpenseChatPeriod) {
  const label = period.replaceAll('_', ' ')
  const grouped = new Map<string, { name: string; total: number; count: number }>()
  for (const row of rows) {
    const key = itemKey(row.description)
    if (!key) continue
    const groupKey = grouped.has(key) ? key : [...grouped.keys()].find(candidate => sameItem(candidate, key)) ?? key
    const group = grouped.get(groupKey) ?? { name: chatLabel(row.description), total: 0, count: 0 }
    group.total += cents(Number(row.amount))
    group.count++
    grouped.set(groupKey, group)
  }
  const top = [...grouped.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).slice(0, 5)
  if (!top.length) return [`No items were recorded ${label}.`]
  return top.map(group =>
    `${group.name} ${label}: ${rupees(group.total / 100)} across ${group.count} ${group.count === 1 ? 'purchase' : 'purchases'}.`)
}

export function goalProgressFacts(goals: SavingsGoal[]) {
  if (!goals.length) return ['You have no savings goals yet.']
  return goals.slice(0, 10).map(goal => {
    const saved = Number(goal.saved_amount)
    const target = Number(goal.target_amount)
    const balance = Math.max(0, (cents(target) - cents(saved)) / 100)
    const status = balance ? `${rupees(balance)} to go` : 'target reached'
    return `${chatLabel(goal.name)}: ${rupees(saved)} saved of ${rupees(target)}, ${status}.`
  })
}

