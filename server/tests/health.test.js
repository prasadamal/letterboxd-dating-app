import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHealthHandler } from '../health.js'

async function health(run) {
  const database = { from: (table) => ({ select: (columns) => ({ limit: () => ({ abortSignal: () => run(table, columns) }) }) }) }
  let status, body
  const response = { status(value) { status = value; return this }, json(value) { body = value } }
  await createHealthHandler({ database, configuration: { NODE_ENV: 'production' }, missingConfig: () => [] })({}, response)
  return { status, body }
}
test('readiness accepts a healthy database', async () => {
  const result = await health(async () => ({ error: null }))
  assert.equal(result.status, 200)
  assert.equal(result.body.db, 'up')
})
test('readiness fails for a database error without leaking its details', async () => {
  const result = await health(async () => ({ error: { message: 'private database detail' } }))
  assert.equal(result.status, 503)
  assert.equal(result.body.ok, false)
  assert.ok(!JSON.stringify(result.body).includes('private database detail'))
})
test('readiness catches transport failures', async () => {
  assert.equal((await health(async () => { throw new Error('network down') })).status, 503)
})
test('readiness fails with a clear reason while the auth migration is not applied', async () => {
  const result = await health(async (table) => (table === 'users' ? { error: { message: 'column users.auth_version does not exist' } } : { error: null }))
  assert.equal(result.status, 503)
  assert.equal(result.body.db, 'migration_pending')
  assert.ok(!JSON.stringify(result.body).includes('does not exist'))
})
test('a database that answers too slowly is down, not behind on its migrations', async () => {
  const slow = (signal) => new Promise((resolve) => signal.addEventListener('abort', () => resolve({ error: { message: 'AbortError' } })))
  const database = { from: (table) => ({ select: () => ({ limit: () => ({ abortSignal: (signal) => (table === 'platform_settings' ? Promise.resolve({ error: null }) : slow(signal)) }) }) }) }
  let answer
  const response = { status(value) { answer = { status: value }; return this }, json(body) { answer.db = body.db } }
  await createHealthHandler({ database, configuration: { NODE_ENV: 'production' }, missingConfig: () => [], timeoutMs: 20 })({}, response)
  assert.deepEqual(answer, { status: 503, db: 'down' })
})
test('one server: the migrations are looked at until they are there, then a check is one read, and a failed database still shows', async () => {
  let migrated = false
  let down = false
  const reads = []
  const run = async (table) => {
    reads.push(table)
    if (down) return { error: { message: 'connection refused' } }
    return { error: table === 'users' && !migrated ? { message: 'column users.auth_version does not exist' } : null }
  }
  const database = { from: (table) => ({ select: () => ({ limit: () => ({ abortSignal: () => run(table) }) }) }) }
  const handler = createHealthHandler({ database, configuration: { NODE_ENV: 'production' }, missingConfig: () => [] })
  const check = async () => {
    reads.length = 0
    let answer
    const response = { status(value) { answer = { status: value }; return this }, json(body) { answer.db = body.db } }
    await handler({}, response)
    return { ...answer, reads: reads.length }
  }
  assert.deepEqual(await check(), { status: 503, db: 'migration_pending', reads: 2 })
  assert.deepEqual(await check(), { status: 503, db: 'migration_pending', reads: 2 })
  migrated = true
  assert.deepEqual(await check(), { status: 200, db: 'up', reads: 3 })
  assert.deepEqual(await check(), { status: 200, db: 'up', reads: 1 })
  down = true
  assert.deepEqual(await check(), { status: 503, db: 'down', reads: 1 })
  down = false
  assert.deepEqual(await check(), { status: 200, db: 'up', reads: 1 })
})
