// An id that can't exist, or belongs to nothing, is "not found" on the admin page, not a server error.
import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-admin-ids-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
process.env.ADMIN_API_KEY = 'test-only-admin-key-0123456789abcdef'
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')

const MISSING = '00000000-0000-4000-8000-0000000000ff'

test('admin actions on an id that is not there answer 404', async () => {
  const original = supabase.from
  const asked = []
  // An empty database. As in the real one, single() is an error when there is no row.
  supabase.from = (table) => {
    asked.push(table)
    const query = {
      single: async () => ({ data: null, error: { code: 'PGRST116', message: 'no rows' } }),
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject)
    }
    for (const step of ['select', 'eq', 'is', 'in', 'order', 'limit', 'update', 'insert', 'delete']) query[step] = () => query
    return query
  }
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const call = async (method, path, body, key = process.env.ADMIN_API_KEY) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/admin${path}`, { method, headers: { 'x-admin-key': key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }
  const actions = (user, item) => [
    ['PATCH', `/users/${user}/verification`, { status: 'verified' }],
    ['PATCH', `/users/${user}/suspension`, { suspended: true }],
    ['PATCH', `/users/${user}/plus`, { days: 30 }],
    ['DELETE', `/users/${user}/photo`],
    ['PATCH', `/moderation/${item}`, { status: 'resolved' }],
    ['GET', `/moderation/${item}/chat`]
  ]
  try {
    for (const [user, item] of [['not-an-id', 'abc'], ['1', '0'], ["' or 1=1", '1.5'], ['%00', '99999999999999999999']]) {
      for (const [method, path, body] of [...actions(encodeURIComponent(user), item), ['PATCH', `/feedback/${item}`, { status: 'read' }]]) {
        const res = await call(method, path, body)
        assert.equal(res.status, 404, `${method} ${path}`)
        assert.equal(res.body.code, 'NOT_FOUND')
      }
    }
    assert.deepEqual(asked, [], 'an impossible id never reaches the database')
    for (const [method, path, body] of actions(MISSING, '12345')) {
      const res = await call(method, path, body)
      assert.equal(res.status, 404, `${method} ${path}: ${JSON.stringify(res.body)}`)
    }
    // Without the key, nobody learns whether an id is a real one.
    assert.equal((await call('PATCH', '/users/not-an-id/suspension', { suspended: true }, 'wrong')).status, 401)
  } finally {
    supabase.from = original
    await new Promise((resolve) => server.close(resolve))
  }
})
