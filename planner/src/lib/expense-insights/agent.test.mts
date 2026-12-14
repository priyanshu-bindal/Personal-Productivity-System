import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { answer } from './agent.ts'
import { expenseChatSuggestions, readStreamEvents } from './chat-stream.ts'
import { ChatFailure, chatConfig, modelPayload, queryModel } from './chat-model.ts'
import { summarizeQuestion } from './intent.ts'
import { vectorIndex } from './retrieval.ts'

const date = '2026-12-14'
const base = {
  user_id: 'a',
  expense_date: date,
  deleted_at: null,
  category: 'food',
  description: 'Latte',
  note: 'office',
  amount: 12.34,
}
function fixture() {
  const tables = {
    expenses: [
      { ...base, id: '1' },
      { ...base, id: '2', amount: 0.01 },
      { ...base, id: '3', expense_date: '2026-11-10', amount: 10 },
      { ...base, id: '4', user_id: 'b', amount: 999 },
      { ...base, id: '5', deleted_at: date, amount: 555 },
    ],
    budgets: [{ user_id: 'a', month: '2026-12-01', category: 'food', monthly_limit: 50 }],
    savings_goals: [{ user_id: 'a', id: 'g', name: 'Laptop', target_amount: 100, saved_amount: 22, deleted_at: null }],
    item_classifications: [
      { user_id: 'a', normalized_description: 'latte', source: 'user', kind: 'want', muted: false },
    ],
  }
  let reads = 0
  const db = createClient('https://example.invalid', 'anon', {
    global: {
      fetch: async (url) => {
        reads++
        const { pathname, searchParams: p } = new URL(String(url))
        const name = pathname.split('/').at(-1) as keyof typeof tables
        if (!p.has('user_id')) throw new Error('Missing owner')
        const rows = tables[name].filter((row) =>
          Array.from(p).every(([key, condition]) => {
            if (['order', 'select', 'limit', 'offset'].includes(key)) return true
            const value = String(Reflect.get(row, key))
            const [op, arg] = condition.split('.')
            return op === 'gte' ? value >= arg : op === 'lte' ? value <= arg : value === arg
          }),
        )
        return Response.json(rows)
      },
    },
  })
  let attempts = 0
  async function ask(
    q: string,
    owner = 'a',
    prior = '',
    model: typeof queryModel = async () => {
      attempts++
      throw new ChatFailure('quota', 'Credits exhausted')
    },
  ) {
    let result = ''
    await answer(
      db,
      owner,
      date,
      q,
      summarizeQuestion({}, prior),
      new AbortController().signal,
      (line) => {
        result += line
      },
      model,
    )
    return result
  }
  return { ask, tables, db, reads: () => reads, attempts: () => attempts }
}

test('identical suggestion workload needs zero provider tokens, owner and soft delete filters hold', async () => {
  const f = fixture()
  const replies = await Promise.all(Object.keys(expenseChatSuggestions).map((q) => f.ask(q)))
  assert.match(replies[0], /12\.35 across 2/)
  assert.match(replies[1], /37\.65 remaining/)
  assert.match(replies[2], /Latte.*12\.35/)
  assert.match(replies[3], /78 to go/)
  assert.equal(f.attempts(), 0)
  assert.match(await f.ask('How much have I spent this month?', 'b'), /999 across 1/)
  assert.match(await f.ask('My budgets', 'b'), /no category budgets/)
  assert.match(await f.ask('Savings goals', 'b'), /no savings goals/)
  f.tables.expenses[0].amount = 20
  f.tables.budgets[0].monthly_limit = 30
  assert.match(await f.ask('My food budget'), /9\.99 remaining/)
})

test('follow-up retains category, requests missing periods, compares paise and honors user corrections on outage', async () => {
  const f = fixture()
  assert.match(await f.ask('How much did I spend on food?'), /Which period/)
  assert.match(
    await f.ask('What about last month?', 'a', 'How much did I spend on food this month?'),
    /Food spending.*10 across 1/,
  )
  const reply = await f.ask('Compare food spending this month and last month')
  assert.match(reply, /2\.35 more/)
  assert.match(reply, /want ₹12\.35/)
  assert.match(reply, /^Money records/)
  assert.equal(f.attempts(), 0)
  const fallback = await f.ask('Why did I spend more on food this month?')
  assert.match(fallback, /Credits exhausted/)
  assert.equal(f.attempts(), 1)
})

test('semantic lookup separates approximate results from totals and refreshes changed notes', async () => {
  const { ask, tables } = fixture()
  const q = 'How much did I spend on coffee this month?'
  assert.match(await ask(q), /No exact.*\nRelated record.*Latte/)
  assert.match(await ask('Find office this month'), /Related record/)
  tables.expenses.forEach((row) => {
    row.note = 'new'
  })
  assert.doesNotMatch(await ask('Find office this month'), /Related record/)
  assert.doesNotMatch(await ask(q, 'b'), /12\.34/)
  const index = vectorIndex(5)
  const old = index('a', '1', 'coffee')
  assert.equal(index('a', '1', 'coffee'), old)
  assert.notEqual(index('b', '1', 'coffee'), old)
  assert.notEqual(index('a', '1', 'bus'), old)
})

test('limits evidence, rejects invalid SSE and deduplicates tool calls', async () => {
  assert.equal(modelPayload('x'.repeat(1600), {}, date, [], 500), null)
  const input = modelPayload('why', {}, date, ['one', 'two', 'x'.repeat(5000)], 800)
  assert.deepEqual(input?.evidence, { f0: 'one', f1: 'two' })
  await assert.rejects(async () => {
    for await (const event of readStreamEvents(new Response('data: {}\n').body!)) assert.ok(event)
  })
  const f = fixture()
  const reply = await f.ask('Compare my goals for 2026', 'a', '', async () =>
    Array(8).fill({ name: 'get_goal_progress', args: {} }),
  )
  assert.equal(reply.split('\n').length, 2)
  assert.match(reply, /Laptop/)
})

test('merchant and relative date filters never substitute full unfiltered spending', async () => {
  const f = fixture()
  assert.match(await f.ask('How much did I spend at Latte today?'), /Exact description.*12\.35/)
  assert.match(await f.ask('Coffee spending this month'), /No exact description/)
  assert.match(await f.ask('How much did I spend last week?'), /2026-12-07 to 2026-12-13.*0 expenses/)
  assert.match(await f.ask('Total spending last 7 days'), /2026-12-08.*12\.35/)
  assert.equal(f.attempts(), 0)
})

test('incomplete data never yields partial totals and cancellation stops new lookups', async () => {
  let reads = 0
  const db = createClient('https://example.invalid', 'anon', {
    global: {
      fetch: async () => {
        reads++
        return reads === 1
          ? Response.json(Array(500).fill(base))
          : Response.json({ message: 'private data' }, { status: 403 })
      },
    },
  })
  const q = 'How much have I spent this month?'
  let text = ''
  await answer(db, 'a', date, q, {}, new AbortController().signal, (x) => {
    text += x
  })
  assert.match(text, /could not load/)
  assert.doesNotMatch(text, /₹|private data/)
  await answer(db, 'a', date, q, {}, AbortSignal.abort(), () => assert.fail())
  assert.equal(reads, 2)
})

test('streamed ranking accepts only known IDs and reuses only same-owner unchanged evidence', async (t) => {
  const env = { ...process.env }
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
    process.env = env
  })
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'fake',
    OPENAI_API_KEY: 'fake',
  })
  let calls = 0
  globalThis.fetch = async (input) => {
    if (String(input).includes('example.invalid')) return Response.json('reservation')
    calls++
    return new Response(
      'data: {"choices":[{"delta":{"content":"f1 f999 f1"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":87,"completion_tokens":6}}\n\ndata: [DONE]\n',
    )
  }
  const results: string[] = []
  const run = (owner: string, value: string) =>
    queryModel(owner, date, 'why', {}, ['first', value], new AbortController().signal, (x) => results.push(x))
  await run('a', 'second')
  await run('a', 'second')
  await run('b', 'second')
  await run('a', 'changed')
  assert.equal(calls, 3)
  assert.deepEqual(results, ['second', 'second', 'second', 'changed'])
})

test('complex budget reasoning sees verified context and can only select grounded facts', async () => {
  const f = fixture()
  const reply = await f.ask('Which spending could I review to stay within my food budget?', 'a', '',
    async (_owner, _date, _question, _summary, facts, _signal, emit, context) => {
      assert.match(context?.join(' ') ?? '', /37\.65 remaining/)
      emit('Unverified claim')
      emit(facts[0])
      return []
    })
  assert.match(reply, /Money records.*\nFood spending/)
  assert.match(reply, /AI-selected evidence from Money/)
  assert.doesNotMatch(reply, /Unverified claim/)
})

test('overlapping lookups share only in-flight owner-scoped reads', async () => {
  const f = fixture()
  const q = 'How much did I spend this month?'
  const replies = await Promise.all([...Array.from({ length: 20 }, () => f.ask(q)), f.ask(q, 'b')])
  assert.equal(f.reads(), 2)
  assert.ok(replies.slice(0, 20).every((s) => s.includes('12.35')))
  assert.match(replies[20], /999/)
  f.tables.expenses[0].amount = 10
  assert.match(await f.ask(q), /10\.01/)
  assert.equal(f.reads(), 3)
  assert.equal(f.attempts(), 0)
})

test('bare ISO dates select a day, replace prior periods and keep relevant filters without AI', async () => {
  const f = fixture()
  f.tables.expenses.push(
    { ...base, id: '6', expense_date: '2026-10-05', amount: 50 },
    { ...base, id: '7', expense_date: '2026-10-05', category: 'travel', description: 'Bus', amount: 20 },
  )
  assert.match(await f.ask('2026-10-05'), /Total spending on 2026-10-05 was ₹70 across 2 expenses/)
  assert.match(await f.ask('2026-10-05', 'a', 'Food spending this month'), /Food spending on 2026-10-05 was ₹50/)
  assert.match(await f.ask('What about 2026-10-05?', 'a', 'Find Latte yesterday'), /Exact description.*₹50/)
  assert.match(await f.ask('And travel?', 'a', '2026-10-05'), /Travel spending on 2026-10-05 was ₹20/)
  assert.match(await f.ask('2026-10-06'), /0 expenses/)
  assert.match(await f.ask('2026-02-30'), /not a valid calendar date/)
  assert.equal(f.attempts(), 0)
})

test('multi-turn item, period, category, reset and ISO lookups stay local', async () => {
  const f = fixture()
  let summary = {}
  for (const [q, expect] of [
    ['Find Latte today', /Exact description .*12\.35/],
    ['What about last month?', /Exact description .*10 across/],
    ['And food?', /Food spending.*10 across/],
    ['Yesterday?', /Food spending on 2026-12-13/],
    ['Overall?', /Total spending on 2026-12-13/],
    ['How much did I spend on 2026-12-14?', /12\.35 across/],
    ['Compare food and travel this month', /Food spending.*\nTravel spending/],
    ['Hi', /Which Money/],
  ] as const) {
    let text = ''
    await answer(
      f.db,
      'a',
      date,
      q,
      summary,
      new AbortController().signal,
      (x) => {
        text += x
      },
      async () => assert.fail(),
    )
    assert.match(text, expect)
    summary = summarizeQuestion(summary, q)
  }
})

test('pgvector path uses filtered RPC and live preferences, no local note scans', async (t) => {
  const original = process.env.EXPENSE_RETRIEVAL
  t.after(() => {
    if (original) process.env.EXPENSE_RETRIEVAL = original
    else delete process.env.EXPENSE_RETRIEVAL
  })
  process.env.EXPENSE_RETRIEVAL = 'pgvector'
  let rpc = 0
  const db = createClient('https://example.invalid', 'anon', {
    global: {
      fetch: async (url, init) => {
        if (String(url).includes('/item_classifications')) return Response.json([])
        assert.match(String(url), /rpc\/expense_evidence/)
        assert.deepEqual(JSON.parse(String(init?.body)), {
          first_day: '2026-12-01',
          last_day: date,
          scope_category: null,
          search_text: 'coffee',
          item_only: true,
          min_score: 0.21,
        })
        rpc++
        return Response.json([
          { ...base, id: 'fresh', note: undefined, description: 'Test', similarity: 0.7 },
          { ...base, id: 'low', description: 'Other', similarity: 0.1 },
        ])
      },
    },
  })
  let text = ''
  await answer(
    db,
    'a',
    date,
    'Find coffee this month',
    {},
    new AbortController().signal,
    (x) => {
      text += x
    },
    async () => assert.fail(),
  )
  assert.match(text, /Related record.*Test/)
  assert.doesNotMatch(text, /Other/)
  assert.equal(rpc, 1)
})

test('custom endpoints must opt in, use distinct credentials and reject redirects or missing config', () => {
  const env = {
    ...process.env,
    OPENAI_API_KEY: 'default',
    EXPENSE_CHAT_PROVIDER: 'compatible',
    EXPENSE_CHAT_API_KEY: '',
    EXPENSE_CHAT_ENDPOINT: 'https://example.invalid/chat',
    EXPENSE_REASONING_MODEL: 'reason',
    EXPENSE_ROUTER_MODEL: 'route',
  }
  assert.throws(() => chatConfig(true, env), /incomplete/)
  env.EXPENSE_CHAT_API_KEY = 'separate'
  assert.equal(chatConfig(true, env).model, 'reason')
  assert.equal(chatConfig(false, env).key, 'separate')
  env.EXPENSE_CHAT_ENDPOINT = 'http://example.invalid'
  assert.throws(() => chatConfig(false, env), /invalid/)
  env.EXPENSE_CHAT_PROVIDER = 'off'
  assert.throws(() => chatConfig(false, env), /switched off/)
})

test('concurrent reasoning shares one reservation and stream, cancellation affects only its subscriber', async (t) => {
  const env = { ...process.env },
    original = globalThis.fetch
  t.after(() => {
    process.env = env
    globalThis.fetch = original
  })
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'fake',
    EXPENSE_CHAT_PROVIDER: 'compatible',
    EXPENSE_CHAT_API_KEY: 'separate',
    EXPENSE_REASONING_MODEL: 'reason',
    EXPENSE_CHAT_ENDPOINT: 'https://provider.invalid/chat',
  })
  let reservations = 0,
    provider = 0
  globalThis.fetch = async (input, init) => {
    if (String(input).includes('example.invalid')) {
      if (String(input).includes('/rpc/')) reservations++
      return Response.json('reservation')
    }
    provider++
    assert.equal(init?.redirect, 'error')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer separate')
    assert.equal(JSON.parse(String(init?.body)).max_tokens, 128)
    return new Response('data: {"choices":[{"delta":{"content":"f1"}}]}\n\ndata: [DONE]\n')
  }
  const lines: string[] = []
  const run = (signal: AbortSignal) => queryModel('x', date, 'why', {}, ['one', 'two'], signal, (x) => lines.push(x))
  const a = new AbortController()
  const first = run(a.signal),
    second = run(new AbortController().signal)
  a.abort()
  await assert.rejects(first)
  await second
  assert.equal(reservations, 1)
  assert.equal(provider, 1)
  assert.deepEqual(lines, ['two'])
})

test('real provider client retries transient errors once, rejects malformed plans, never retries quota', async (t) => {
  const env = { ...process.env }
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
    process.env = env
  })
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'fake',
    OPENAI_API_KEY: 'fake',
  })
  let count = 0
  let status = 503
  globalThis.fetch = async (input) => {
    if (String(input).includes('example.invalid')) return Response.json('reservation')
    count++
    return Response.json({ error: { code: status === 429 ? 'insufficient_quota' : 'invalid' } }, { status })
  }
  const run = () => queryModel('a', date, 'question', {}, [], new AbortController().signal, () => {})
  await assert.rejects(run(), /provider failed/)
  assert.equal(count, 2)
  status = 200
  await assert.rejects(run(), /invalid/)
  status = 429
  await assert.rejects(run(), /credits are exhausted/)
  await assert.rejects(run(), /credits are exhausted/)
  assert.equal(count, 4)
})
