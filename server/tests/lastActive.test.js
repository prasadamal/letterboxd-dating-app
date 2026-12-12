import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-last-active-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { lastActiveIsStale, LAST_ACTIVE_EVERY_MS, authMiddleware, signToken } = await import('../middleware/auth.js')
const { supabase } = await import('../supabaseClient.js')

const now = Date.parse('2026-12-12T12:00:00Z')

test('activity is written at most once an hour', () => {
  assert.equal(lastActiveIsStale(null, now), true, 'never recorded')
  assert.equal(lastActiveIsStale(new Date(now - LAST_ACTIVE_EVERY_MS).toISOString(), now), true)
  assert.equal(lastActiveIsStale(new Date(now - 5 * 60_000).toISOString(), now), false)
})

test('a signed-in request records activity for a member last seen long ago, without waiting for it', async () => {
  const id = '00000000-0000-4000-8000-000000000001'
  const updates = []
  const original = supabase.from
  supabase.from = (table) => ({
    select() { return this },
    update(patch) { updates.push({ table, patch }); return this },
    eq() { return this },
    maybeSingle: async () => ({ data: { id, is_active: true, last_active_at: '2026-01-01T00:00:00Z' }, error: null }),
    then(resolve, reject) { return Promise.resolve({ data: null, error: null }).then(resolve, reject) }
  })
  try {
    let passed = false
    await authMiddleware({ headers: { authorization: `Bearer ${signToken({ id })}` } }, {}, () => { passed = true })
    assert.equal(passed, true)
    assert.equal(updates.length, 1)
    assert.equal(updates[0].table, 'users')
    assert.ok(updates[0].patch.last_active_at)
  } finally {
    supabase.from = original
  }
})
