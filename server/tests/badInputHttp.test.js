import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-bad-input-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')
const { supabase } = await import('../supabaseClient.js')
const { cutText } = await import('../lib/storableText.js')
const { normalizePrompts } = await import('../lib/profilePrompts.js')

const viewer = '00000000-0000-4000-8000-000000000001'
const peer = '00000000-0000-4000-8000-000000000002'

// Records which tables were asked; users answer "active member", everything else is empty.
function stubSupabase() {
  const tables = []
  const stored = []
  const original = supabase.from
  supabase.from = (table) => {
    tables.push(table)
    const result = () => ({ data: table === 'users' ? { id: viewer, is_active: true } : null, error: null })
    const query = {
      select() { return this },
      insert(row) { stored.push([table, row]); return this },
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
  return { tables, stored, restore: () => { supabase.from = original } }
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

test('half an emoji or a NUL character is taken out of a text, so it can be stored', async () => {
  await withServer(async (base, headers, stub) => {
    // As it comes from a phone: JSON may carry both, the database takes neither.
    const send = (message) => fetch(`${base}/api/v1/feedback`, { method: 'POST', headers, body: JSON.stringify({ category: 'idea', message }) })
    for (const [typed, kept] of [
      ['More Malayalam films \ud83d', 'More Malayalam films'],
      ['a\u0000b\udc4d c', 'ab c'],
      ['Loved it 😀 ❤️ 👨‍👩‍👧', 'Loved it 😀 ❤️ 👨‍👩‍👧']
    ]) {
      stub.stored.length = 0
      assert.equal((await send(typed)).status, 201, JSON.stringify(typed))
      assert.deepEqual(stub.stored.map(([table, row]) => [table, row.message]), [['feedback', kept]])
    }
    assert.equal((await send('\ud83d\ud83d\ud83d')).status, 400, 'nothing left to store')
  })
})

test('a text deeper than the server can call itself is looked through without failing', async () => {
  await withServer(async (base, headers) => {
    const deep = '['.repeat(60_000) + ']'.repeat(60_000)
    const res = await fetch(`${base}/api/v1/feedback`, { method: 'POST', headers, body: `{"category":"idea","message":"hello","x":${deep}}` })
    assert.equal(res.status, 201)
  })
})

test('a film id larger than the database can hold is a 400, not a 500', async () => {
  await withServer(async (base, headers, stub) => {
    const id = 99_999_999_999
    for (const [method, path, body] of [
      ['PUT', '/users/film-picks', { loved: [id], hated: [] }],
      ['PUT', '/users/favorite', { movieId: id }],
      ['PUT', '/users/top-films', { movieIds: [id] }],
      ['POST', '/challenges/three', { movieIds: [id, id + 1, id + 2] }]
    ]) {
      const res = await fetch(`${base}/api/v1${path}`, { method, headers, body: JSON.stringify(body) })
      assert.equal(res.status, 400, path)
    }
    assert.ok(!stub.tables.includes('movies'), 'no film lookup for a bad id')
  })
})

test('a text is cut before an emoji, not through it', () => {
  assert.equal(cutText('Hi 😀', 4), 'Hi ')
  assert.equal(cutText('Hi 😀', 5), 'Hi 😀')
  assert.deepEqual(normalizePrompts([{ key: 'overrated', answer: 'x'.repeat(119) + '😀' }]), [{ key: 'overrated', answer: 'x'.repeat(119) }])
})
