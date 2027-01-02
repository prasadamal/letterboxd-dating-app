// The owner's sign-in for the admin app on ariyoo.app. One sign-in opens both apps' admin pages: the owner signs in with
// Google to Wayfare's database, which knows who its admins are, and sends the same token here. This server never sees a
// password and has no list of its own: it asks that database, with the token itself, whether this is an admin. An account
// there without Google (a demo account with a password, say) gets in nowhere here, even when it is on that list.
import crypto from 'node:crypto'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'

/** How long an answer counts. Somebody taken off the list is out within this. */
const KEEP_MS = 60_000
const MOST_KEPT = 200
const TIMEOUT_MS = 6000
const answers = new Map()

/** The claims of a token, unchecked: only to refuse what can't be one without asking anybody. */
function claimsOf(token) {
  try {
    return JSON.parse(Buffer.from(String(token).split('.')[1] || '', 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

/** { id } of the admin this token belongs to, or null. Throws when nobody could say. */
export async function ownerOf(token, { url = env.OWNER_SIGN_IN_URL, key = env.OWNER_SIGN_IN_KEY, fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  if (!url || !key || env.OWNER_SIGN_IN === 'off') return null
  if (typeof token !== 'string' || token.length > 6000 || token.split('.').length !== 3) return null
  const claims = claimsOf(token)
  if (!claims?.sub || claims.role !== 'authenticated' || claims.iss !== `${url}/auth/v1` || !(claims.exp * 1000 > now)) return null
  // Written by that database, and signed: with a changed one it answers 401 below.
  if (![].concat(claims.app_metadata?.providers ?? []).includes('google')) return null
  const name = crypto.createHash('sha256').update(token).digest('base64url')
  const kept = answers.get(name)
  if (kept && kept.until > now) return kept.owner
  const res = await fetchImpl(`${url}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: key, authorization: `Bearer ${token}` },
    body: '{}',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  // 401 and 403: not a token of theirs, or no longer one.
  if (!res.ok && ![401, 403].includes(res.status)) throw new Error(`Sign-in check failed (${res.status})`)
  const owner = res.ok && (await res.json().catch(() => null)) === true ? { id: claims.sub } : null
  if (answers.size >= MOST_KEPT) answers.delete(answers.keys().next().value)
  answers.set(name, { owner, until: now + KEEP_MS })
  if (!owner) logger.warn('Admin sign-in refused')
  return owner
}

/** For tests. */
export const forgetOwners = () => answers.clear()
