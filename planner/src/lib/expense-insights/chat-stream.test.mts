import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { chatProviderFailure, createFactSelector, readStreamEvents } from './chat-stream.ts'

test('streams only known fact IDs without duplicates, invented numbers or incomplete IDs', () => {
  const select = createFactSelector(new Map([['f1', 'Food spending was \u20b920.'], ['f12', 'Travel spending was \u20b9120.']]))
  assert.deepEqual(select('invented \u20b9999 f1'), [])
  assert.deepEqual(select('2\n'), ['Travel spending was \u20b9120.'])
  assert.deepEqual(select('f1 f99 f12 f1', true), ['Food spending was \u20b920.'])
})

test('reads SSE JSON across chunk boundaries and retains the usage-only event', async () => {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of ['data: {"choices":', '[]}\r\n\r\ndata: {"usage":{"prompt_tokens":10}}\n\n', 'data: [DONE]\n']) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
  const events = []
  for await (const event of readStreamEvents(body)) events.push(event)
  assert.deepEqual(events, [{ choices: [] }, { usage: { prompt_tokens: 10 } }])
})

test('distinguishes exhausted credits from rate limiting and credential failures', () => {
  const rejected = { error: { code: 'credit_balance_exhausted', type: 'insufficient_quota', message: 'private details' } }
  const failure = chatProviderFailure(429, rejected)
  assert.equal(failure?.billing, true)
  assert.match(failure?.message ?? '', /credits are exhausted/)
  assert.doesNotMatch(failure?.message ?? '', /private details/)
  assert.match(chatProviderFailure(429, { error: { code: 'rate_limit_exceeded' } })?.message ?? '', /rate limiting/)
  assert.match(chatProviderFailure(401, null)?.message ?? '', /credentials/)
  assert.equal(chatProviderFailure(500, null), null)
})
