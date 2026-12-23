import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-profile-update-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')
const { supabase } = await import('../supabaseClient.js')

const member = '00000000-0000-4000-8000-000000000001'
const peer = '00000000-0000-4000-8000-000000000002'

// Every single-row read finds an active member; lists are empty. Writes of profile fields are recorded (not the
// "last active" stamp or the completeness score, which are saved on their own).
const PROFILE_FIELDS = ['display_name', 'hobbies', 'country', 'city']
async function withServer(run) {
  const original = supabase.from
  const updates = []
  supabase.from = (table) => {
    const row = () => ({ data: table === 'users' ? { id: member, display_name: 'Anna', is_active: true, country: 'India', city: 'India' } : null, error: null })
    const query = {
      update(values) {
        if (table === 'users' && PROFILE_FIELDS.some((field) => field in values)) updates.push(values)
        return this
      },
      maybeSingle: async () => row(),
      single: async () => row(),
      then: (resolve, reject) => Promise.resolve({ data: [], count: 0, error: null }).then(resolve, reject)
    }
    for (const step of ['select', 'eq', 'neq', 'in', 'or', 'is', 'not', 'gt', 'gte', 'order', 'limit', 'range', 'insert', 'upsert', 'delete']) query[step] = () => query
    return query
  }
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const headers = { Authorization: `Bearer ${signToken({ id: member })}`, 'Content-Type': 'application/json' }
  const send = (method, path, body) => fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, { method, headers, body: JSON.stringify(body) })
  try {
    await run({ save: (body) => send('PUT', '/users/profile', body), send, updates })
  } finally {
    supabase.from = original
    await new Promise((resolve) => server.close(resolve))
  }
}

test('a name of only spaces is refused, and saved names are trimmed', async () => {
  await withServer(async ({ save, updates }) => {
    assert.equal((await save({ name: '     ' })).status, 400)
    assert.equal(updates.length, 0)
    assert.equal((await save({ name: '  Anna  ' })).status, 200)
    assert.equal(updates[0].display_name, 'Anna')
  })
})

test('hobbies are limited and checked like the rest of the profile', async () => {
  await withServer(async ({ save, updates }) => {
    assert.equal((await save({ hobbies: Array.from({ length: 13 }, (_, i) => `hobby ${i}`) })).status, 400, 'too many')
    assert.equal((await save({ hobbies: ['x'.repeat(41)] })).status, 400, 'too long')
    const blocked = await save({ hobbies: ['Cinema', 'send nudes'] })
    assert.equal(blocked.status, 422)
    assert.equal((await blocked.json()).code, 'CONTENT_BLOCKED')
    assert.equal(updates.length, 0)
    assert.equal((await save({ hobbies: ['Cinema', ' Chess '] })).status, 200)
    assert.deepEqual(updates[0].hobbies, ['Cinema', 'Chess'])
  })
})

test('a member can take their country off their profile again', async () => {
  await withServer(async ({ save, updates }) => {
    assert.equal((await save({ country: '  ' })).status, 200)
    assert.equal(updates[0].country, '')
    assert.equal(updates[0].city, '', 'sign-up copied the country into city, which profiles would show instead')
    assert.equal((await save({ country: ' Sri   Lanka ' })).status, 200)
    const saved = updates.find((values) => values.country === 'Sri Lanka')
    assert.ok(saved)
    assert.equal('city' in saved, false)
    assert.equal((await save({ country: 'x' })).status, 400)
  })
})

test('a message of only spaces is a 400, not a server error', async () => {
  await withServer(async ({ send }) => {
    const res = await send('POST', '/messages', { toUserId: peer, text: '   \n ' })
    assert.equal(res.status, 400)
    assert.equal((await res.json()).code, 'VALIDATION_ERROR')
  })
})
