import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-bad-input-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')
const { supabase } = await import('../supabaseClient.js')

const viewer = '00000000-0000-4000-8000-000000000001'
const peer = '00000000-0000-4000-8000-000000000002'

// Records which tables were asked; users answer "active member", everything else is empty.
function stubSupabase() {
  const tables = []
  const original = supabase.from
  supabase.from = (table) => {
    tables.push(table)
    const result = () => ({ data: table === 'users' ? { id: viewer, is_active: true } : null, error: null })
    const query = {
      select() { return this },
      eq() { return this },
      in() { return this },
      or() { return this },
      gt() { return this },
      order() { return this },
      limit() { return this },
      maybeSingle: async () => result(),
      single: async () => result(),
      then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject) }
    }
    return query
  }
  return { tables, restore: () => { supabase.from = original } }
}

async function withServer(run) {
  const stub = stubSupabase()
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    await run(`http://127.0.0.1:${server.address().port}`, { Authorization: `Bearer ${signToken({ id: viewer })}`, 'Content-Type': 'application/json' }, stub)
  } finally {
    stub.restore()
    await new Promise((resolve) => server.close(resolve))
  }
}

test('rating something that is not a film id is a 400, not a 500, and asks the database nothing about films', async () => {
  await withServer(async (base, headers, stub) => {
    for (const prefix of ['/api', '/api/v1']) {
      for (const id of ['abc', '0', '-3', '1.5', '99999999999']) {
        const res = await fetch(`${base}${prefix}/movies/${id}/rate`, { method: 'POST', headers, body: JSON.stringify({ reaction: 'love' }) })
        assert.equal(res.status, 400, `${prefix}/movies/${id}/rate`)
        assert.equal((await res.json()).code, 'VALIDATION_ERROR')
      }
    }
    assert.ok(!stub.tables.includes('movies'), 'no film lookup for a bad id')
  })
})

test('a chat poll with a "since" that is not a date is a 400', async () => {
  await withServer(async (base, headers) => {
    for (const prefix of ['/api', '/api/v1']) {
      const res = await fetch(`${base}${prefix}/messages/${peer}?since=not-a-date`, { headers })
      assert.equal(res.status, 400)
      assert.equal((await res.json()).code, 'VALIDATION_ERROR')
    }
  })
})
