import { z } from 'zod'
import { loadChatExpenses, loadSavingsGoals, type Database } from './data'
import { budgetFacts, expenseCategories, expenseChatPeriods, expenseChatRange, goalProgressFacts, spendingFacts, topItemFacts } from './engine'

const categorySchema = z.enum(expenseCategories)
const periodSchema = z.enum(expenseChatPeriods)
const spending = z.object({ category: categorySchema.nullish(), from: z.iso.date(), to: z.iso.date() }).strict()
const empty = z.object({}).strict()
const items = z.object({ period: periodSchema }).strict()

export const expenseChatTools = [
  { type: 'function', function: {
    name: 'get_spending', description: 'Totals and counts for an inclusive date range, optionally for one category.',
    strict: true, parameters: { type: 'object', additionalProperties: false, required: ['category', 'from', 'to'],
      properties: {
        category: { type: ['string', 'null'], enum: [...expenseCategories, null] },
        from: { type: 'string', description: 'First date in YYYY-MM-DD format' },
        to: { type: 'string', description: 'Last date in YYYY-MM-DD format' },
      },
    },
  } },
  { type: 'function', function: {
    name: 'get_budget_status', description: 'Used amounts, limits and balances for current monthly category budgets.',
    strict: true, parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'get_top_items', description: 'Top five expense items ranked by total spending for the selected period.',
    strict: true, parameters: { type: 'object', additionalProperties: false, required: ['period'],
      properties: { period: { type: 'string', enum: expenseChatPeriods } },
    },
  } },
  { type: 'function', function: {
    name: 'get_goal_progress', description: 'Saved amount, target and remaining amount for active and completed savings goals.',
    strict: true, parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  } },
]

const unavailable = ['That Money data is temporarily unavailable.']

export async function runExpenseChatTool(db: Database, userId: string, date: string, name: string, args: unknown) {
  switch (name) {
    case 'get_spending': {
      const parsed = spending.safeParse(args)
      if (!parsed.success) return ['Choose a valid date range and expense category.']
      const { category, from, to } = parsed.data
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000
      if (days < 0 || days >= 366) return ['Choose an expense date range of up to one year.']
      const { rows, complete } = await loadChatExpenses(db, userId, from, to, category ?? undefined)
      return complete ? spendingFacts(rows, from, to, category ?? undefined) : unavailable
    }
    case 'get_budget_status': {
      if (!empty.safeParse(args).success) break
      const { from } = expenseChatRange(date, 'this_month')
      const { year, month } = { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) }
      const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
      const [budgets, expenses] = await Promise.all([
        db.from('budgets').select('category,monthly_limit').eq('user_id', userId).eq('month', from).order('category'),
        loadChatExpenses(db, userId, from, end),
      ])
      return !budgets.error && expenses.complete ? budgetFacts(budgets.data ?? [], expenses.rows, from.slice(0, 7)) : unavailable
    }
    case 'get_top_items': {
      const parsed = items.safeParse(args)
      if (!parsed.success) return ['Choose this week, this month, or last month for top items.']
      const { period } = parsed.data
      const { from, to } = expenseChatRange(date, period)
      const { rows, complete } = await loadChatExpenses(db, userId, from, to)
      return complete ? topItemFacts(rows, period) : unavailable
    }
    case 'get_goal_progress': {
      if (!empty.safeParse(args).success) break
      const { rows, complete } = await loadSavingsGoals(db, userId)
      return complete ? goalProgressFacts(rows) : unavailable
    }
  }
  return ['I can only look up spending, budgets, top items, and savings goals.']
}

