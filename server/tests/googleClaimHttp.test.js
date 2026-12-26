import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

const CLIENT = 'web-client.apps.googleusercontent.com'
process.env.JWT_SECRET = 'isolated-google-claim-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
process.env.GOOGLE_CLIENT_IDS = CLIENT
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { signToken } = await import('../middleware/auth.js')

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const googleToken = (claims) => jwt.sign({ sub: 'google-1', email_verified: true, name: 'Mia', iss: 'https://accounts.google.com', aud: CLIENT, ...claims }, privateKey, { algorithm: 'RS256', keyid: 'k1', expiresIn: '1h' })

/**
 * The server with one member, made with an email and password. `member` is their row, `phones` get their notifications,
 * `sessions` are the open ones. The reset is the database function's (20261108120000_atomic_auth_sessions.sql).
 */
async function withMember(row, run, { broken } = {}) {
  const original = { from: supabase.from, rpc: supabase.rpc, fetch: globalThis.fetch }
  const db = { member: { id: '00000000-0000-4000-8000-000000000001', display_name: 'Mia', google_sub: null, email_verified_at: null, is_active: true, deleted_at: null, auth_version: 0, password_hash: await bcrypt.hash('old-password-123', 4), ...row }, phones: 2, sessions: ['old'], resets: new Set(), audit: [] }
  supabase.from = (table) => {
    const filters = {}
    let write = null
    const matches = () => table === 'users' && Object.entries(filters).every(([key, value]) => (db.member[key] ?? null) === value)
    const settle = (many) => {
      if (broken?.table === table && write) return { data: null, error: new Error('database unavailable') }
      if (write?.insert && table === 'auth_tokens') db.resets.add(write.insert.token_hash)
      if (write?.insert && table === 'audit_logs') db.audit.push(write.insert.action)
      if (write?.remove && table === 'push_tokens') db.phones = 0
      if (write?.update && matches()) Object.assign(db.member, write.update)
      const data = matches() ? { ...db.member } : null
      return { data: many ? (data ? [data] : []) : data, count: 0, error: null }
    }
    const query = {
      insert(values) { write = { insert: values }; return query },
      update(values) { write = { update: values }; return query },
      delete() { write = { remove: true }; return query },
      eq(key, value) { filters[key] = value; return query },
      maybeSingle: async () => settle(false),
      single: async () => settle(false),
      then: (resolve, reject) => Promise.resolve(settle(true)).then(resolve, reject)
    }
    for (const step of ['select', 'neq', 'in', 'or', 'is', 'not', 'gt', 'gte', 'lt', 'lte', 'order', 'limit', 'range', 'upsert', 'ilike', 'contains', 'abortSignal']) query[step] = () => query
    return query
  }
  supabase.rpc = async (name, args) => {
    if (name === 'reset_password_with_token') {
      if (!db.resets.delete(args.p_token_hash)) return { data: false, error: null }
      db.member.password_hash = args.p_password_hash
      db.member.auth_version += 1
      db.sessions = []
      return { data: true, error: null }
    }
    if (name === 'issue_refresh_token') {
      if (args.p_auth_version !== db.member.auth_version) return { data: false, error: null }
      db.sessions.push('new')
      return { data: true, error: null }
    }
    return { data: [], error: null }
  }
  globalThis.fetch = (url, options) =>
    String(url).startsWith('https://www.googleapis.com/') ? Promise.resolve(Response.json({ k1: publicKey.export({ type: 'spki', format: 'pem' }) })) : original.fetch(url, options)
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (path, { body, token, prefix = '/api/v1' } = {}) => {
    const res = await original.fetch(`${base}${prefix}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
    return { status: res.status, body: await res.json() }
  }
  try {
    await run({ db, call })
  } finally {
    supabase.from = original.from
    supabase.rpc = original.rpc
    globalThis.fetch = original.fetch
    await new Promise((resolve) => server.close(resolve))
  }
}

for (const prefix of ['/api', '/api/v1']) {
  test(`${prefix}: Google signs the owner in to the account they once made with a password`, async () => {
    await withMember({ email: 'mia@gmail.com' }, async ({ db, call }) => {
      const before = signToken({ id: db.member.id, email: db.member.email, authVersion: 0 })
      assert.equal((await call('/auth/me', { token: before, prefix })).status, 200, 'the old session works until then')

      const signedIn = await call('/auth/google', { body: { idToken: googleToken({ email: 'Mia@gmail.com' }) }, prefix })
      assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body))
      assert.equal(signedIn.body.user.id, db.member.id, 'their own account, not a new one')
      assert.equal((await call('/auth/me', { token: signedIn.body.token, prefix })).status, 200)
      assert.equal(db.member.google_sub, 'google-1')
      assert.ok(db.member.email_verified_at)
      assert.deepEqual(db.audit, ['auth.google_claimed'])

      // Whoever typed that address into a sign-up, if it was somebody else, is out.
      assert.equal((await call('/auth/me', { token: before, prefix })).status, 401)
      assert.equal((await call('/auth/login', { body: { email: 'mia@gmail.com', password: 'old-password-123' }, prefix })).status, 401)
      assert.deepEqual(db.sessions, ['new'])
      assert.equal(db.phones, 0, 'and their phone gets no more notifications')

      const again = await call('/auth/google', { body: { idToken: googleToken({ email: 'mia@gmail.com' }) }, prefix })
      assert.equal(again.status, 200)
      assert.equal(db.member.auth_version, 1, 'the next time is an ordinary sign-in')
    })
  })
}

test('an account with a confirmed email keeps its password (the app-store reviewers’)', async () => {
  await withMember({ email: 'review@gmail.com', email_verified_at: '2026-12-22T00:00:00Z' }, async ({ db, call }) => {
    assert.equal((await call('/auth/google', { body: { idToken: googleToken({ email: 'review@gmail.com' }) } })).status, 200)
    assert.equal(db.member.google_sub, 'google-1')
    assert.equal((await call('/auth/login', { body: { email: 'review@gmail.com', password: 'old-password-123' } })).status, 200)
  })
})

test('an address Google can’t vouch for today is not handed over', async () => {
  await withMember({ email: 'mia@old-company.example' }, async ({ db, call }) => {
    const res = await call('/auth/google', { body: { idToken: googleToken({ email: 'mia@old-company.example' }) } })
    assert.equal(res.status, 409)
    assert.equal(res.body.code, 'EMAIL_NOT_VERIFIED')
    assert.match(res.body.message, /support@ariyoo\.app/)
    assert.equal(db.member.google_sub, null)
    assert.equal(db.member.auth_version, 0)
  })
})

test('if the old phones can’t be cut off, Google isn’t connected yet and the next try starts over', async () => {
  const broken = { table: 'push_tokens' }
  await withMember({ email: 'mia@gmail.com' }, async ({ db, call }) => {
    const body = { idToken: googleToken({ email: 'mia@gmail.com' }) }
    assert.equal((await call('/auth/google', { body })).status, 500)
    assert.equal(db.member.google_sub, null)
    assert.equal(db.member.email_verified_at, null)
    broken.table = null
    assert.equal((await call('/auth/google', { body })).status, 200)
    assert.equal(db.phones, 0)
    assert.equal(db.member.google_sub, 'google-1')
  }, { broken })
})

test('a refused sign-in costs the same work for an unknown email, a Google account and a wrong password', async () => {
  const real = bcrypt.compare
  const costs = []
  bcrypt.compare = (password, hash, ...rest) => { costs.push(bcrypt.getRounds(hash)); return real.call(bcrypt, password, hash, ...rest) }
  try {
    const attempt = async (row, email) => {
      costs.length = 0
      await withMember(row, async ({ call }) => {
        const res = await call('/auth/login', { body: { email, password: 'a-wrong-password' } })
        assert.equal(res.status, 401)
        assert.equal(res.body.code, 'INVALID_CREDENTIALS')
      })
      return costs.filter((cost) => cost >= 10).length
    }
    assert.equal(await attempt({ password_hash: bcrypt.hashSync('the-real-password', 10) }, 'mia@gmail.com'), 1, 'a wrong password')
    assert.equal(await attempt({ google_sub: 'google-1', password_hash: bcrypt.hashSync('random', 4) }, 'mia@gmail.com'), 1, 'an account made with Google')
    assert.equal(await attempt({}, 'nobody@gmail.com'), 1, 'an email nobody uses')
  } finally {
    bcrypt.compare = real
  }
})

test('connecting Google in Settings: a second Google account never replaces the first', async () => {
  await withMember({ email: 'mia@gmail.com', email_verified_at: '2026-12-22T00:00:00Z' }, async ({ db, call }) => {
    const token = signToken({ id: db.member.id, email: db.member.email, authVersion: 0 })
    const connect = (sub) => call('/auth/google/connect', { token, body: { idToken: googleToken({ sub, email: `${sub}@gmail.com` }) } })
    assert.equal((await connect('google-1')).status, 200)
    assert.equal(db.member.google_sub, 'google-1')
    assert.equal((await connect('google-1')).status, 200, 'the same one again changes nothing')

    const other = await connect('google-2')
    assert.deepEqual([other.status, other.body.code], [409, 'GOOGLE_ALREADY_CONNECTED'])
    assert.equal(db.member.google_sub, 'google-1')
    assert.deepEqual(db.audit, ['auth.google_connected'])
  })
})
