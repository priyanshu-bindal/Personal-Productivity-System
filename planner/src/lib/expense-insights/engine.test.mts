import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { activeSavingsGoal, budgetFacts, expenseChatRange, goalProgressFacts, spendingFacts, topItemFacts, buildInsight, buildTemplateMessage, classify, detectPatterns, displayTitle, goalComparison, indiaDateKey, itemKey, mindfulStreak, needsSmartParse, normalize, overview, parseQuickExpense, safeToSpend, sameItem, shouldCallAI, type Expense, type ItemMemory } from './engine.ts'

const expense: Expense = { id: 'current', description: 'Chips', amount: 20, category: 'food', expense_date: '2026-12-11' }
const previous = (id: string, fields: Partial<Expense> = {}): Expense => ({ ...expense, id, ...fields })
const correction = (fields: Partial<ItemMemory> = {}): ItemMemory =>
  ({ normalized_description: 'chips', kind: 'need', source: 'user', confidence: 1, muted: false, ...fields })

test('normalizes punctuation, spacing, case and Unicode descriptions', () => {
  assert.equal(normalize('  MILK,   packet! '), 'milk packet')
  assert.equal(normalize('  दूध! '), 'दूध')
  assert.equal(normalize('Tea-stand'), 'teastand')
})

test('matches spelling variants and rejects unrelated items', () => {
  assert.equal(itemKey('Gil gappe'), itemKey('golgappe'))
  assert.equal(classify('Gol gappe').kind, 'want')
  assert.equal(sameItem(itemKey('Gil gappe'), itemKey('Gol gappe')), true)
  assert.equal(sameItem('samosaa', 'samosa'), true)
  assert.equal(sameItem('samoxa', 'samosa'), true)
  assert.equal(sameItem('samboa', 'samosa'), false)
  assert.equal(sameItem('milk', 'silk'), false)
})

test('resolves user correction, cache, dictionary and unknown in order', () => {
  const ai = correction({ source: 'ai', kind: 'mixed', confidence: 0.8 })
  assert.equal(classify('chips', [ai, correction()]).kind, 'need')
  assert.equal(classify('chips', [ai]).kind, 'mixed')
  assert.equal(classify('chips').kind, 'want')
  assert.equal(classify('buffalo milk').kind, 'need')
  assert.equal(classify('unlisted item').kind, null)
})

test('calculates repeat totals, category baseline and average for the selected month', () => {
  const patterns = detectPatterns(expense, [
    expense, previous('first'), previous('second', { amount: 40 }),
    previous('other', { category: 'travel', description: 'Train', amount: 100 }),
    previous('last-month', { expense_date: '2026-11-30', amount: 999 }),
  ], 10)
  assert.equal(patterns.repeatCount, 3)
  assert.equal(patterns.repeatTotal, 80)
  assert.equal(patterns.categoryTotal, 80)
  assert.equal(patterns.monthlyTotal, 180)
  assert.equal(patterns.averageDaily, 18)
  assert.equal(patterns.median, 30)
  assert.equal(patterns.spike, false)
})

test('calls AI for unknowns or at the configured repeat, spike, and budget thresholds', () => {
  const chips = classify('chips')
  const before = [previous('one')]
  assert.equal(shouldCallAI(chips, detectPatterns(expense, before, 11)), false)
  assert.equal(shouldCallAI(chips, detectPatterns(expense, [...before, previous('two')], 11)), true)
  assert.equal(shouldCallAI(classify('fig jam'), detectPatterns(expense, [], 11)), true)
  assert.equal(shouldCallAI(chips, detectPatterns({ ...expense, amount: 39.99 }, before, 11)), false)
  assert.equal(shouldCallAI(chips, detectPatterns({ ...expense, amount: 40 }, before, 11)), true)
  assert.equal(shouldCallAI(chips, detectPatterns(expense, before, 11, 50)), true)
  assert.equal(shouldCallAI(chips, detectPatterns(expense, before, 11, 51)), false)
  const milk = { ...expense, description: 'Milk', amount: 40 }
  assert.equal(shouldCallAI(classify('Milk'), detectPatterns(milk, [{ ...milk, id: 'milk-first' }], 11)), false)
})

test('acknowledges a first want without offering a suggestion', () => {
  const drink = { ...expense, description: 'Cold drink', amount: 30 }
  const patterns = detectPatterns(drink, [{ ...drink, id: 'last-month', expense_date: '2026-11-30' }], 11)
  assert.deepEqual(buildTemplateMessage(drink, 'want', patterns), { headline: 'Logged', body: 'A small treat. All good.' })
})

test('offers a concrete suggestion on the second want using actual spending', () => {
  const patterns = detectPatterns(expense, [previous('first', { amount: 25 })], 11)
  assert.deepEqual(buildTemplateMessage(expense, 'want', patterns), {
    headline: '2nd one this month',
    body: "That's ₹45 so far. Skipping one next time keeps ₹20 in your pocket.",
  })
})

test('keeps repeated needs to a plain acknowledgement', () => {
  const milk = { ...expense, description: 'Milk', amount: 40 }
  const patterns = detectPatterns(milk, [{ ...milk, id: 'first' }], 11)
  assert.deepEqual(buildTemplateMessage(milk, 'need', patterns), { headline: 'Essential', body: 'Nothing to change here.' })
})

test('offers one concrete alternative after three purchases and exposes the actual stats', () => {
  const patterns = detectPatterns(expense, [previous('first', { amount: 25 }), previous('second', { amount: 15 })], 11)
  const insight = buildInsight(expense, classify(expense.description), patterns)
  assert.equal(insight.headline, 'Becoming a habit?')
  assert.equal(insight.body, "That's ₹60 so far. Try skipping one purchase this month to keep ₹20 in your pocket.")
  assert.deepEqual(insight.stats, { count: 3, total: 60 })
  assert.equal(insight.needsAI, true)
})

test('formats display titles without changing stored descriptions', () => {
  const description = 'cOLD drink'
  assert.equal(displayTitle(description), 'Cold Drink')
  assert.equal(description, 'cOLD drink')
})

test('keeps muted and corrected items quiet even at a threshold', () => {
  const patterns = detectPatterns(expense, [previous('one'), previous('two')], 11)
  for (const memory of [correction(), correction({ source: 'rule', kind: null, muted: true })]) {
    const classification = classify('chips', [memory])
    const insight = buildInsight(expense, classification, patterns)
    assert.equal(insight.needsAI, false)
    assert.equal(insight.message, '')
  }
})

test('uses the actual mean price of a repeated want as a possible saving', () => {
  const rows = [expense, previous('one', { amount: 30 }), previous('two', { amount: 40 })]
  assert.deepEqual(overview(rows, []), { totals: { need: 0, want: 90, mixed: 0 }, saving: 30, item: 'Chips' })
  assert.equal(overview(rows, [correction()]).saving, 0)
})

test('tracks exact budget crossings and ignores claimed milestones', () => {
  const milk = { ...expense, description: 'Milk', amount: 0.1 }
  const classification = classify('Milk')
  const previousMilk = { ...milk, id: 'first', amount: 0.7 }
  const crossing = detectPatterns(milk, [previousMilk], 11, 1)
  assert.deepEqual(crossing.categoryBudget, { used: 0.8, limit: 1 })
  assert.deepEqual(crossing.budgetThresholds, [80])
  assert.equal(shouldCallAI(classification, crossing), true)
  assert.equal(shouldCallAI(classification, crossing, false), false)
  const claimed = detectPatterns(milk, [previousMilk], 11, 1, [80])
  assert.equal(shouldCallAI(classification, claimed), false)
  assert.deepEqual(detectPatterns({ ...milk, amount: 0.3 }, [previousMilk], 11, 1).budgetThresholds, [80, 100])
  assert.deepEqual(detectPatterns({ ...milk, amount: 0.3 }, [previousMilk], 11, 1, [80]).budgetThresholds, [100])
  assert.deepEqual(detectPatterns(milk, [previousMilk], 11).categoryBudget, null)
  assert.equal(buildTemplateMessage(milk, 'need', crossing).body, 'Food spending is \u20b90.8 of your \u20b91 budget this month.')
})

test('splits remaining budget across inclusive days and uses only budgeted categories', () => {
  const budgets = [{ category: 'food', monthly_limit: 100 }, { category: 'travel', monthly_limit: 30 }]
  const rows = [expense, previous('travel', { category: 'travel', amount: 29.99 }), previous('other', { category: 'other', amount: 999 })]
  assert.deepEqual(safeToSpend(budgets, rows, 3), {
    limit: 130, used: 49.99, remaining: 80.01, days: 3, amount: 26.67,
    progress: 4999 / 13000, nearLimit: false,
  })
  assert.equal(safeToSpend(budgets, rows, 1)?.amount, 80.01)
  assert.equal(safeToSpend([], rows, 3), null)
})

test('uses the amber state at 80 percent and floors exhausted budgets at zero', () => {
  const budget = [{ category: 'food', monthly_limit: 25 }]
  assert.equal(safeToSpend(budget, [expense], 4)?.nearLimit, true)
  assert.equal(safeToSpend(budget, [expense], 4)?.amount, 1.25)
  const overBudget = safeToSpend(budget, [expense, previous('first')], 4)
  assert.equal(overBudget?.amount, 0)
  assert.equal(overBudget?.progress, 1)
})

test('parses Indian quick expense inputs with the dictionary and editable defaults', () => {
  const date = '2026-12-11'
  assert.deepEqual(parseQuickExpense('chai 10', date), { description: 'chai', amount: 10, category: 'food', payment: 'upi', date })
  assert.deepEqual(parseQuickExpense('auto 60 cash', date), { description: 'auto', amount: 60, category: 'transport', payment: 'cash', date })
  assert.deepEqual(parseQuickExpense('Rs 120 groceries', date), { description: 'groceries', amount: 120, category: 'food', payment: 'upi', date })
  assert.deepEqual(parseQuickExpense('milk 40 yesterday card', date), { description: 'milk', amount: 40, category: 'food', payment: 'credit_card', date: '2026-12-10' })
  assert.equal(parseQuickExpense('groceries \u20b91,25,000.50 today', date).amount, 125000.5)
  assert.equal(parseQuickExpense('groceries 1,,,000', date).amount, null)
  assert.equal(parseQuickExpense('milk 40 yesterday', '2026-01-01').date, '2025-12-31')
})

test('reuses learned categories and only offers Smart Parse when amount or category is missing', () => {
  const date = '2026-12-11'
  assert.equal(needsSmartParse(parseQuickExpense('chai 10', date)), false)
  assert.equal(needsSmartParse(parseQuickExpense('chai cash', date)), true)
  assert.equal(needsSmartParse(parseQuickExpense('workspace 599 upi', date)), true)
  const parsed = parseQuickExpense('workspace 599 upi', date, [{ key: 'workspace', category: 'subscriptions' }])
  assert.equal(parsed.category, 'subscriptions')
  assert.equal(needsSmartParse(parsed), false)
})

test('compares repeated wants to the actual target of the first unfinished goal', () => {
  const goal = { id: 'trip', name: 'goa trip', target_amount: 2250, saved_amount: 250, target_date: null }
  const finished = { ...goal, id: 'finished', saved_amount: goal.target_amount }
  assert.equal(activeSavingsGoal([finished, goal]), goal)
  assert.equal(goalComparison(goal, { ...expense, description: 'cold drink' }, { count: 3, total: 90 }, 'want'),
    '3 purchases of Cold Drink came to \u20b990, about 4% of your Goa Trip goal.')
  assert.equal(goalComparison(undefined, expense, { count: 3, total: 90 }, 'want'), '')
  assert.equal(goalComparison(finished, expense, { count: 3, total: 90 }, 'want'), '')
  assert.equal(goalComparison(goal, expense, { count: 1, total: 30 }, 'want'), '')
  assert.equal(goalComparison(goal, expense, { count: 3, total: 90 }, 'need'), '')
})

test('counts empty days once tracking starts and ignores trashed or future expenses', () => {
  const date = '2026-12-11'
  assert.deepEqual(mindfulStreak([], [], 0, date), { current: 0, best: 0 })
  assert.deepEqual(mindfulStreak([], [], 0, date, '2026-12-09'), { current: 3, best: 3 })
  const rows = [
    previous('old-trash', { deleted_at: date, expense_date: '2026-12-01' }),
    previous('milk', { description: 'Milk', expense_date: '2026-12-07' }),
    previous('want', { expense_date: '2026-12-10' }),
    previous('trash', { deleted_at: date }),
    previous('future', { expense_date: '2026-12-12' }),
  ]
  assert.deepEqual(mindfulStreak(rows, [], 0, date), { current: 1, best: 3 })
  assert.deepEqual(mindfulStreak(rows, [], 20, date), { current: 5, best: 5 })
  assert.deepEqual(mindfulStreak([...rows, expense], [], 0, date), { current: 0, best: 3 })
})

test('uses India calendar dates at UTC midnight boundaries and sums wants in paise', () => {
  assert.equal(indiaDateKey(new Date('2026-12-10T18:29:59Z')), '2026-12-10')
  const today = indiaDateKey(new Date('2026-12-10T18:30:00Z'))
  assert.equal(today, '2026-12-11')
  const smallWants = [previous('a', { amount: 0.1 }), previous('b', { amount: 0.2 })]
  assert.deepEqual(mindfulStreak(smallWants, [], 0.3, today), { current: 1, best: 1 })
  assert.deepEqual(mindfulStreak(smallWants, [correction()], 0, today), { current: 1, best: 1 })
})

test('expense chat aggregates only selected spending in paise', () => {
  const rows = [{ ...expense, amount: 0.1 }, previous('second', { amount: 0.2 }), previous('ride', { amount: 125, category: 'transport' })]
  assert.deepEqual(spendingFacts(rows, '2026-12-11', '2026-12-11', 'food'),
    ['Food spending on 2026-12-11 was \u20b90.3 across 2 expenses.'])
  assert.equal(spendingFacts(rows, '2026-12-11', '2026-12-11')[0],
    'Total spending on 2026-12-11 was \u20b9125.3 across 3 expenses.')
})

test('expense chat reports budget balances from recorded amounts', () => {
  const budgets = [{ category: 'food', monthly_limit: 15 }, { category: 'transport', monthly_limit: 20 }]
  assert.deepEqual(budgetFacts(budgets, [expense], '2026-12'), [
    'Across budgeted categories in 2026-12, you used \u20b920 of \u20b935.',
    'Food budget for 2026-12: \u20b920 used of \u20b915, \u20b95 over.',
    'Transport budget for 2026-12: \u20b90 used of \u20b920, \u20b920 remaining.',
  ])
  assert.deepEqual(budgetFacts([], [expense], '2026-12'), ['You have no category budgets set for 2026-12.'])
})

test('expense chat groups item aliases, ranks by spending, and computes actual goal balances', () => {
  const rows = [previous('one', { description: 'Gil Gappe' }), previous('two', { description: 'golgappe', amount: 30 }), expense]
  assert.deepEqual(topItemFacts(rows, 'this_week'), [
    'Gil Gappe this week: \u20b950 across 2 purchases.',
    'Chips this week: \u20b920 across 1 purchase.',
  ])
  assert.deepEqual(goalProgressFacts([
    { id: 'trip', name: 'goa trip', saved_amount: 500, target_amount: 1500, target_date: null },
    { id: 'gift', name: 'gift', saved_amount: 120, target_amount: 100, target_date: null },
  ]), ['Goa Trip: \u20b9500 saved of \u20b91,500, \u20b91,000 to go.', 'Gift: \u20b9120 saved of \u20b9100, target reached.'])
})

test('expense chat uses inclusive date ranges across month and year boundaries', () => {
  assert.deepEqual(expenseChatRange('2027-01-01', 'this_week'), { from: '2026-12-28', to: '2027-01-01' })
  assert.deepEqual(expenseChatRange('2027-01-01', 'last_month'), { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(expenseChatRange('2026-12-11', 'this_month'), { from: '2026-12-01', to: '2026-12-11' })
})
