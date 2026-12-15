import { createHash, randomUUID } from 'node:crypto'

// One expiring hash per account. A delayed reader cannot refill a hash
// that was deleted by a mutation or expired during the database query.
const read = `
  if redis.call('HSETNX', KEYS[1], '_generation', ARGV[1]) == 1 then
    redis.call('EXPIRE', KEYS[1], 45)
  end
  return redis.call('HMGET', KEYS[1], '_generation', ARGV[2])
`
const fill = `
  if redis.call('HGET', KEYS[1], '_generation') == ARGV[1] then
    return redis.call('HSET', KEYS[1], ARGV[2], ARGV[3])
  end
  return 0
`

type Area = 'money' | 'workspace'

function accountKey(userId: string, area: Area) {
  const scope = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.VERCEL_ENV ?? process.env.NODE_ENV, userId]
  return 'focusflow:' + area + ':v1:' + createHash('sha256').update(JSON.stringify(scope)).digest('hex')
}

function redisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_URL ? process.env.UPSTASH_REDIS_REST_TOKEN : process.env.KV_REST_API_TOKEN
  return url && token ? { url, token } : null
}

function trace(source: string, field: string) {
  if (process.env.NODE_ENV === 'development') {
    console.info(field.startsWith('workspace:') ? '[navbar-cache]' : '[money-cache]', source, field.replace(/^workspace:/, '').split(':')[0])
  }
}

// Share across route bundles in one Node process. Never layer this over
// configured Redis, where another server may have invalidated the account.
type Entry = { expires: number; pending?: Promise<unknown>; json?: string }
const runtime = globalThis as typeof globalThis & { focusFlowNavigation?: Map<string, Entry> }
const local = runtime.focusFlowNavigation ??= new Map<string, Entry>()
const maxBytes = 512_000

async function localRead<T>(account: string, field: string, load: () => Promise<T>, complete: (data: T) => boolean) {
  const key = account + ':' + field
  const now = Date.now()
  const hit = local.get(key)
  if (hit && hit.expires > now) {
    if (hit.json !== undefined) {
      trace('memory hit', field)
      return JSON.parse(hit.json) as T
    }
    if (hit.pending) {
      trace('memory joined', field)
      return hit.pending as Promise<T>
    }
  }
  trace('memory miss', field)
  for (const [name, entry] of local) {
    if (entry.expires <= now) local.delete(name)
  }
  if (local.size >= 32) local.delete(local.keys().next().value!)
  const entry: Entry = { expires: now + 30_000, pending: load() }
  local.set(key, entry)
  try {
    const value = await entry.pending as T
    if (local.get(key) === entry && complete(value)) {
      const json = JSON.stringify(value)
      if (Buffer.byteLength(json) <= maxBytes) entry.json = json
    }
    return value
  } finally {
    delete entry.pending
    if (!entry.json && local.get(key) === entry) local.delete(key)
  }
}

async function command(args: string[]): Promise<unknown> {
  const config = redisConfig()
  if (!config) return
  const { url, token } = config
  try {
    if (!url.startsWith('https://')) throw new Error()
    const response = await fetch(url, {
      method: 'POST', cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(args), signal: AbortSignal.timeout(300),
    })
    if (!response.ok) throw new Error()
    const body = await response.json()
    if (body.error) throw new Error()
    return body.result
  } catch {
    console.warn('Navigation Redis request failed', args[0])
  }
}

export async function invalidateArea(userId: string, area: Area) {
  const key = accountKey(userId, area)
  for (const name of local.keys()) {
    if (name.startsWith(key + ':')) local.delete(name)
  }
  await command(['DEL', key])
}

// Only pass JSON data here. Build Date objects after reading the cache.
export async function readThrough<T>(
  schedule: (task: () => Promise<void>) => void,
  userId: string, field: string, load: () => Promise<T>, complete: (value: T) => boolean,
  area: Area = 'money',
): Promise<T> {
  const key = accountKey(userId, area)
  if (!redisConfig()) return localRead(key, field, load, complete)
  const entry = await command(['EVAL', read, '1', key, randomUUID(), field])
  if (!Array.isArray(entry) || typeof entry[0] !== 'string') return load()
  if (typeof entry[1] === 'string') {
    try {
      const value = JSON.parse(entry[1])
      if (complete(value)) {
        trace('redis hit', field)
        return value
      }
    } catch {
      // Replace unreadable entries from the database.
    }
  }
  trace('redis miss', field)
  const value = await load()
  if (complete(value)) {
    schedule(async () => {
      const json = JSON.stringify(value)
      if (Buffer.byteLength(json) <= maxBytes) {
        await command(['EVAL', fill, '1', key, entry[0], field, json])
      }
    })
  }
  return value
}
