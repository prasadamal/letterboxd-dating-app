// A friend code only asks. Nobody sees the other's profile, films or match until both have said yes.
import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { signToken } = await import('../middleware/auth.js')
const { verifyGoogleIdToken } = await import('../services/googleAuthService.js')
const { anyOf } = await import('./memoryDatabase.js')

const id = (n) => `00000000-0000-4000-8000-00000000000${n}`
const ASHA = id(1), BEN = id(2), CARA = id(3)

/** An in-memory stand-in for the tables these routes read; any other table is empty. */
async function withApp(run) {
  const person = (userId, name, code) => ({ id: userId, display_name: name, referral_code: code, email: `${name}@example.com`, age: 30, gender: 'nonbinary', city: 'Kochi', photo_url: null, auth_version: 0, is_active: true, deleted_at: null })
  const db = {
    users: [person(ASHA, 'Asha', 'TTASHA2222'), person(BEN, 'Ben', 'TTBEN22222'), person(CARA, 'Cara', 'TTCARA2222')],
    film_friends: [], blocks: [], push_tokens: [ASHA, BEN, CARA].map((user_id) => ({ user_id, token: `push-${user_id}` }))
  }
  const from = (table) => {
    const rows = (db[table] ||= [])
    const filters = []
    let result = null
    let removing = false
    const matching = () => rows.filter((row) => filters.every((keep) => keep(row)))
    const query = new Proxy({}, {
      get(_target, step) {
        if (step === 'eq') return (key, value) => (filters.push((row) => row[key] === value), query)
        if (step === 'in') return (key, values) => (filters.push((row) => values.includes(row[key])), query)
        if (step === 'or') return (text) => (filters.push(anyOf(text)), query)
        if (step === 'maybeSingle' || step === 'single') return async () => ({ data: matching()[0] || null, error: null })
        if (step === 'delete') return () => (removing = true, db.deletes = (db.deletes || 0) + 1, query)
        if (step === 'upsert') return (added) => {
          result = added.filter((row) => !rows.some((r) => r.user_id === row.user_id && r.friend_id === row.friend_id))
          rows.push(...result)
          return query
        }
        if (step === 'then') return (resolve) => {
          if (removing) db[table] = rows.filter((row) => !matching().includes(row))
          return resolve({ data: result || matching(), count: 0, error: null })
        }
        return () => query
      }
    })
    return query
  }
  const original = { from: supabase.from, rpc: supabase.rpc, fetch: globalThis.fetch }
  const pushes = []
  supabase.from = from
  supabase.rpc = async () => ({ data: [], error: null })
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('https://exp.host/')) return original.fetch(url, init)
    pushes.push(...JSON.parse(init.body).map((message) => ({ to: message.to, event: message.data.event, text: `${message.title} ${message.body}` })))
    return new Response(JSON.stringify({ data: [{ status: 'ok' }] }), { status: 200 })
  }
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/v1/friends`
  const as = (userId) => async (method, path = '', body) => {
    const headers = { Authorization: `Bearer ${signToken({ id: userId, authVersion: 0 })}`, 'Content-Type': 'application/json' }
    const res = await original.fetch(base + path, { method, headers, body: body && JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }
  try {
    await run({ db, pushes, asha: as(ASHA), ben: as(BEN), cara: as(CARA) })
  } finally {
    Object.assign(supabase, { from: original.from, rpc: original.rpc })
    globalThis.fetch = original.fetch
    await new Promise((resolve) => server.close(resolve))
  }
}

test('a code asks, and only accepting makes two people friends', () =>
  withApp(async ({ pushes, asha, ben, cara }) => {
    const asked = await ben('POST', '', { code: ' ttasha2222 ' })
    assert.deepEqual([asked.status, asked.body.status], [201, 'requested'])

    // Ben sees nothing of Asha yet, not even her name; Asha sees who asked and nothing more.
    const waiting = (await ben('GET')).body
    assert.deepEqual([waiting.friends, waiting.requests, waiting.sent], [[], [], 1])
    assert.equal((await ben('GET', `/compare/${ASHA}`)).status, 404)
    assert.equal((await asha('GET', `/compare/${BEN}`)).status, 404)
    const hers = (await asha('GET')).body
    assert.deepEqual(hers.friends, [])
    assert.deepEqual(hers.requests, [{ id: BEN, name: 'Ben', photo_url: null }])

    // Asking again changes nothing and doesn't ring again.
    assert.equal((await ben('POST', '', { code: 'TTASHA2222' })).body.status, 'requested')
    assert.equal((await cara('POST', `/${BEN}/accept`)).status, 404, 'nobody can accept what was not asked of them')
    assert.equal((await ben('POST', `/${ASHA}/accept`)).status, 404, 'nor accept their own request')

    assert.equal((await asha('POST', `/${BEN}/accept`)).body.status, 'friends')
    for (const [who, other] of [[asha, BEN], [ben, ASHA]]) {
      const list = (await who('GET')).body
      assert.deepEqual([list.friends.map((f) => f.id), list.requests, list.sent], [[other], [], 0])
      const compared = await who('GET', `/compare/${other}`)
      assert.equal(compared.status, 200)
      // "Nothing here is shown to anyone" is said where Meet people asks for these two.
      for (const person of [list.friends[0], compared.body.person]) assert.ok(person.name && !('age' in person) && !('gender' in person), JSON.stringify(person))
    }
    assert.deepEqual(pushes.map((p) => [p.to, p.event]), [[`push-${ASHA}`, 'friend_request'], [`push-${BEN}`, 'friend_accepted']])
    assert.doesNotMatch(JSON.stringify(pushes), /Asha|Ben/)
  }))

test('two people who type each other’s code are friends without another step', () =>
  withApp(async ({ asha, ben }) => {
    await ben('POST', '', { code: 'TTASHA2222' })
    assert.equal((await asha('POST', '', { code: 'TTBEN22222' })).body.status, 'friends')
    assert.equal((await ben('GET')).body.friends.length, 1)
  }))

test('a request can be turned down or taken back, and a friend removed, from either side', () =>
  withApp(async ({ db, asha, ben }) => {
    for (const ender of [asha, ben]) {
      await ben('POST', '', { code: 'TTASHA2222' })
      await ender('DELETE', `/${ender === asha ? BEN : ASHA}`)
      assert.deepEqual(db.film_friends, [])
      assert.equal((await asha('POST', `/${BEN}/accept`)).status, 404)
      await ben('POST', '', { code: 'TTASHA2222' })
      await asha('POST', `/${BEN}/accept`)
      const before = db.deletes
      await ender('DELETE', `/${ender === asha ? BEN : ASHA}`)
      assert.deepEqual(db.film_friends, [])
      assert.equal(db.deletes - before, 1, 'both directions in one request: a lost second one left the other person asking')
    }
  }))

test('asking again after a no, or after taking the request back, rings the phone once a day', () =>
  withApp(async ({ pushes, ben, cara }) => {
    const now = Date.now
    const rings = () => pushes.filter((p) => p.to === `push-${BEN}` && p.event === 'friend_request').length
    const ask = async () => assert.equal((await cara('POST', '', { code: 'TTBEN22222' })).body.status, 'requested')
    try {
      await ask()
      for (let i = 0; i < 3; i++) {
        await cara('DELETE', `/${BEN}`)
        await ask()
        await ben('DELETE', `/${CARA}`)
        await ask()
      }
      assert.deepEqual((await ben('GET')).body.requests.map((r) => r.id), [CARA], 'the request itself is there')
      assert.equal(rings(), 1)

      Date.now = () => now() + 24 * 60 * 60_000
      await cara('DELETE', `/${BEN}`)
      await ask()
      assert.equal(rings(), 2, 'a day later it rings again')
      await ben('POST', `/${CARA}/accept`)
      assert.equal(pushes.filter((p) => p.to === `push-${CARA}` && p.event === 'friend_accepted').length, 1, 'a yes always rings')
    } finally {
      Date.now = now
    }
  }))

test('blocked, suspended and deleted people can neither ask nor be accepted', () =>
  withApp(async ({ db, asha, ben }) => {
    await ben('POST', '', { code: 'TTASHA2222' })
    db.blocks.push({ blocker_id: ASHA, blocked_id: BEN })
    assert.deepEqual((await asha('GET')).body.requests, [])
    assert.equal((await asha('POST', `/${BEN}/accept`)).status, 404)
    assert.equal((await ben('POST', '', { code: 'TTASHA2222' })).status, 404)
    db.blocks.length = 0
    const him = db.users.find((u) => u.id === BEN)
    for (const change of [{ is_active: false }, { deleted_at: '2026-12-23T00:00:00Z' }]) {
      Object.assign(him, { is_active: true, deleted_at: null }, change)
      assert.deepEqual((await asha('GET')).body.requests, [])
      assert.equal((await asha('POST', `/${BEN}/accept`)).status, 404)
    }
  }))

test('Google out of reach is said in plain words, not as a server error', async () => {
  const original = globalThis.fetch
  const token = [{ alg: 'RS256', kid: 'k1' }, { sub: '1' }].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.') + '.x'
  const answers = [
    async () => { throw new TypeError('fetch failed') },
    async () => new Response('busy', { status: 500 }),
    async () => new Response('<html>', { status: 200 })
  ]
  try {
    for (const answer of answers) {
      globalThis.fetch = answer
      await assert.rejects(verifyGoogleIdToken(token, { clientIds: ['web'] }), (err) => err.status === 503 && err.code === 'GOOGLE_UNAVAILABLE')
    }
  } finally {
    globalThis.fetch = original
  }
})
