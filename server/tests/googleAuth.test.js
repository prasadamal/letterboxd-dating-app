import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'

process.env.JWT_SECRET ||= 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-only-service-key-not-real'

const { verifyGoogleIdToken, googleClientIds } = await import('../services/googleAuthService.js')
const { signInPlan } = await import('../services/signInPlan.js')
const googleSignInPlan = (who) => signInPlan({ column: 'google_sub', email: 'mia@example.com', ...who })

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
const certs = { k1: publicKey.export({ type: 'spki', format: 'pem' }) }
const CLIENT = 'web-client.apps.googleusercontent.com'
const sign = (claims = {}, { key = privateKey, kid = 'k1', expiresIn = '1h' } = {}) =>
  jwt.sign({ sub: '1234567890', email: 'Mia@Example.com', email_verified: true, name: 'Mia', iss: 'https://accounts.google.com', aud: CLIENT, ...claims }, key, { algorithm: 'RS256', keyid: kid, expiresIn })
const verify = (token, opts = {}) => verifyGoogleIdToken(token, { certs, clientIds: [CLIENT], ...opts })

test('a genuine Google token for our client signs in, with the email lower-cased', async () => {
  assert.deepEqual(await verify(sign()), { sub: '1234567890', email: 'mia@example.com', ownsEmail: false, name: 'Mia', picture: null })
  assert.equal((await verify(sign({ iss: 'accounts.google.com' }))).sub, '1234567890')
})

test('anything doubtful is refused: other app, other issuer, forged, expired, unverified email, unknown key', async () => {
  const refused = async (token, why) => assert.rejects(verify(token), (err) => err.code === 'GOOGLE_TOKEN_INVALID' && err.status === 401, why)
  await refused(sign({ aud: 'someone-else.apps.googleusercontent.com' }), 'another app’s token')
  await refused(sign({ iss: 'https://evil.example.com' }), 'not issued by Google')
  await refused(sign({}, { key: other.privateKey }), 'not signed by Google')
  await refused(sign({}, { expiresIn: '-1m' }), 'expired')
  await refused(sign({ email_verified: false }), 'unverified email')
  await refused(sign({}, { kid: 'nope' }), 'unknown key id')
  await refused('not-a-token', 'garbage')
  await refused(jwt.sign({ sub: '1', email: 'a@b.c', email_verified: true, aud: CLIENT, iss: 'accounts.google.com' }, 'shared-secret', { keyid: 'k1' }), 'HS256 is not accepted')
})

test('a token from the phone’s browser counts only with the secret of the app that asked for it', async () => {
  const secret = 'a'.repeat(64)
  const token = sign({ nonce: `app.${createHash('sha256').update(secret).digest('hex')}` })
  assert.equal((await verify(token, { secret })).sub, '1234567890')
  for (const wrong of [undefined, '', 'b'.repeat(64)]) {
    await assert.rejects(verify(token, { secret: wrong }), (err) => err.code === 'GOOGLE_TOKEN_INVALID')
  }
  // The web version's tokens carry a plain nonce, and Google's window on the phone none.
  assert.equal((await verify(sign({ nonce: '0f0f' }))).sub, '1234567890')
})

test('not set up: a clear 503, not a crash', async () => {
  await assert.rejects(verifyGoogleIdToken(sign(), { certs, clientIds: [] }), (err) => err.code === 'GOOGLE_NOT_CONFIGURED' && err.status === 503)
  assert.deepEqual(googleClientIds(' a.apps , ,b.apps '), ['a.apps', 'b.apps'])
})

test('what Google sign-in does: sign in, connect by verified email, create, or ask for the signup wizard', () => {
  const mia = { id: 'u1', google_sub: '123', is_active: true }
  assert.deepEqual(googleSignInPlan({ bySub: mia, sub: '123', hasProfile: false }), { action: 'signin', user: mia })
  const emailOnly = { id: 'u2', google_sub: null, is_active: true, email_verified_at: '2026-12-01T00:00:00Z' }
  assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: emailOnly, sub: '456' }), { action: 'connect', user: emailOnly })
  assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: { ...emailOnly, google_sub: '999' }, sub: '456' }), { error: 'ACCOUNT_MISMATCH' })
  assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: null, sub: '456', hasProfile: false }), { action: 'needs_signup' })
  assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: null, sub: '456', hasProfile: true }), { action: 'create' })
  assert.deepEqual(googleSignInPlan({ bySub: { ...mia, is_active: false }, sub: '123' }), { error: 'ACCOUNT_SUSPENDED' })
  assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: { ...emailOnly, deleted_at: '2026-01-01' }, sub: '456', hasProfile: true }), { error: 'ACCOUNT_DELETED' }, 'a deleted account’s email is not reused')
})

test('Google knows whose a Gmail or Workspace address is; any other it only checked once', async () => {
  assert.equal((await verify(sign({ email: 'Mia@gmail.com' }))).ownsEmail, true)
  assert.equal((await verify(sign({ email: 'mia@studio.example', hd: 'studio.example' }))).ownsEmail, true)
  assert.equal((await verify(sign({ email: 'mia@outlook.example' }))).ownsEmail, false)
  assert.equal((await verify(sign({ email: 'mia@notgmail.com' }))).ownsEmail, false)
})

test('a password account whose email was never confirmed goes to the owner of that email', () => {
  const old = { id: 'u3', google_sub: null, is_active: true, email_verified_at: null }
  for (const hasProfile of [false, true]) {
    assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: old, sub: '789', ownsEmail: true, hasProfile }), { action: 'claim', user: old })
    assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: old, sub: '789', ownsEmail: false, hasProfile }), { error: 'EMAIL_NOT_VERIFIED' }, 'not when Google can’t say whose it is now')
  }
  assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: old, sub: '789' }), { error: 'EMAIL_NOT_VERIFIED' })
  assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: { ...old, google_sub: '999' }, sub: '789', ownsEmail: true }), { error: 'ACCOUNT_MISMATCH' })
  assert.deepEqual(googleSignInPlan({ bySub: null, byEmail: { ...old, is_active: false }, sub: '789', ownsEmail: true }), { error: 'ACCOUNT_SUSPENDED' })
})
