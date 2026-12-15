import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { invalidateArea, readThrough } from './navigation-redis.ts'

const invalidateMoney = (id: string) => invalidateArea(id, 'money')

test('Money cache with a simulated Redis REST endpoint', async t => {
  const previous = process.env
  process.env = { ...previous, UPSTASH_REDIS_REST_URL: 'https://redis.invalid', UPSTASH_REDIS_REST_TOKEN: 'test' }
  t.after(() => { process.env = previous })
  const hashes = new Map<string, Map<string, string>>()
  let offline = false
  const request = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (offline) throw new Error('offline')
    const [op, script, , key, generation, field, value] = JSON.parse(String(init.body))
    if (op === 'DEL') return Response.json({ result: Number(hashes.delete(script)) })
    const hash = hashes.get(key) ?? new Map<string, string>()
    if (script.includes('HSETNX')) {
      if (!hash.has('_generation')) hash.set('_generation', generation)
      hashes.set(key, hash)
      return Response.json({ result: [hash.get('_generation'), hash.get(field)] })
    }
    if (hash.get('_generation') === generation) hash.set(field, value)
    return Response.json({ result: 1 })
  })
  const writes: (() => Promise<void>)[] = []
  const flush = () => Promise.all(writes.splice(0).map(write => write()))
  let loads = 0
  const get = (id: string, field = 'summary', complete = true) =>
    readThrough(task => writes.push(task), id, field, async () => ++loads, () => complete)

  assert.equal(await get('a'), 1)
  await flush()
  assert.equal(await get('a'), 1)
  assert.equal(await get('b'), 2)
  assert.equal(await get('a', 'goals'), 3)
  await flush()
  await invalidateMoney('a')
  assert.equal(await get('b'), 2)
  assert.equal(await get('a'), 4)
  assert.equal(await get('a', 'goals'), 5)
  await invalidateMoney('a')
  assert.equal(await get('a'), 6)
  writes.reverse() // Let the old response finish after the fresh one.
  await flush()
  assert.equal(await get('a'), 6)
  assert.equal(await get('a', 'goals'), 7)
  await flush()

  assert.equal(await get('c', 'summary', false), 8)
  await flush()
  assert.equal(await get('c'), 9)
  await flush()
  hashes.clear() // Simulate expiration.
  assert.equal(await get('c'), 10)
  await flush()
  let skillLoads = 0
  const skills = (id: string) => readThrough(
    task => writes.push(task), id, 'workspace:skills', async () => ++skillLoads, Number.isInteger, 'workspace',
  )
  assert.equal(await skills('a'), 1)
  await flush()
  await invalidateMoney('a')
  assert.equal(await skills('a'), 1)
  assert.equal(await skills('b'), 2)
  await flush()
  await invalidateArea('a', 'workspace')
  assert.equal(await skills('b'), 2)
  assert.equal(await skills('a'), 3)
  await flush()
  offline = true
  t.mock.method(console, 'warn', () => {})
  assert.equal(await get('c'), 11)
  await invalidateMoney('c')
  const calls = request.mock.callCount()
  delete process.env.UPSTASH_REDIS_REST_TOKEN
  assert.equal(await get('c'), 12)
  assert.equal(request.mock.callCount(), calls)
  assert.equal(writes.length, 0)
})

test('without Redis, reuse reads and discard invalidated or incomplete loads', async t => {
  const previous = process.env
  process.env = { ...previous, UPSTASH_REDIS_REST_URL: '', KV_REST_API_URL: '' }
  t.after(() => { process.env = previous })
  const clock = t.mock.method(Date, 'now', () => 1000)
  let calls = 0
  const get = (id: string, complete = true) => readThrough(
    () => assert.fail('unexpected Redis write'), id, 'summary', async () => ++calls, () => complete,
  )
  assert.deepEqual(await Promise.all([get('one'), get('one')]), [1, 1])
  assert.equal(await get('one'), 1)
  assert.equal(await get('two'), 2)
  await invalidateMoney('one')
  const slow = get('one')
  await invalidateMoney('one')
  await slow
  assert.equal(await get('one', false), 4)
  assert.equal(await get('one'), 5)
  assert.equal(await get('two'), 2)
  clock.mock.mockImplementation(() => 32000)
  assert.equal(await get('two'), 6)
  await invalidateMoney('one')
  await invalidateMoney('two')
})

test('workspace fallback shares skills across tabs and invalidates independently of Money', async t => {
  const previous = process.env
  process.env = { ...previous, UPSTASH_REDIS_REST_URL: '', KV_REST_API_URL: '' }
  t.after(() => { process.env = previous })
  let loads = 0
  const get = (field: string) => readThrough(
    () => assert.fail(), 'owner', 'workspace:' + field, async () => ++loads, Number.isInteger, 'workspace',
  )
  assert.equal(await get('skills'), 1)
  assert.equal(await get('calendar:2026-12-14:2026-12-20'), 2)
  assert.equal(await get('calendar:2026-12-21:2026-12-27'), 3)
  await invalidateMoney('owner')
  assert.equal(await get('skills'), 1)
  await invalidateArea('owner', 'workspace')
  assert.equal(await get('skills'), 4)
  await invalidateArea('owner', 'workspace')
})

test('live Redis fill, hit and invalidation', { skip: process.env.TEST_MONEY_REDIS !== '1' }, async () => {
  assert.ok(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)
  assert.ok(process.env.UPSTASH_REDIS_REST_URL ? process.env.UPSTASH_REDIS_REST_TOKEN : process.env.KV_REST_API_TOKEN)
  const id = randomUUID()
  let loads = 0
  const get = async () => {
    const writes: Promise<void>[] = []
    const result = await readThrough(task => writes.push(task()), id, 'probe', async () => ++loads, Number.isInteger)
    await Promise.all(writes)
    return result
  }
  try {
    assert.equal(await get(), 1)
    assert.equal(await get(), 1, 'Expected Redis to serve the second read')
    await invalidateMoney(id)
    assert.equal(await get(), 2)
  } finally {
    await invalidateMoney(id)
  }
})
