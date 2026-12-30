import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import jwt from 'jsonwebtoken'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const { applePems, appleClientIds, revokeApple, verifyAppleIdToken } = await import('../services/appleAuthService.js')
const { signInPlan } = await import('../services/signInPlan.js')
const { supabase } = await import('../supabaseClient.js')
const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')
const { deleteUserAccount } = await import('../safetyService.js')

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' }] }
const secret = 'a'.repeat(64)
const hash = (text) => createHash('sha256').update(text).digest('hex')
const sign = (claims = {}, { key = privateKey, kid = 'k1', expiresIn = '10m' } = {}) =>
  jwt.sign({ sub: '001234.abc.0001', email: 'Mia@Example.com', email_verified: 'true', nonce: hash(secret), iss: 'https://appleid.apple.com', aud: 'app.ariyoo.twotickets', ...claims }, key, { algorithm: 'RS256', keyid: kid, expiresIn })
const code = (wanted, status) => (err) => err.code === wanted && err.status === status

// Stands in for Apple: its keys, and the two calls that end a Sign in with Apple.
async function withApple(answers, run) {
  const original = globalThis.fetch
  const asked = []
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith('https://appleid.apple.com')) return original(url, options)
    const path = new URL(url).pathname
    asked.push({ path, form: Object.fromEntries(new URLSearchParams(options?.body)) })
    const answer = answers[path]
    if (!answer) throw new Error('no connection')
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 })
  }
  try {
    return { result: await run(), asked }
  } finally {
    globalThis.fetch = original
  }
}

test('a genuine Apple token for our app signs in, checked with Apple’s own keys', async () => {
  const { result, asked } = await withApple({ '/auth/keys': { body: jwks } }, async () => {
    const first = await verifyAppleIdToken(sign(), { secret })
    await verifyAppleIdToken(sign({ email_verified: true }), { secret })
    return first
  })
  assert.deepEqual(result, { sub: '001234.abc.0001', email: 'mia@example.com' })
  assert.equal(asked.length, 1, 'the keys are kept, not asked for at every sign-in')
  assert.deepEqual(appleClientIds(), ['app.ariyoo.twotickets'], 'the app’s own bundle ID, with nothing to set up')
})

test('anything doubtful is refused: other app, other issuer, forged, expired, unknown key, no secret or a wrong one', async () => {
  const keys = await applePems(jwks)
  const refused = (token, why, with_ = secret) => assert.rejects(verifyAppleIdToken(token, { keys, secret: with_ }), code('APPLE_TOKEN_INVALID', 401), why)
  await refused(sign({ aud: 'com.someone.else' }), 'another app’s token')
  await refused(sign({ iss: 'https://evil.example.com' }), 'not issued by Apple')
  await refused(sign({}, { key: other.privateKey }), 'not signed by Apple')
  await refused(sign({}, { expiresIn: '-1m' }), 'expired')
  await refused(sign({}, { kid: 'nope' }), 'unknown key id')
  await refused('not-a-token', 'garbage')
  await refused(jwt.sign({ sub: '1', aud: 'app.ariyoo.twotickets', iss: 'https://appleid.apple.com', nonce: hash(secret) }, keys.k1.slice(0, 40), { keyid: 'k1' }), 'HS256 is not accepted')
  await refused(sign(), 'someone else’s token, without the secret', null)
  await refused(sign(), 'a wrong secret', 'b'.repeat(64))
  await refused(sign({ nonce: undefined }), 'a token made without a secret')
})

test('an address Apple doesn’t share, or hasn’t confirmed, is not used', async () => {
  const keys = await applePems(jwks)
  assert.equal((await verifyAppleIdToken(sign({ email: undefined }), { keys, secret })).email, null)
  assert.equal((await verifyAppleIdToken(sign({ email_verified: 'false' }), { keys, secret })).email, null)
  const plan = (who) => signInPlan({ column: 'apple_sub', sub: 'a1', ...who })
  assert.deepEqual(plan({ email: null, hasProfile: false }), { error: 'NO_EMAIL' }, 'said before the sign-up’s questions')
  const mia = { id: 'u1', apple_sub: 'a1' }
  assert.deepEqual(plan({ bySub: mia, email: null }), { action: 'signin', user: mia }, 'a member gets in all the same')
  const google = { id: 'u2', google_sub: 'g', email_verified_at: '2026-12-01' }
  assert.deepEqual(plan({ byEmail: google, email: 'mia@example.com' }), { action: 'connect', user: google }, 'the member who joined with Google and this address')
  assert.deepEqual(plan({ byEmail: { ...google, email_verified_at: null }, email: 'mia@example.com' }), { error: 'EMAIL_NOT_VERIFIED' })
  assert.deepEqual(plan({ byEmail: { ...google, apple_sub: 'a2' }, email: 'mia@example.com' }), { error: 'ACCOUNT_MISMATCH' })
})

test('Apple out of reach is said in plain words', async () => {
  await withApple({}, () => assert.rejects(verifyAppleIdToken(sign({}, { kid: 'new-key' }), { secret }), code('APPLE_UNAVAILABLE', 503)))
})

const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const settings = { APPLE_CLIENT_IDS: 'app.ariyoo.twotickets', APPLE_TEAM_ID: 'TEAM123456', APPLE_KEY_ID: 'KEY1234567', APPLE_PRIVATE_KEY: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }) }

test('ending Sign in with Apple: the code is traded for a token and that token is revoked', async () => {
  for (const key of [settings.APPLE_PRIVATE_KEY, settings.APPLE_PRIVATE_KEY.replace(/\n/g, '\\n'), settings.APPLE_PRIVATE_KEY.replace(/\n/g, ' ')]) {
    const { asked } = await withApple({ '/auth/token': { body: { refresh_token: 'r1', id_token: sign() } }, '/auth/revoke': {} }, () =>
      revokeApple({ code: 'c1', sub: '001234.abc.0001' }, { ...settings, APPLE_PRIVATE_KEY: key }))
    assert.deepEqual(asked.map((a) => a.path), ['/auth/token', '/auth/revoke'])
    assert.equal(asked[0].form.code, 'c1')
    assert.equal(asked[1].form.token, 'r1')
    const pass = jwt.verify(asked[0].form.client_secret, ec.publicKey, { algorithms: ['ES256'], audience: 'https://appleid.apple.com', issuer: 'TEAM123456' })
    assert.equal(pass.sub, 'app.ariyoo.twotickets')
    assert.equal(jwt.decode(asked[0].form.client_secret, { complete: true }).header.kid, 'KEY1234567')
  }
})

test('ending Sign in with Apple never touches someone else’s, and says when it can’t', async () => {
  const someoneElse = await withApple({ '/auth/token': { body: { refresh_token: 'r1', id_token: sign({ sub: 'someone.else' }) } }, '/auth/revoke': {} }, () =>
    assert.rejects(revokeApple({ code: 'c1', sub: '001234.abc.0001' }, settings), code('APPLE_ACCOUNT_MISMATCH', 403)))
  assert.deepEqual(someoneElse.asked.map((a) => a.path), ['/auth/token'], 'nothing is revoked')
  await withApple({ '/auth/token': { status: 400 } }, () => assert.rejects(revokeApple({ code: 'old', sub: 'a' }, settings), code('APPLE_REVOKE_FAILED', 502)))
  await assert.rejects(revokeApple({ code: 'c1', sub: 'a' }, { ...settings, APPLE_PRIVATE_KEY: 'not a key' }), code('APPLE_REVOKE_FAILED', 502))
  await assert.rejects(revokeApple({ code: 'c1', sub: 'a' }, {}), code('APPLE_REVOKE_NOT_CONFIGURED', 503))
})

const member = '00000000-0000-4000-8000-000000000001'
// The users table, just enough for the routes; `missing`: the database doesn't have Apple's column yet.
function stubUsers({ rows = [], missing = false } = {}) {
  const original = supabase.from
  const writes = []
  supabase.from = (table) => {
    let found = table === 'users' ? rows : []
    let error = null
    const answer = (data) => Promise.resolve({ data: error ? null : data, error })
    const query = {
      update: (values) => (writes.push({ table, values }), query),
      insert: (values) => (writes.push({ table, values }), query),
      eq: (column, value) => {
        if (missing && column === 'apple_sub') error = { code: '42703', message: 'column users.apple_sub does not exist' }
        if (table === 'users') found = found.filter((row) => row[column] === value)
        return query
      },
      maybeSingle: () => answer(found[0] ?? null),
      single: () => answer(found[0] ?? null),
      then: (resolve, reject) => answer([]).then(resolve, reject)
    }
    for (const step of ['select', 'delete', 'or', 'in', 'is', 'not', 'gt', 'order', 'limit', 'range', 'upsert', 'ilike']) query[step] = () => query
    return query
  }
  return { writes, restore: () => (supabase.from = original) }
}

async function post(path, body, headers = {}) {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('over the API: someone new is sent to sign-up, and the secret is asked for', async () => {
  const db = stubUsers()
  try {
    await withApple({ '/auth/keys': { body: jwks } }, async () => {
      const fresh = await post('/auth/apple', { idToken: sign(), secret })
      assert.equal(fresh.status, 404)
      assert.equal(fresh.body.code, 'NEEDS_SIGNUP')
      assert.equal(fresh.body.message, 'No TwoTickets account for this Apple account yet.')
      const hidden = await post('/auth/apple', { idToken: sign({ email: undefined }), secret })
      assert.equal(hidden.body.code, 'APPLE_NO_EMAIL')
      assert.equal((await post('/auth/apple', { idToken: sign() })).body.code, 'VALIDATION_ERROR')
    })
  } finally {
    db.restore()
  }
})

test('until the database has Apple’s column, Apple sign-in says so and nothing else is affected', async () => {
  const db = stubUsers({ rows: [{ id: member, email: 'anna@example.com', is_active: true }], missing: true })
  try {
    await withApple({ '/auth/keys': { body: jwks } }, async () => {
      const res = await post('/auth/apple', { idToken: sign(), secret })
      assert.equal(res.status, 503)
      assert.equal(res.body.code, 'APPLE_NOT_CONFIGURED')
    })
  } finally {
    db.restore()
  }
})

test('connecting an Apple account that belongs to another member is refused', async () => {
  const db = stubUsers({ rows: [{ id: member, is_active: true }, { id: 'someone-else', apple_sub: '001234.abc.0001', is_active: true }] })
  try {
    await withApple({ '/auth/keys': { body: jwks } }, async () => {
      const res = await post('/auth/apple/connect', { idToken: sign(), secret }, { Authorization: `Bearer ${signToken({ id: member })}` })
      assert.equal(res.status, 409)
      assert.equal(res.body.code, 'APPLE_ACCOUNT_IN_USE')
      assert.equal(db.writes.filter((w) => w.values.apple_sub).length, 0)
    })
  } finally {
    db.restore()
  }
})

test('a second Apple account never replaces the first without a word', async () => {
  const db = stubUsers({ rows: [{ id: member, is_active: true, apple_sub: 'the.first.one' }] })
  try {
    await withApple({ '/auth/keys': { body: jwks } }, async () => {
      const res = await post('/auth/apple/connect', { idToken: sign(), secret }, { Authorization: `Bearer ${signToken({ id: member })}` })
      assert.equal(res.status, 409)
      assert.equal(res.body.code, 'APPLE_ALREADY_CONNECTED')
      assert.equal(db.writes.filter((w) => w.values.apple_sub).length, 0)
    })
  } finally {
    db.restore()
  }
})

test('deleting an account frees its Apple account, and works before the column exists', async () => {
  const storage = Object.getOwnPropertyDescriptor(supabase, 'storage')
  Object.defineProperty(supabase, 'storage', { configurable: true, value: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }) }) } })
  try {
    for (const [row, freed] of [[{ id: member, apple_sub: 'a1' }, true], [{ id: member }, false]]) {
      const db = stubUsers({ rows: [row] })
      try {
        await deleteUserAccount(member)
        const { values } = db.writes.find((w) => w.values.deleted_at)
        assert.equal('apple_sub' in values, freed)
        assert.equal(values.apple_sub ?? null, null)
      } finally {
        db.restore()
      }
    }
  } finally {
    if (storage) Object.defineProperty(supabase, 'storage', storage)
    else delete supabase.storage
  }
})

test('the migration adds one unique Apple account per member and can be applied twice', async () => {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  try {
    await db.exec('CREATE TABLE public.users (id int PRIMARY KEY)')
    const migration = await readFile(new URL('../../supabase/migrations/20261225140000_apple_sign_in.sql', import.meta.url), 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    await db.exec("INSERT INTO users VALUES (1, 'a1'), (2, NULL), (3, NULL)")
    await assert.rejects(db.exec("INSERT INTO users VALUES (4, 'a1')"), /users_apple_sub_key/)
  } finally {
    await db.close()
  }
})
