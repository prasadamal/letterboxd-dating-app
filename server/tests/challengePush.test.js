import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-sweep-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { shouldNotifyOwner, CHALLENGE_PUSHES_PER_HOUR } = await import('../services/challengeService.js')

const owner = '00000000-0000-4000-8000-000000000001'
const responder = '00000000-0000-4000-8000-000000000002'

function stub({ blocked = false, recent = 1 }) {
  const original = supabase.from
  supabase.from = (table) => {
    const result = () => (table === 'blocks' ? { data: blocked ? [{ blocker_id: owner }] : [], error: null } : { data: null, count: recent, error: null })
    return {
      select() { return this },
      or() { return this },
      eq() { return this },
      gte() { return this },
      limit() { return this },
      then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject) }
    }
  }
  return () => { supabase.from = original }
}

test('no push to the owner from someone either side has blocked', async () => {
  const restore = stub({ blocked: true })
  try {
    assert.equal(await shouldNotifyOwner('CODE', owner, responder), false)
  } finally {
    restore()
  }
})

test('pushes for one challenge stop after a few an hour', async () => {
  let restore = stub({ recent: 1 })
  try {
    assert.equal(await shouldNotifyOwner('CODE', owner, null), true, 'an anonymous first answer notifies')
  } finally {
    restore()
  }
  restore = stub({ recent: CHALLENGE_PUSHES_PER_HOUR + 1 })
  try {
    assert.equal(await shouldNotifyOwner('CODE', owner, responder), false)
  } finally {
    restore()
  }
})

test('an answer keeps who gave it only while their sign-in still counts', async () => {
  const { createApp } = await import('../createApp.js')
  const { signToken } = await import('../middleware/auth.js')
  const member = { id: responder, email: 'ben@example.com', is_active: true, deleted_at: null, auth_version: 2, last_active_at: new Date().toISOString() }
  const challenge = { code: 'ABCDEFGH', owner_id: owner, day: '2026-12-26', kind: 'three', expires_at: null, movie_ids: [1, 2, 3], answers: { 1: 'love', 2: 'hate', 3: 'meh' }, owner: { display_name: 'Asha', deleted_at: null, is_active: true } }
  const original = { from: supabase.from, rpc: supabase.rpc }
  let account = member
  const saved = []
  supabase.rpc = async () => ({ data: [], error: null })
  supabase.from = (table) => {
    let row = null
    const one = async () => ({ data: table === 'users' ? account : table === 'challenges' ? challenge : row && { id: 1 }, error: null })
    const query = { insert: (values) => { row = values; if (table === 'challenge_responses') saved.push(values); return query }, maybeSingle: one, single: one }
    // Enough answers in the last hour that no phone is told.
    query.then = (resolve, reject) => Promise.resolve({ data: [], count: CHALLENGE_PUSHES_PER_HOUR + 1, error: null }).then(resolve, reject)
    for (const step of ['select', 'eq', 'in', 'or', 'gte', 'order', 'limit', 'range', 'update', 'is']) query[step] = () => query
    return query
  }
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const answer = async (headers) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/public/challenges/ABCDEFGH/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ name: 'Ben', answers: { 1: 'love', 2: 'love', 3: 'meh' } })
    })
    assert.equal(res.status, 201, await res.text())
    return saved.at(-1).responder_id
  }
  const signedIn = { Authorization: `Bearer ${signToken({ id: responder, authVersion: 2 })}` }
  try {
    assert.equal(await answer(signedIn), responder)
    assert.equal(await answer({}), null, 'no account needed')
    assert.equal(await answer({ Authorization: 'Bearer nonsense' }), null)
    for (const ended of [{ deleted_at: '2026-12-26T00:00:00Z' }, { is_active: false }, { auth_version: 3 }]) {
      account = { ...member, ...ended }
      assert.equal(await answer(signedIn), null, JSON.stringify(ended))
    }
    account = null
    assert.equal(await answer(signedIn), null)
  } finally {
    Object.assign(supabase, original)
    await new Promise((resolve) => server.close(resolve))
  }
})
