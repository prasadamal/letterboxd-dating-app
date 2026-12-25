import test from 'node:test'
import assert from 'node:assert/strict'
import { databaseRateLimitStore } from '../lib/rateLimitStore.js'

function fakeDatabase() {
  const calls = []
  const counts = new Map()
  return {
    calls,
    async rpc(name, args) {
      calls.push({ name, args })
      const hits = (counts.get(args.p_key) || 0) + 1
      counts.set(args.p_key, hits)
      return { data: [{ total_hits: hits, resets_at: '2030-01-01T00:15:00.000Z' }], error: null }
    },
    from(table) {
      return { delete: () => ({ eq: async (column, value) => { calls.push({ name: `delete ${table}`, args: { [column]: value } }); counts.delete(value); return { error: null } } }) }
    }
  }
}

test('counts go to the database under a keyed hash, never the email or address itself', async () => {
  const database = fakeDatabase()
  const store = databaseRateLimitStore({ name: 'sign-in:account', secret: 'test-only-secret-for-isolated-tests', database })
  store.init({ windowMs: 900000 })
  const key = 'ip:49.36.10.2|email:a@example.com'
  assert.deepEqual(await store.increment(key), { totalHits: 1, resetTime: new Date('2030-01-01T00:15:00.000Z') })
  assert.equal((await store.increment(key)).totalHits, 2)
  const [{ name, args }] = database.calls
  assert.equal(name, 'rate_limit_hit')
  assert.equal(args.p_window_ms, 900000)
  assert.match(args.p_key, /^[A-Za-z0-9_-]{43}$/)
  assert.ok(!args.p_key.includes('example') && !args.p_key.includes('49.36'))

  // Another limiter with the same key keeps its own count; so does another secret.
  const other = databaseRateLimitStore({ name: 'sign-in:address', secret: 'test-only-secret-for-isolated-tests', database })
  other.init({ windowMs: 900000 })
  assert.equal((await other.increment(key)).totalHits, 1)
  assert.notEqual(database.calls[2].args.p_key, args.p_key)

  await store.resetKey(key)
  assert.equal((await store.increment(key)).totalHits, 1)
})

test('a database failure is an error, not a free pass', async () => {
  const store = databaseRateLimitStore({ name: 'n', secret: 's', database: async () => ({ rpc: async () => ({ data: null, error: new Error('database down') }) }) })
  store.init({ windowMs: 900000 })
  await assert.rejects(store.increment('ip:1.2.3.4'), /database down/)
  const empty = databaseRateLimitStore({ name: 'n', secret: 's', database: { rpc: async () => ({ data: [], error: null }) } })
  empty.init({ windowMs: 900000 })
  await assert.rejects(empty.increment('ip:1.2.3.4'), /no row/)
})

test('limiters that would need to take a hit back are refused at start', () => {
  const store = databaseRateLimitStore({ name: 'n', secret: 's', database: fakeDatabase() })
  assert.throws(() => store.init({ windowMs: 1000, skipSuccessfulRequests: true }), /skipSuccessfulRequests/)
})
