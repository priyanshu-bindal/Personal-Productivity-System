'use server'

import { cachedMoney, invalidateMoney } from '@/lib/money-cache'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { loadMemory, loadMindfulHistory, loadQuickAddContext, loadSavingsGoals } from '@/lib/expense-insights/data'
import { indiaDateKey, mindfulStreak } from '@/lib/expense-insights/engine'

const money = z.number().min(0).max(9_999_999_999.99).transform(value => Math.round(value * 100) / 100)
const positiveMoney = money.refine(value => value > 0)
const goalDraft = z.object({ name: z.string().trim().min(1).max(80), target_amount: positiveMoney, target_date: z.iso.date().nullable() })
const goalId = z.string().uuid()

export async function getMoneyGoalsAndStreak() {
  const user = await getCurrentUser()
  if (!user) return { goals: null, streak: null }
  const db = await createClient()
  const day = indiaDateKey(new Date())
  const [goals, history, memory, settings] = await cachedMoney(
    user.id, 'goals:' + day,
    () => Promise.all([
      loadSavingsGoals(db, user.id),
      loadMindfulHistory(db, user.id),
      loadMemory(db, user.id),
      db.from('money_settings').select('daily_wants_limit,created_at').eq('user_id', user.id).maybeSingle(),
    ]),
    ([targets, expenses, items, config]) => targets.complete && expenses.complete && items.complete && !config.error,
  )
  const limit = Number(settings.data?.daily_wants_limit ?? 0)
  const started = settings.data?.created_at ? indiaDateKey(new Date(settings.data.created_at)) : undefined
  return {
    goals: goals.complete ? goals.rows : null,
    streak: history.complete && memory.complete && !settings.error
      ? { ...mindfulStreak(history.rows, memory.rows, limit, day, started), limit }
      : null,
  }
}

export async function getQuickAddContext() {
  const user = await getCurrentUser()
  if (!user) return { date: indiaDateKey(new Date()), hints: [] }
  return cachedMoney(
    user.id, 'quick:' + indiaDateKey(new Date()),
    async () => loadQuickAddContext(await createClient(), user.id),
    context => context.complete,
  )
}

async function authenticated() {
  const user = await getCurrentUser()
  if (!user) throw new Error('Sign in to manage Money settings.')
  return { db: await createClient(), id: user.id }
}

export async function saveSavingsGoal(input: z.input<typeof goalDraft>, existingId?: string) {
  const values = goalDraft.parse(input)
  const { db, id } = await authenticated()
  const query = existingId
    ? db.from('savings_goals').update(values).eq('id', goalId.parse(existingId)).eq('user_id', id).is('deleted_at', null)
    : db.from('savings_goals').insert({ ...values, user_id: id })
  const { data, error } = await query.select('id').maybeSingle()
  if (error || !data) throw new Error('Could not save goal.')
  await invalidateMoney(id)
  revalidatePath('/money', 'layout')
}

export async function addToSavingsGoal(existingId: string, amount: number) {
  const { db, id } = await authenticated()
  const { data, error } = await db.rpc('add_savings_goal_amount', {
    goal_id: goalId.parse(existingId), contribution: positiveMoney.parse(amount),
  })
  if (error || !data) throw new Error('Could not add to goal.')
  await invalidateMoney(id)
  revalidatePath('/money', 'layout')
}

export async function deleteSavingsGoal(existingId: string) {
  const { db, id } = await authenticated()
  const { data, error } = await db.from('savings_goals').update({ deleted_at: new Date().toISOString() })
    .eq('id', goalId.parse(existingId)).eq('user_id', id).is('deleted_at', null).select('id').maybeSingle()
  if (error || !data) throw new Error('Could not delete goal.')
  await invalidateMoney(id)
  revalidatePath('/money', 'layout')
}

export async function saveDailyWantsLimit(input: number) {
  const { db, id } = await authenticated()
  const { error } = await db.from('money_settings')
    .upsert({ user_id: id, daily_wants_limit: money.parse(input) }, { onConflict: 'user_id' })
  if (error) throw new Error('Could not save daily limit.')
  await invalidateMoney(id)
  revalidatePath('/money', 'layout')
}
