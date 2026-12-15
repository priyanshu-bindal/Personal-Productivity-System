'use server'

import { cachedMoney, invalidateMoney } from '@/lib/money-cache'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { startOfMonth, endOfMonth, format, subMonths } from 'date-fns'
import { z } from 'zod'

import { getCurrentUser } from '@/lib/auth'
import { decodeFeedback, encodeFeedback, expenseFields, getExpenseInsight, hash, loadMemory, loadPeriod, loadSavingsGoals, today, type StoredExpense } from '@/lib/expense-insights/data'
import { activeSavingsGoal, classify, goalComparison, itemKey, overview, safeToSpend, sameItem, type Insight, type ItemMemory, type Kind } from '@/lib/expense-insights/engine'

function expenseCompanion(expense: StoredExpense, memory: ItemMemory[]) {
  const classification = classify(expense.description, memory, expense)
  const feedback = classification.muted || classification.source === 'user'
    ? { message: '' }
    : decodeFeedback(expense.ai_feedback?.instant ?? expense.ai_feedback?.local)
  return {
    kind: classification.kind ?? 'mixed' as const,
    muted: classification.muted,
    needsAI: false,
    ...feedback,
  }
}

export type ExpenseData = {
  amount: number
  description: string
  category: string
  paymentMethod: string
  date: Date | string
  note?: string
}

function expenseDateKey(date: Date | string) {
  return typeof date === 'string' ? z.iso.date().parse(date) : format(date, 'yyyy-MM-dd')
}

export async function addExpense(data: ExpenseData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const formattedPaymentMethod = data.paymentMethod.toLowerCase().replace(' ', '_')
  const dateStr = expenseDateKey(data.date)

  const { data: saved, error } = await supabase.from('expenses').insert({
    amount: data.amount,
    description: data.description,
    category: data.category.toLowerCase(),
    payment_method: formattedPaymentMethod,
    expense_date: dateStr,
    note: data.note || null,
    user_id: user.id
  }).select('*').single()
  
  if (error) {
    console.error('addExpense error:', error)
    throw new Error(error.message)
  }
  
  const expense = saved as StoredExpense
  const { classification, insight } = await getExpenseInsight(supabase, user.id, expense).catch(() => {
    const classification = classify(expense.description)
    const insight: Insight = { kind: classification.kind ?? 'mixed', message: '', needsAI: false, muted: false }
    return { classification, insight }
  })

  if ((classification.kind && classification.source !== 'user') || insight.message) {
    await supabase.rpc('save_expense_ai_feedback', {
      expense_id: expense.id, expected_description: expense.description, expected_amount: expense.amount,
      expected_category: expense.category, item_key: classification.key,
      input_hash: hash([expense.description, Number(expense.amount), expense.category]),
      feedback_mode: 'local', feedback_message: encodeFeedback(insight), resolved_kind: insight.kind,
      resolved_source: classification.source,
    })
  }

  await invalidateMoney(user.id)
  revalidatePath('/money', 'layout')
  let goalNote = ''
  if (!classification.muted && classification.source !== 'user' && insight.kind === 'want' && insight.stats && insight.stats.count >= 2) {
    const goals = await loadSavingsGoals(supabase, user.id).catch(() => null)
    const goal = goals?.complete ? activeSavingsGoal(goals.rows) : undefined
    const note = goalComparison(goal, expense, insight.stats, insight.kind)
    if (goal && note) {
      const { data: reminder } = await supabase.from('savings_goal_reminders')
        .upsert({ user_id: user.id, goal_id: goal.id }, { onConflict: 'user_id,goal_id,reminder_day', ignoreDuplicates: true })
        .select('goal_id').maybeSingle()
      if (reminder) goalNote = note
    }
  }
  return { expense, insight: { ...insight, goalNote } }
}

export async function updateExpense(id: string, data: Partial<ExpenseData>) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const updateData: Record<string, string | number | null> = {}
  if (data.amount !== undefined) updateData.amount = data.amount
  if (data.description !== undefined) updateData.description = data.description
  if (data.category !== undefined) updateData.category = data.category.toLowerCase()
  if (data.paymentMethod !== undefined) updateData.payment_method = data.paymentMethod.toLowerCase().replace(' ', '_')
  if (data.date !== undefined) updateData.expense_date = expenseDateKey(data.date)
  if (data.note !== undefined) updateData.note = data.note

  const { error } = await supabase.from('expenses').update(updateData).eq('id', id).eq('user_id', user.id).is('deleted_at', null)
  if (error) {
    console.error('updateExpense error:', error)
    throw new Error(error.message)
  }
  
  await invalidateMoney(user.id)
  revalidatePath('/money', 'layout')
}

export async function deleteExpense(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase.from('expenses').update({ deleted_at: new Date().toISOString() }).eq('id', id).eq('user_id', user.id).is('deleted_at', null)
  if (error) {
    console.error('deleteExpense error:', error)
    throw new Error(error.message)
  }
  
  await invalidateMoney(user.id)
  revalidatePath('/money', 'layout')
}

export async function getExpenses(filter?: {
  from?: Date
  to?: Date
  category?: string
  paymentMethod?: string
  minAmount?: number
  maxAmount?: number
  search?: string
}) {
  const user = await getCurrentUser()
  if (!user) return []
  const supabase = await createClient()

  let query = supabase.from('expenses').select('*').eq('user_id', user.id).is('deleted_at', null).order('expense_date', { ascending: false })

  if (filter?.from) query = query.gte('expense_date', format(filter.from, 'yyyy-MM-dd'))
  if (filter?.to) query = query.lte('expense_date', format(filter.to, 'yyyy-MM-dd'))
  if (filter?.category) query = query.eq('category', filter.category.toLowerCase())
  if (filter?.paymentMethod) query = query.eq('payment_method', filter.paymentMethod.toLowerCase().replace(' ', '_'))
  if (filter?.minAmount !== undefined) query = query.gte('amount', filter.minAmount)
  if (filter?.maxAmount !== undefined) query = query.lte('amount', filter.maxAmount)
  if (filter?.search) {
    query = query.or(`description.ilike.%${filter.search}%,category.ilike.%${filter.search}%,note.ilike.%${filter.search}%`)
  }

  const load = () => Promise.all([query, loadMemory(supabase, user.id)])
  const [{ data, error }, memory] = filter ? await load() : await cachedMoney(
    user.id, 'expenses', load, ([result, items]) => !result.error && Array.isArray(result.data) && items.complete,
  )
  if (error) {
    console.error('getExpenses error:', error)
    return []
  }
  
  const dbToFrontendPayment: Record<string, string> = {
    'cash': 'Cash', 'upi': 'UPI', 'debit_card': 'Debit Card', 
    'credit_card': 'Credit Card', 'bank_transfer': 'Bank Transfer', 'other': 'Other'
  }

  const capitalize = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s
  
  return (data || []).map(e => ({
    ...e,
    companion: expenseCompanion(e, memory.rows),
    category: capitalize(e.category),
    paymentMethod: dbToFrontendPayment[e.payment_method ?? ''] || e.payment_method || null,
    date: new Date(e.expense_date)
  }))
}

export async function getMoneySummary(monthKey?: string) {
  const now = today()
  const currentMonthKey = format(now, 'yyyy-MM')
  const validMonthKey = monthKey && /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : currentMonthKey
  const targetDate = validMonthKey === currentMonthKey ? now : new Date(`${validMonthKey}-01T12:00:00`)
  const selectedMonth = format(targetDate, 'yyyy-MM')
  const isCurrentMonth = selectedMonth === currentMonthKey

  const user = await getCurrentUser()
  if (!user) return {
    todayTotal: 0, monthTotal: 0, prevMonthTotal: 0, avgDaily: 0, 
    highestCategory: { name: 'N/A', amount: 0 }, dailyData: [] as { date: string; amount: number; count: number }[], 
    highestDay: { date: 'N/A', amount: 0 }, categoryBreakdown: [], smartInsight: overview([], []), dailyBudget: null,
    todayExpenses: [], monthExpenses: [], daysElapsed: 1, monthComparisonPct: null,
    selectedMonth, isCurrentMonth, daysInMonth: endOfMonth(targetDate).getDate(),
    monthlyHistory: [] as { month: string; label: string; amount: number; count: number }[],
  }
  const supabase = await createClient()

  const todayStr = format(now, 'yyyy-MM-dd')
  const monthStart = startOfMonth(targetDate)
  const monthEnd = endOfMonth(targetDate)
  const prevMonthStartStr = format(startOfMonth(subMonths(targetDate, 1)), 'yyyy-MM-dd')
  const prevMonthEndStr = format(endOfMonth(subMonths(targetDate, 1)), 'yyyy-MM-dd')
  const historyStart = startOfMonth(subMonths(targetDate, 5))

  const [
    { data: todayExpenses, error: e1 }, 
    monthly,
    { data: prevMonthExpenses, error: e3 },
    memory,
    budgets,
    historyRes,
  ] = await cachedMoney(
    user.id, `summary:${todayStr}:${selectedMonth}`,
    () => Promise.all([
      supabase.from('expenses').select('*').eq('user_id', user.id).is('deleted_at', null).eq('expense_date', todayStr),
      loadPeriod(supabase, user.id, monthStart, monthEnd),
      supabase.from('expenses').select('*').eq('user_id', user.id).is('deleted_at', null).gte('expense_date', prevMonthStartStr).lte('expense_date', prevMonthEndStr),
      loadMemory(supabase, user.id),
      supabase.from('budgets').select('category,monthly_limit').eq('user_id', user.id).eq('month', format(monthStart, 'yyyy-MM-dd')),
      supabase.from('expenses').select('amount,expense_date').eq('user_id', user.id).is('deleted_at', null).gte('expense_date', format(historyStart, 'yyyy-MM-dd')).lte('expense_date', format(monthEnd, 'yyyy-MM-dd')).range(0, 4999),
    ]),
    ([day, period, previous, items, limits, history]) =>
      !day.error && period.complete && !previous.error && items.complete && !limits.error && !history.error,
  )
  const monthExpensesAsc = monthly.rows.slice().reverse()

  if (e1 || !monthly.complete || e3 || historyRes.error) {
    console.error('getMoneySummary errors:', { e1, monthComplete: monthly.complete, e3, historyError: historyRes.error })
  }

  const dbToFrontendPayment: Record<string, string> = {
    'cash': 'Cash', 'upi': 'UPI', 'debit_card': 'Debit Card', 
    'credit_card': 'Credit Card', 'bank_transfer': 'Bank Transfer', 'other': 'Other'
  }
  const capitalize = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s

  const mapToCamel = (expenses: StoredExpense[]) => expenses.map(e => ({
    ...e,
    companion: expenseCompanion(e, memory.rows),
    category: capitalize(e.category),
    paymentMethod: dbToFrontendPayment[e.payment_method ?? ''] || e.payment_method || null,
    date: new Date(e.expense_date)
  }))

  const todayRows = mapToCamel(todayExpenses || [])
  const month = mapToCamel(monthExpensesAsc || [])
  const prevMonth = mapToCamel(prevMonthExpenses || [])

  const todayTotal = todayRows.reduce((s, e) => s + Number(e.amount), 0)
  const monthTotal = month.reduce((s, e) => s + Number(e.amount), 0)
  const prevMonthTotal = prevMonth.reduce((s, e) => s + Number(e.amount), 0)

  // average daily: sum / days elapsed
  const daysInMonth = monthEnd.getDate()
  const daysElapsed = isCurrentMonth ? now.getDate() : selectedMonth < currentMonthKey ? daysInMonth : 0
  const avgDaily = daysElapsed > 0 ? monthTotal / daysElapsed : 0

  // Highest category
  const categoryMap: Record<string, number> = {}
  for (const e of month) {
    categoryMap[e.category] = (categoryMap[e.category] || 0) + Number(e.amount)
  }
  let highestCategory = { name: 'N/A', amount: 0 }
  for (const [cat, amt] of Object.entries(categoryMap)) {
    if (amt > highestCategory.amount) highestCategory = { name: cat, amount: amt }
  }

  // Daily chart data for selected month
  const dailyMap: Record<string, { amount: number; count: number }> = {}
  for (const e of month) {
    const day = e.expense_date || format(new Date(e.date), 'yyyy-MM-dd')
    const prev = dailyMap[day] ?? { amount: 0, count: 0 }
    dailyMap[day] = { amount: prev.amount + Number(e.amount), count: prev.count + 1 }
  }
  const dailyData = Object.entries(dailyMap).map(([date, v]) => ({ date, amount: v.amount, count: v.count }))

  // Highest spending day
  const highestDay = dailyData.reduce((max, d) => d.amount > max.amount ? d : max, { date: 'N/A', amount: 0 })

  // Category breakdown for month
  const categoryBreakdown = Object.entries(categoryMap).map(([category, amount]) => ({
    category,
    amount,
    percentage: monthTotal > 0 ? Math.round((amount / monthTotal) * 100) : 0
  })).sort((a, b) => b.amount - a.amount)

  // 6-month history ending at selectedMonth
  const monthlyBucket = new Map<string, { amount: number; count: number }>()
  for (let i = 5; i >= 0; i--) {
    const mDate = subMonths(monthStart, i)
    monthlyBucket.set(format(mDate, 'yyyy-MM'), { amount: 0, count: 0 })
  }
  for (const row of historyRes.data ?? []) {
    const key = String(row.expense_date).slice(0, 7)
    const entry = monthlyBucket.get(key)
    if (entry) {
      entry.amount += Number(row.amount)
      entry.count += 1
    }
  }
  const monthlyHistory = Array.from(monthlyBucket.entries()).map(([monthKeyItem, stats]) => ({
    month: monthKeyItem,
    label: format(new Date(`${monthKeyItem}-01T12:00:00`), 'MMM'),
    amount: Math.round(stats.amount * 100) / 100,
    count: stats.count,
  }))

  const remainingDays = isCurrentMonth ? monthEnd.getDate() - now.getDate() + 1 : 1

  return {
    smartInsight: overview(monthExpensesAsc, memory.rows),
    dailyBudget: monthly.complete && !budgets.error ? safeToSpend(budgets.data ?? [], monthExpensesAsc, remainingDays) : undefined,
    todayTotal,
    monthTotal,
    prevMonthTotal,
    avgDaily,
    highestCategory,
    dailyData,
    highestDay,
    categoryBreakdown,
    todayExpenses: todayRows,
    monthExpenses: month,
    daysElapsed,
    daysInMonth,
    selectedMonth,
    isCurrentMonth,
    monthlyHistory,
    monthComparisonPct: prevMonthTotal > 0 ? ((monthTotal - prevMonthTotal) / prevMonthTotal) * 100 : null
  }
}

export async function getBudgets(month?: string) {
  const user = await getCurrentUser()
  if (!user) return []
  const supabase = await createClient()

  const monthKey = month || format(today(), 'yyyy-MM')
  const dateKey = `${monthKey}-01`

  const { data } = await cachedMoney(
    user.id, 'budgets:' + dateKey,
    async () => supabase.from('budgets').select('*').eq('user_id', user.id).eq('month', dateKey),
    result => !result.error && Array.isArray(result.data),
  )
  
  return (data || []).map(b => ({
    ...b,
    monthlyLimit: Number(b.monthly_limit),
    month: monthKey
  }))
}

export async function setBudget(category: string, monthlyLimit: number, month?: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const monthKey = month || format(today(), 'yyyy-MM')
  const dateKey = `${monthKey}-01`
  
  // Upsert is supported in Supabase using the ON CONFLICT clause but simplified with supabase-js:
  // We need to use `upsert` with the correct conflict columns or just delete and insert.
  
  const { data: existing } = await supabase
    .from('budgets')
    .select('id')
    .eq('category', category)
    .eq('month', dateKey)
    .single()
    
  if (existing) {
    const { error } = await supabase
      .from('budgets')
      .update({ monthly_limit: monthlyLimit })
      .eq('id', existing.id)
    if (error) throw new Error(error.message)
  } else {
    const { error } = await supabase
      .from('budgets')
      .insert({
        category: category.toLowerCase(),
        monthly_limit: monthlyLimit,
        month: dateKey,
        user_id: user.id
      })
    if (error) throw new Error(error.message)
  }
  
  await invalidateMoney(user.id)
  revalidatePath('/money', 'layout')
}

export async function deleteBudget(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase.from('budgets').delete().eq('id', id)
  if (error) throw new Error(error.message)
  
  await invalidateMoney(user.id)
  revalidatePath('/money', 'layout')
}

export async function rememberExpenseItem(expenseId: string, preference: Kind | 'mute' | 'resume') {
  if (!['need', 'want', 'mixed', 'mute', 'resume'].includes(preference)) throw new Error('Invalid preference')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const [{ data: expense }, memory] = await Promise.all([
    supabase.from('expenses').select(expenseFields).eq('id', expenseId).eq('user_id', user.id).is('deleted_at', null).maybeSingle(),
    loadMemory(supabase, user.id),
  ])
  if (!expense || !memory.complete) throw new Error('Could not load expense')
  if (preference === 'resume') {
    const key = itemKey(expense.description)
    const mutedKeys = memory.rows.filter(item => item.muted && sameItem(item.normalized_description, key))
      .map(item => item.normalized_description)
    if (mutedKeys.length) {
      const { error } = await supabase.from('item_classifications').update({ muted: false })
        .eq('user_id', user.id).in('normalized_description', mutedKeys)
      if (error) throw new Error('Could not resume comments')
    }
  } else {
    const classification = classify(expense.description, memory.rows, expense)
    const { data: saved, error } = await supabase.rpc('set_expense_item_preference', {
      expense_id: expenseId, expected_description: expense.description, item_key: classification.key,
      chosen_kind: preference === 'mute' ? null : preference, pause_comments: preference === 'mute',
    })
    if (error || !saved) throw new Error('Could not remember preference')
  }
  await invalidateMoney(user.id)
  revalidatePath('/money', 'layout')
}
