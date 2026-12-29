import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
process.env.JWT_SECRET = 'isolated-web-push-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { encryptFor, keyPairFrom, sendWebPush, signatureFor, webPushPublicKey } = await import('../services/webPushService.js')
const { isWebPushToken, readWebPushToken } = await import('../lib/webPushToken.js')
const { BROWSERS_KEPT, notifyUser, registerPushToken } = await import('../services/notificationService.js')
const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')

const bytes = (text) => Buffer.from(text, 'base64url')
/** A browser that signed up: its keys, and the token the web version registers. */
function browser(endpoint = 'https://fcm.googleapis.com/fcm/send/abc') {
  const ecdh = crypto.createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = crypto.randomBytes(16)
  const token = `webpush:${Buffer.from(JSON.stringify({ e: endpoint, p: ecdh.getPublicKey().toString('base64url'), a: auth.toString('base64url') })).toString('base64url')}`
  return { ecdh, auth, token, endpoint }
}
/** What the browser does with a message (RFC 8291, section 3.4). */
function open({ ecdh, auth }, body) {
  const salt = body.subarray(0, 16)
  const sender = body.subarray(21, 21 + body[20])
  const sealed = body.subarray(21 + body[20])
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), sender])
  const secret = Buffer.from(crypto.hkdfSync('sha256', ecdh.computeSecret(sender), auth, info, 32))
  const key = Buffer.from(crypto.hkdfSync('sha256', secret, salt, 'Content-Encoding: aes128gcm\0', 16))
  const nonce = Buffer.from(crypto.hkdfSync('sha256', secret, salt, 'Content-Encoding: nonce\0', 12))
  const decipher = crypto.createDecipheriv('aes-128-gcm', key, nonce)
  decipher.setAuthTag(sealed.subarray(-16))
  const text = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()])
  assert.equal(text.at(-1), 2, 'the last record ends with 2')
  return JSON.parse(text.subarray(0, -1).toString())
}
async function withFetch(answer, run) {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), ...options })
    return answer(String(url))
  }
  try {
    return { result: await run(), calls }
  } finally {
    globalThis.fetch = original
  }
}

test('a message is sealed exactly as in the example of RFC 8291 (appendix A)', () => {
  const body = encryptFor(
    { publicKey: bytes('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'), auth: bytes('BTBZMqHH6r4Tts7J_aSIgg') },
    'When I grow up, I want to be a watermelon',
    { salt: bytes('DGv6ra1nlYgDCS1FRnbzlw'), privateKey: bytes('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw') }
  )
  assert.equal(
    body.toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
  )
})

test('the signing key is the same each time, another for another secret, and a proper P-256 key', () => {
  const one = keyPairFrom('secret-one')
  assert.deepEqual(keyPairFrom('secret-one'), one)
  assert.notDeepEqual(keyPairFrom('secret-two').privateKey, one.privateKey)
  assert.equal(one.publicKey.length, 65)
  assert.equal(webPushPublicKey(), keyPairFrom('isolated-web-push-test').publicKey.toString('base64url'))
  assert.equal(webPushPublicKey().includes(Buffer.from('isolated-web-push-test').toString('base64url')), false)
})

test('the signature names the push service, ends within a day and checks out with our public key', async () => {
  const now = Date.now()
  const header = await signatureFor('https://web.push.apple.com', now)
  const [, jwt, key] = /^vapid t=([^,]+), k=(.+)$/.exec(header)
  assert.equal(key, webPushPublicKey())
  const [head, claims, signed] = jwt.split('.')
  assert.deepEqual(JSON.parse(bytes(head)), { typ: 'JWT', alg: 'ES256' })
  const { aud, exp, sub } = JSON.parse(bytes(claims))
  assert.equal(aud, 'https://web.push.apple.com')
  assert.ok(exp * 1000 > now && exp * 1000 <= now + 24 * 3600_000)
  assert.match(sub, /^mailto:/)
  const point = bytes(key)
  const jwk = { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') }
  const publicKey = await crypto.webcrypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  assert.equal(await crypto.webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, bytes(signed), Buffer.from(`${head}.${claims}`)), true)
  // Apple wants one signature used many times.
  assert.equal(await signatureFor('https://web.push.apple.com', now + 60_000), header)
  assert.notEqual(await signatureFor('https://web.push.apple.com', now + 7 * 3600_000), header)
})

test('only addresses of browsers’ push services are taken', () => {
  for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/QABC', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-pn1p.notify.windows.com/w/?token=x']) {
    assert.equal(readWebPushToken(browser(good).token)?.endpoint, good)
  }
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/push.apple.com', 'https://evilpush.apple.com.example/x', 'https://169.254.169.254/latest', 'https://localhost/x', 'https://fcm.googleapis.com:8443/x', 'https://user:pass@fcm.googleapis.com/x', 'file:///etc/passwd', 'nonsense']) {
    assert.equal(readWebPushToken(browser(bad).token), null, bad)
  }
  const { token } = browser()
  for (const bad of ['webpush:', 'webpush:!!', `${token}x\n`, token.slice(0, 60), 'ExpoPushToken[a]', null, undefined, `webpush:${'A'.repeat(3000)}`]) assert.equal(readWebPushToken(bad), null)
  const short = `webpush:${Buffer.from(JSON.stringify({ e: 'https://web.push.apple.com/x', p: 'AAAA', a: 'AAAA' })).toString('base64url')}`
  assert.equal(readWebPushToken(short), null)
  assert.equal(isWebPushToken('ExpoPushToken[a]'), false)
})

test('the browser reads what was sent; an address that is gone is listed for removal, others are not', async () => {
  const phone = browser('https://web.push.apple.com/one')
  const gone = browser('https://web.push.apple.com/gone')
  const busy = browser('https://fcm.googleapis.com/fcm/send/busy')
  const message = { title: 'New message', body: 'Someone sent you a message on TwoTickets.', data: { event: 'new_message', fromUserId: 'u1' } }
  const { result, calls } = await withFetch(
    (url) => new Response(null, { status: url.endsWith('/one') ? 201 : url.endsWith('/gone') ? 410 : 503 }),
    () => sendWebPush([phone, gone, busy].map(({ token }) => ({ to: token, ...message })))
  )
  assert.deepEqual(result, { delivered: 1, failed: 2, errors: { WebPush410: 1, WebPush503: 1 }, dead: [gone.token] })
  const call = calls.find(({ url }) => url === phone.endpoint)
  assert.deepEqual(open(phone, call.body), message)
  assert.throws(() => open(gone, call.body), 'nobody else can read it')
  assert.equal(call.headers['Content-Encoding'], 'aes128gcm')
  assert.equal(call.redirect, 'error')
  assert.match(call.headers.Authorization, /^vapid t=.+, k=/)
})

test('a member with a phone and a browser gets it on both; a browser that is gone is forgotten', async () => {
  const web = browser('https://web.push.apple.com/one')
  const gone = browser('https://web.push.apple.com/gone')
  const original = supabase.from
  const removed = []
  supabase.from = (table) => {
    assert.equal(table, 'push_tokens')
    return {
      select: () => ({ eq: async () => ({ data: [{ token: 'ExpoPushToken[a]' }, { token: web.token }, { token: gone.token }], error: null }) }),
      delete: () => ({ in: async (_column, tokens) => (removed.push(...tokens), { error: null }) })
    }
  }
  try {
    const { result, calls } = await withFetch(
      (url) => (url.includes('exp.host') ? Response.json({ data: [{ status: 'ok' }] }) : new Response(null, { status: url.endsWith('/gone') ? 410 : 201 })),
      () => notifyUser('u1', 'friend_request')
    )
    assert.equal(result.delivered, 2)
    assert.deepEqual(removed, [gone.token])
    const expo = JSON.parse(calls.find(({ url }) => url.includes('exp.host')).body)
    assert.deepEqual(expo.map(({ to }) => to), ['ExpoPushToken[a]'], 'Expo never sees a browser’s address')
    assert.equal(open(web, calls.find(({ url }) => url === web.endpoint).body).data.event, 'friend_request')
  } finally {
    supabase.from = original
  }
})

test('only the newest browsers of a member are kept', async () => {
  const original = supabase.from
  const seen = { removed: [] }
  supabase.from = () => {
    const query = {
      columns: {},
      delete() { this.what = 'delete'; return this },
      select() { this.what = 'select'; return this },
      upsert: async (row) => ((seen.row = row), { error: null }),
      eq(column, value) { this.columns[column] = value; return this },
      neq: async () => ({ error: null }),
      order() { return this },
      range: async (from) => ((seen.from = from), { data: [{ token: 'webpush:old' }], error: null }),
      in: async (_column, tokens) => (seen.removed.push(...tokens), { error: null })
    }
    return query
  }
  try {
    const { token } = browser()
    assert.deepEqual(await registerPushToken('u1', token, 'web'), { ok: true })
    assert.equal(seen.row.token, token)
    assert.equal(seen.from, BROWSERS_KEPT)
    assert.deepEqual(seen.removed, ['webpush:old'])
  } finally {
    supabase.from = original
  }
})

test('over HTTP: the key is given to members, and an address that is no push service is refused', async (t) => {
  const member = { id: '00000000-0000-4000-8000-000000000009', email: 'web@example.com', is_active: true, deleted_at: null, auth_version: 1, last_active_at: new Date().toISOString() }
  const original = { from: supabase.from, rpc: supabase.rpc }
  const saved = []
  const removed = []
  supabase.rpc = async () => ({ data: [], error: null })
  supabase.from = (table) => {
    let removing = false
    const answer = () => (table === 'users' ? { data: member, error: null } : { data: [], error: null })
    const query = new Proxy({}, {
      get: (_target, name) => {
        if (name === 'then') return (resolve, reject) => Promise.resolve(answer()).then(resolve, reject)
        if (name === 'upsert') return (row) => (saved.push(row), query)
        if (name === 'delete') return () => ((removing = true), query)
        if (name === 'eq' && removing) return (column, value) => (removed.push([table, column, value]), query)
        return () => query
      }
    })
    return query
  }
  const server = createApp().listen(0)
  t.after(() => {
    server.close()
    Object.assign(supabase, original)
  })
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/v1/notifications`
  const authorization = `Bearer ${signToken({ id: member.id, authVersion: 1 })}`
  assert.equal((await fetch(`${base}/web-key`)).status, 401)
  const key = await fetch(`${base}/web-key`, { headers: { authorization } })
  assert.equal(key.status, 200)
  assert.deepEqual(await key.json(), { publicKey: webPushPublicKey() })
  const register = (token) => fetch(`${base}/register`, { method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify({ token, platform: 'web' }) })
  assert.equal((await register(browser('https://evil.example/x').token)).status, 400)
  assert.equal(saved.length, 0)
  const { token } = browser('https://web.push.apple.com/one')
  assert.equal((await register(token)).status, 200)
  assert.deepEqual([saved[0].token, saved[0].platform, saved[0].user_id], [token, 'web', member.id])
  const off = (headers) => fetch(`${base}/unregister`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
  assert.equal((await off({})).status, 401)
  removed.length = 0
  assert.equal((await off({ authorization })).status, 200)
  assert.deepEqual(removed, [['push_tokens', 'token', token], ['push_tokens', 'user_id', member.id]], 'this browser of this member, and nothing else')
})
