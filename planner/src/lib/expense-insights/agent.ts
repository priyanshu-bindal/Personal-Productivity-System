import { routeQuestion, type Summary, type Lookup } from './intent.ts'
import { hash } from './data.ts'
import { ChatFailure, queryModel } from './chat-model.ts'
import { runExpenseChatTool } from './chat-tools.ts'
import type { Database } from './data.ts'

// Share only overlapping reads. A later request always observes a fresh database snapshot.
const reads = new Map<string, { signal: AbortSignal; result: Promise<string[]> }>()
async function readTool(
  db: Database,
  owner: string,
  date: string,
  call: Lookup,
  signal: AbortSignal,
): Promise<string[]> {
  const key = hash([owner, date, call.name, Object.entries(call.args).sort()])
  const current = reads.get(key)
  if (current && !current.signal.aborted) {
    try {
      return await current.result
    } catch (error) {
      if (!current.signal.aborted || signal.aborted) throw error
    }
  }
  signal.throwIfAborted()
  const result = runExpenseChatTool(db, owner, date, call.name, call.args)
  reads.set(key, { signal, result })
  try {
    return await result
  } finally {
    if (reads.get(key)?.result === result) reads.delete(key)
  }
}

export async function answer(
  db: Database,
  owner: string,
  date: string,
  question: string,
  previous: Summary,
  signal: AbortSignal,
  emit: (text: string) => void,
  model = queryModel,
) {
  const started = Date.now()
  const plan = routeQuestion(question, date, previous)
  let toolCount = 0
  let retrieval = 0
  let outcome = 'ok'
  let stage = 'routing'
  let usedModel = false
  const delivered = new Set<string>()
  const line = (value: string) => {
    if (!value || delivered.has(value) || signal.aborted) return
    emit((delivered.size ? '\n' : '') + value)
    delivered.add(value)
  }
  let fallback: string[] = []
  try {
    if (plan.clarify) return line(plan.clarify)
    let calls = plan.calls
    if (!calls.length) {
      if (
        !/\b(spen[dt]\w*|expenses?|budgets?|savings?|goals?|purchases?)\b/i.test(question) ||
        !/\b(why|compare|versus|vs|should|priority|impact|prioriti[sz]e|explain|analy[sz]e|trade.?offs?|recommend\w*)\b/i.test(
          question,
        )
      )
        return line(
          'Which Money record or spending period should I check? Try this month, last month or dates in YYYY-MM-DD format.',
        )
      stage = 'planning'
      usedModel = true
      calls = await model(owner, date, question, previous, [], signal, line)
    }
    if (!calls.length) return line('Which expense, date range, current budget or savings goal should I check?')
    stage = 'database'
    const unique = new Map(
      calls.slice(0, 4).map((call) => [JSON.stringify([call.name, Object.entries(call.args).sort()]), call]),
    )
    toolCount = unique.size
    signal.throwIfAborted()
    const results = await Promise.all([...unique.values()].map((call) => readTool(db, owner, date, call, signal)))
    signal.throwIfAborted()
    const facts = [...new Set([...results.map((rows) => rows[0]), ...results.flat()].filter(Boolean))]
    retrieval = facts.length
    fallback = facts.slice(0, 10)
    line(usedModel ? 'Money records · AI-assisted lookup' : 'Money records')
    const primary = results.map((rows) => rows[0])
    const ranked = facts.filter((f) => !primary.includes(f) && !f.startsWith('Related record '))
    if (plan.complex && ranked.length >= 2 && !usedModel) {
      stage = 'ranking'
      usedModel = true
      // Always include primary totals, even if the model skips them.
      primary.forEach(line)
      facts
        .filter((f) => f.startsWith('Related record '))
        .slice(0, 2)
        .forEach(line)
      await model(owner, date, question, previous, ranked, signal, (value) => {
        if (ranked.includes(value)) {
          line('AI-selected evidence from Money')
          line(value)
        }
      }, primary)
    } else facts.slice(0, 14).forEach(line)
  } catch (error) {
    outcome = signal.aborted ? 'aborted' : error instanceof ChatFailure ? error.code : 'failed'
    if (!signal.aborted) {
      if (stage === 'planning') line('Try a direct Money lookup such as “How much did I spend this month?”')
      if (stage === 'ranking' && delivered.has('AI-selected evidence from Money')) line('Additional Money records')
      fallback.forEach(line)
      line(
        error instanceof ChatFailure
          ? error.message
          : stage === 'database'
            ? 'I could not load all required Money records. Please retry before relying on any totals.'
            : 'AI lookup failed. Try a direct question about spending this month, budgets or goals.',
      )
    }
  } finally {
    console.info('expense_chat', {
      stage,
      outcome,
      toolCount,
      retrieval,
      latency_ms: Date.now() - started,
      ...(usedModel ? {} : { prompt_tokens: 0, completion_tokens: 0, estimated_usd: 0 }),
    })
  }
}
