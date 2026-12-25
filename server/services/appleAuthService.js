// Sign in with Apple (the iPhone app). Apple's sheet gives the app an ID token, which is checked here like Google's
// (services/googleAuthService.js): signature against Apple's published keys, issuer, audience and expiry. Deleting an
// account also ends its Sign in with Apple, as the App Store asks (guideline 5.1.1(v)); that needs a key from the Apple
// Developer account, see docs/store/app-store/IPHONE_LAUNCH.md.
import { createHash, webcrypto } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { AppError } from '../middleware/errors.js'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'

const APPLE = 'https://appleid.apple.com'
const KEYS_MAX_AGE_MS = 6 * 3600 * 1000
let keyCache = { keys: null, expires: 0 }

export function appleClientIds(value = env.APPLE_CLIENT_IDS) {
  return String(value || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

const toPem = (label, bytes) => `-----BEGIN ${label}-----\n${Buffer.from(bytes).toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`

/** Apple's public keys by key id, as PEM. WebCrypto reads them because the function's runtime (Deno) has it whole. */
export async function applePems({ keys = [] }) {
  const pems = {}
  for (const { kty, kid, n, e } of keys) {
    if (kty !== 'RSA' || !kid) continue
    const key = await webcrypto.subtle.importKey('jwk', { kty, n, e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, true, ['verify'])
    pems[kid] = toPem('PUBLIC KEY', await webcrypto.subtle.exportKey('spki', key))
  }
  return pems
}

async function appleKeys(kid) {
  // Apple changes its keys now and then: one we don't know yet is looked up again before the token is refused.
  if (keyCache.keys?.[kid] && keyCache.expires > Date.now()) return keyCache.keys
  try {
    const res = await fetch(`${APPLE}/auth/keys`, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) throw new Error(`answered ${res.status}`)
    keyCache = { keys: await applePems(await res.json()), expires: Date.now() + KEYS_MAX_AGE_MS }
  } catch {
    throw new AppError('Could not reach Apple. Try again.', 503, 'APPLE_UNAVAILABLE')
  }
  return keyCache.keys
}

/**
 * Checks an Apple ID token and returns { sub, email }. Throws 401 on anything doubtful. The app makes a new `secret`
 * for every sign-in and gives Apple only its SHA-256, which comes back in the token, so a token someone else got hold
 * of is worth nothing. `email` is null when Apple shared none or hasn't confirmed it; it can also be the forwarding
 * address of "Hide My Email". `keys` (PEM by key id) and `clientIds` can be passed in for tests.
 */
export async function verifyAppleIdToken(idToken, { keys, clientIds = appleClientIds(), secret } = {}) {
  const invalid = () => new AppError('Apple sign-in failed. Try again.', 401, 'APPLE_TOKEN_INVALID')
  const kid = jwt.decode(idToken, { complete: true })?.header?.kid
  if (!kid || !clientIds.length) throw invalid()
  const pem = (keys || (await appleKeys(kid)))[kid]
  if (!pem) throw invalid()
  let claims
  try {
    claims = jwt.verify(idToken, pem, { algorithms: ['RS256'], audience: clientIds, issuer: APPLE })
  } catch {
    throw invalid()
  }
  if (!claims.sub || !secret || claims.nonce !== createHash('sha256').update(secret).digest('hex')) throw invalid()
  const confirmed = claims.email && (claims.email_verified === true || claims.email_verified === 'true')
  return { sub: String(claims.sub), email: confirmed ? String(claims.email).trim().toLowerCase() : null }
}

/** Whether deleting an account can end its Sign in with Apple. */
export const appleRevokeConfigured = (settings = env) => Boolean(settings.APPLE_TEAM_ID && settings.APPLE_KEY_ID && settings.APPLE_PRIVATE_KEY)

const base64url = (value) => Buffer.from(value).toString('base64url')

// What Apple calls the client secret: a few minutes' pass, signed with our own key.
async function clientSecret(clientId, settings) {
  const pem = settings.APPLE_PRIVATE_KEY.replace(/-----[^-]+-----|\\n|\s/g, '')
  const key = await webcrypto.subtle.importKey('pkcs8', Buffer.from(pem, 'base64'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const now = Math.floor(Date.now() / 1000)
  const text = `${base64url(JSON.stringify({ alg: 'ES256', kid: settings.APPLE_KEY_ID }))}.${base64url(JSON.stringify({ iss: settings.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: APPLE, sub: clientId }))}`
  return `${text}.${base64url(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(text)))}`
}

/**
 * Ends a member's Sign in with Apple. `code` is the one-time code from Apple's sheet, asked for just before the account
 * is deleted; Apple trades it for a token, and that token is revoked. A code of another Apple account is refused.
 */
export async function revokeApple({ code, sub }, settings = env) {
  if (!appleRevokeConfigured(settings)) throw new AppError('Ending Sign in with Apple isn’t set up yet.', 503, 'APPLE_REVOKE_NOT_CONFIGURED')
  const failed = () => new AppError('Apple didn’t confirm. Try again.', 502, 'APPLE_REVOKE_FAILED')
  const [clientId] = appleClientIds(settings.APPLE_CLIENT_IDS)
  const secret = await clientSecret(clientId, settings).catch(() => {
    logger.error('APPLE_PRIVATE_KEY can’t be read: it should be the whole .p8 file from Apple')
    throw failed()
  })
  const ask = async (path, form) => {
    const res = await fetch(`${APPLE}/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...form }).toString(),
      signal: AbortSignal.timeout(8000)
    }).catch(() => null)
    if (!res?.ok) throw failed()
    return res
  }
  const tokens = await (await ask('token', { grant_type: 'authorization_code', code })).json().catch(() => ({}))
  // Straight from Apple, so its signature needs no check.
  if (!sub || jwt.decode(tokens.id_token || '')?.sub !== sub) throw new AppError('That Apple account isn’t connected to this TwoTickets account.', 403, 'APPLE_ACCOUNT_MISMATCH')
  if (!tokens.refresh_token) throw failed()
  await ask('revoke', { token: tokens.refresh_token, token_type_hint: 'refresh_token' })
}
