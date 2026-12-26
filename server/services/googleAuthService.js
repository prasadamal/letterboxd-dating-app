// Google sign-in: the app signs in with Google on the phone and sends the ID token here. We check it is a
// genuine Google token for one of our OAuth clients (signature against Google's published keys, issuer,
// audience, expiry, verified email), then sign the member in, hand them the account with their email, or create
// the account from the signup wizard's answers. Google never gives us a password; members created this
// way get an unusable random password hash, so email + password sign-in stays off for them.
import { createHash } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { AppError } from '../middleware/errors.js'
import { env } from '../config/env.js'
import { cutText } from '../lib/storableText.js'

const CERTS_URL = 'https://www.googleapis.com/oauth2/v1/certs'
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com']
let certCache = { keys: null, expires: 0 }

export function googleClientIds(value = env.GOOGLE_CLIENT_IDS) {
  return String(value || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

export const googleConfigured = () => googleClientIds().length > 0

/** Google's signing certificates by key id (PEM), cached as long as Google says. */
async function googleCerts(fetchImpl = fetch) {
  if (certCache.keys && certCache.expires > Date.now()) return certCache.keys
  let res
  let keys = null
  try {
    res = await fetchImpl(CERTS_URL, { signal: AbortSignal.timeout(8000) })
    if (res.ok) keys = await res.json()
  } catch {
    // No connection, no answer in time, or half an answer: the same message as an answer that says no.
  }
  if (!keys) throw new AppError('Could not reach Google. Try again.', 503, 'GOOGLE_UNAVAILABLE')
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]) || 3600
  certCache = { keys, expires: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 }
  return keys
}

export function resetGoogleCertCache() {
  certCache = { keys: null, expires: 0 }
}

/**
 * A token that came back to the Android app through the phone's browser (mobile/lib/googleBrowser.ts) carries the
 * fingerprint of a secret only that app has: "app." and its SHA-256. Another app could catch the link the token
 * travels in, so such a token counts only together with the secret. All other tokens need none.
 */
export function nonceMatches(nonce, secret) {
  if (typeof nonce !== 'string' || !nonce.startsWith('app.')) return true
  return typeof secret === 'string' && nonce === `app.${createHash('sha256').update(secret).digest('hex')}`
}

/**
 * Checks a Google ID token and returns { sub, email, name, picture, ownsEmail }. Throws 401 on anything doubtful.
 * `secret` goes with a token from the phone's browser. `certs` and `clientIds` can be passed in for tests.
 */
export async function verifyGoogleIdToken(idToken, { certs, clientIds = googleClientIds(), now, secret } = {}) {
  if (!clientIds.length) throw new AppError('Google sign-in isn’t set up yet.', 503, 'GOOGLE_NOT_CONFIGURED')
  const invalid = () => new AppError('Google sign-in failed. Try again.', 401, 'GOOGLE_TOKEN_INVALID')
  const decoded = jwt.decode(idToken, { complete: true })
  if (!decoded?.header?.kid) throw invalid()
  const keys = certs || (await googleCerts())
  const pem = keys[decoded.header.kid]
  if (!pem) throw invalid()
  let claims
  try {
    claims = jwt.verify(idToken, pem, {
      algorithms: ['RS256'],
      audience: clientIds,
      issuer: ISSUERS,
      ...(now ? { clockTimestamp: Math.floor(now / 1000) } : {})
    })
  } catch {
    throw invalid()
  }
  if (!nonceMatches(claims.nonce, secret)) throw invalid()
  // Only addresses Google has verified can sign in to (or be connected to) an account with that email.
  if (!claims.sub || !claims.email || (claims.email_verified !== true && claims.email_verified !== 'true')) throw invalid()
  const email = String(claims.email).trim().toLowerCase()
  return {
    sub: String(claims.sub),
    email,
    // Google runs this mailbox (Gmail, or a company's Google Workspace: `hd`). Any other address was only checked
    // once, long ago perhaps, and may have a new owner since
    // (https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).
    ownsEmail: email.endsWith('@gmail.com') || Boolean(claims.hd),
    name: typeof claims.name === 'string' ? cutText(claims.name, 80) : null,
    picture: typeof claims.picture === 'string' ? claims.picture : null
  }
}

/**
 * What a Google sign-in does, from who already has this Google account (`bySub`) and this verified email
 * (`byEmail`):  signin | connect | claim (both: then sign in) | create | needs_signup, or an error code.
 */
export function googleSignInPlan({ bySub, byEmail, sub, ownsEmail = false, hasProfile }) {
  const account = bySub || byEmail
  if (account?.deleted_at) return { error: 'ACCOUNT_DELETED' }
  if (account?.is_active === false) return { error: 'ACCOUNT_SUSPENDED' }
  if (bySub) return { action: 'signin', user: bySub }
  if (byEmail) {
    if (byEmail.google_sub && byEmail.google_sub !== sub) return { error: 'GOOGLE_ACCOUNT_MISMATCH' }
    if (byEmail.email_verified_at) return { action: 'connect', user: byEmail }
    // Anyone could have typed this address into a password sign-up. Google says whose it is, so its owner gets the
    // account, and whoever still holds the password loses it (claimForGoogle in authLifecycleService.js).
    if (ownsEmail) return { action: 'claim', user: byEmail }
    return { error: 'EMAIL_NOT_VERIFIED' }
  }
  return { action: hasProfile ? 'create' : 'needs_signup' }
}
