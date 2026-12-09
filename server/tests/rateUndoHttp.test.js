import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-rate-undo-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')
const { supabase } = await import('../supabaseClient.js')

const viewer = '00000000-0000-4000-8000-000000000001'

// Records every user_ratings delete with its filters; other tables answer "active member".
function stubSupabase() {
  const deletes = []
  const original = supabase.from
  supabase.from = (table) => {
    const call = { table, op: 'select', filters: [] }
    const result = () => ({ data: table === 'users' ? { id: viewer, is_active: true } : null, error: null })
    const query = {
      select() { return this },
      delete() { call.op = 'delete'; deletes.push(call); return this },
      eq(column, value) { call.filters.push([column, value]); return this },
      limit() { return this },
      maybeSingle: async () => result(),
      single: async () => result(),
      then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject) }
    }
    return query
  }
  return { deletes, restore: () => { supabase.from = original } }
}

test('undo removes only the signed-in member’s answer for that film, on both API prefixes', async () => {
  const stub = stubSupabase()
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const base = `http://127.0.0.1:${server.address().port}`
    const auth = { Authorization: `Bearer ${signToken({ id: viewer })}` }
    for (const prefix of ['/api', '/api/v1']) {
      const res = await fetch(`${base}${prefix}/movies/42/rate`, { method: 'DELETE', headers: auth })
      assert.equal(res.status, 200)
      assert.deepEqual(await res.json(), { ok: true })
    }
    const ratingDeletes = stub.deletes.filter((d) => d.table === 'user_ratings')
    assert.equal(ratingDeletes.length, 2)
    for (const d of ratingDeletes) assert.deepEqual(d.filters, [['user_id', viewer], ['movie_id', 42]])

    assert.equal((await fetch(`${base}/api/v1/movies/42/rate`, { method: 'DELETE' })).status, 401, 'signed-in only')
    assert.equal((await fetch(`${base}/api/v1/movies/not-a-film/rate`, { method: 'DELETE', headers: auth })).status, 400)
    assert.equal(stub.deletes.filter((d) => d.table === 'user_ratings').length, 2, 'refused requests delete nothing')
  } finally {
    stub.restore()
    await new Promise((resolve) => server.close(resolve))
  }
})
