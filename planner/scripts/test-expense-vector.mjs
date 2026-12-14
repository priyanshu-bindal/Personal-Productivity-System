import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import pg from 'pg'

// Roll back all DDL and synthetic fixtures, even on failure. Never touch public.expenses.
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required')
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 })
const migration = readFileSync(new URL('../supabase/migrations/012_expense_retrieval.sql', import.meta.url), 'utf8')
  .replaceAll('public.', 'vector_test.')
  .replaceAll('expense_search', 'vector_test_index')
const owner = randomUUID(),
  other = randomUUID(),
  id = randomUUID()
async function search(text, category = 'food', threshold = 0.21) {
  const start = performance.now()
  const result = await db.query("select * from vector_test.expense_evidence('2026-12-01','2026-12-14',$1,$2,true,$3)", [
    category,
    text,
    threshold,
  ])
  return { count: result.rows.length, ms: Math.round(performance.now() - start) }
}
try {
  await db.connect()
  await db.query("begin; set local lock_timeout='2s'; set local statement_timeout='10s'")
  await db.query(
    'create schema vector_test; grant usage on schema vector_test to authenticated; create table vector_test.expenses(id uuid primary key,user_id uuid,description text,note text,amount numeric,category text,expense_date date,kind text,kind_source text,deleted_at timestamptz); grant select on vector_test.expenses to authenticated',
  )
  await db.query("insert into vector_test.expenses values ($1,$2,'Latte','office',12,'food','2026-12-11')", [id, owner])
  await db.query(migration)
  await db.query(
    "insert into vector_test.expenses values (gen_random_uuid(),$1,'Latte',null,123,'food','2026-12-11'),(gen_random_uuid(),$2,'Latte',null,6,'travel','2026-12-12'),(gen_random_uuid(),$2,'Latte',null,12,'food','2026-11-01')",
    [other, owner],
  )
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [owner])
  await db.query('set local role authenticated')
  const cold = await search('coffee')
  assert.equal(cold.count, 1)
  const times = []
  for (let i = 0; i < 10; i++) times.push((await search('coffee')).ms)
  assert.equal((await search('office')).count, 1)
  assert.equal((await search('coffee', 'food', 0.99)).count, 0)
  assert.equal((await search('coffee', null)).count, 2)
  assert.equal((await search('taxi')).count, 0)
  await db.query('reset role')
  const version = async () =>
    (await db.query('select ctid from vector_test_index.documents where expense_id=$1', [id])).rows[0]?.ctid
  const before = await version()
  await db.query('update vector_test.expenses set amount=23 where id=$1', [id])
  assert.equal(await version(), before)
  await db.query("update vector_test.expenses set description='Bus',note=null where id=$1", [id])
  assert.notEqual(await version(), before)
  assert.equal((await search('office')).count, 0)
  assert.equal((await search('coffee')).count, 0)
  assert.equal((await search('commute')).count, 1)
  await db.query('update vector_test.expenses set deleted_at=now() where id=$1', [id])
  assert.equal(await version(), undefined)
  await db.query('update vector_test.expenses set deleted_at=null where id=$1', [id])
  assert.ok(await version())
  await db.query('delete from vector_test.expenses where id=$1', [id])
  assert.equal(await version(), undefined)
  console.log({ cold_ms: cold.ms, warm_ms: times })
} catch (e) {
  console.error(e.code, e.position, e.message?.slice(0, 120))
  process.exitCode = 1
} finally {
  await db.query('rollback').catch(() => {})
  await db.end()
}
