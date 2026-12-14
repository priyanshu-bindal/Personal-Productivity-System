export function createFactSelector(facts: ReadonlyMap<string, string>, limit = 6) {
  const seen = new Set<string>()
  let pending = ''
  return (delta: string, final = false) => {
    const tokens = (pending + delta).split(/[^a-zA-Z0-9_]+/)
    pending = final ? '' : tokens.pop() ?? ''
    const output: string[] = []
    for (const token of tokens) {
      if (seen.size >= limit) break
      const fact = facts.get(token)
      if (!fact || seen.has(token)) continue
      seen.add(token)
      output.push(fact)
    }
    return output
  }
}

export async function* readStreamEvents(body: ReadableStream<Uint8Array>) {
  let pending = ''
  const reader = body.getReader()
  const decoder = new TextDecoder()
  try {
    while (true) {
      const { done, value } = await reader.read()
      const lines = (pending + decoder.decode(value, { stream: !done })).split(/\r?\n/)
      pending = done ? '' : lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const data = line.slice(5).trim()
        if (data === '[DONE]') return
        if (data) yield JSON.parse(data) as unknown
      }
      if (done) throw new Error('Incomplete stream')
    }
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}


export const expenseChatSuggestions = {
  'How much have I spent this month?': 'get_spending',
  'How are my budgets looking?': 'get_budget_status',
  'What were my top items this week?': 'get_top_items',
  'How close am I to my savings goals?': 'get_goal_progress',
} as const

export function chatProviderFailure(status: number, body: unknown) {
  const error = body && typeof body === 'object' && 'error' in body ? body.error : null
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null
  const type = error && typeof error === 'object' && 'type' in error ? error.type : null
  if (status === 402 || code === 'credit_balance_exhausted' || code === 'insufficient_quota' || type === 'insufficient_quota') {
    return { billing: true, message: 'AI credits are exhausted. Direct Money lookups still work.' }
  }
  if (status === 401 || status === 403) {
    return { billing: false, message: 'The AI provider rejected the configured API credentials.' }
  }
  if (status === 429) return { billing: false, message: 'The AI provider is rate limiting requests. Try again in a moment.' }
  if (status === 404 || code === 'model_not_found') return { billing: false, message: 'The configured chat model is unavailable. Check the model and project access.' }
  if (status === 400 || status === 422) return { billing: false, message: 'The provider rejected the chat configuration. Check model options and tool schemas.' }
  return null
}
