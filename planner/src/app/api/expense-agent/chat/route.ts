import { z } from 'zod'
import { getExpenseSession } from '@/lib/supabase/expense-session'
import { answer } from '@/lib/expense-insights/agent'
import { summarizeQuestion, type Summary } from '@/lib/expense-insights/intent'
import { expenseCategories, expenseChatPeriods, indiaDateKey } from '@/lib/expense-insights/engine'

const inputSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(1600),
      }),
    )
    .min(1)
    .max(6)
    .refine((history) => history.at(-1)?.role === 'user'),
  summary: z
    .object({
      topic: z.enum(['spending', 'items', 'budget', 'goals', 'analysis', 'search']).optional(),
      category: z.enum(expenseCategories).optional(),
      period: z.enum(expenseChatPeriods).optional(),
      day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      relative: z.string().regex(/^(today|yesterday|last week|last \d{1,3} days?)$/).optional(),
      term: z.string().max(80).optional(),
    })
    .optional(),
})

const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }
const reply = (text: string, status: number) => new Response(text, { headers, status })

export async function POST(request: Request) {
  const input = inputSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return reply('Send a shorter question about your expenses.', 400)
  const abort = new AbortController()
  const timeout = AbortSignal.timeout(24000)
  const signal = AbortSignal.any([request.signal, abort.signal, timeout])
  try {
    const session = await getExpenseSession(request, signal)
    if (!session) return reply('Sign in to use expense chat.', 401)
    const { messages, summary } = input.data
    const previous = messages
      .slice(0, -1)
      .reduce<Summary>((state, m) => (m.role === 'user' ? summarizeQuestion(state, m.content) : state), summary ?? {})
    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const emit = (text: string) => {
          if (!signal.aborted) controller.enqueue(encoder.encode(text))
        }
        void answer(
          session.db,
          session.user.id,
          indiaDateKey(new Date()),
          messages.at(-1)!.content,
          previous,
          signal,
          emit,
        ).finally(() => {
          if (abort.signal.aborted) return
          if (timeout.aborted) controller.enqueue(encoder.encode('\nMoney lookup timed out. Please try again.'))
          controller.close()
        })
      },
      cancel() {
        abort.abort()
      },
    })
    return new Response(stream, { headers })
  } catch {
    console.warn('expense_chat', { stage: 'authentication', outcome: signal.aborted ? 'timeout' : 'failed' })
    return reply('Could not verify your Money session. Please try again.', 503)
  }
}
