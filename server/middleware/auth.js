import jwt from 'jsonwebtoken'
import { findUserById } from '../db.js'
import { supabase } from '../supabaseClient.js'
import { env } from '../config/env.js'
import { runInBackground } from '../lib/host.js'

export function signToken(payload) {
  // authVersion invalidates already-issued access tokens immediately after a password reset.
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' })
}

/** Whether a verified token still signs in: its account is open, and hasn't ended its sessions since. */
export const stillSignedIn = (claims, account) =>
  Boolean(account && !account.deleted_at && account.is_active !== false && (claims.authVersion ?? 0) === (account.auth_version ?? 0))

/**
 * Who looks at a page that is open to everybody: a member's id, or null. An invalid token is simply ignored, and so is one of
 * an account that was deleted, suspended or signed out everywhere: its id must not be kept with an answer.
 */
export async function optionalViewer(req) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  let claims
  try {
    claims = jwt.verify(header.slice(7), env.JWT_SECRET, { algorithms: ['HS256'] })
  } catch {
    return null
  }
  return claims?.id && stillSignedIn(claims, await findUserById(claims.id)) ? claims.id : null
}

export async function authMiddleware(req, res, next) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Missing or invalid token', code: 'UNAUTHORIZED', requestId: req.requestId })
  }

  try {
    const token = header.split(' ')[1]
    req.user = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] })
    if (!req.user.id) throw new Error('Missing identity')
  } catch (error) {
    return res.status(401).json({ message: 'Token expired or invalid', code: 'UNAUTHORIZED', requestId: req.requestId })
  }
  try {
    const account = await findUserById(req.user.id)
    if (!stillSignedIn(req.user, account)) {
      return res.status(401).json({ message: 'Session ended', code: 'UNAUTHORIZED' })
    }
    touchLastActive(account)
    req.account = account // for a route that needs the member's row: read a moment ago
    return next()
  } catch (error) {
    return next(error)
  }
}

// The app stays signed in through token refresh, so log-in alone says little about who is active. Every
// signed-in request counts, written at most once an hour per member, in the background: the decks and the
// inactivity job (which pauses matchmaking after months away) rank and pause on this.
export const LAST_ACTIVE_EVERY_MS = 60 * 60 * 1000

export function lastActiveIsStale(lastActiveAt, now = Date.now()) {
  const at = lastActiveAt ? Date.parse(lastActiveAt) : NaN
  return !Number.isFinite(at) || now - at >= LAST_ACTIVE_EVERY_MS
}

function touchLastActive(account, now = Date.now()) {
  if (!lastActiveIsStale(account.last_active_at, now)) return
  const at = new Date(now).toISOString()
  try {
    runInBackground(supabase.from('users').update({ last_active_at: at }).eq('id', account.id))
  } catch {
    // Never fails or slows the request.
  }
}
