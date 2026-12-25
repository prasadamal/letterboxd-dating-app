import helmet from 'helmet'
import jwt from 'jsonwebtoken'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { env } from '../config/env.js'
import { onSupabase } from '../lib/host.js'
import { databaseRateLimitStore } from '../lib/rateLimitStore.js'

// The health checks that Render's probe, the keep-alive job and uptime monitors use are never rate limited.
// The ones for a person looking into a problem (/health/db, /health/storage) are.
const HEALTH_PATH = /^\/(v1\/)?health(\/live)?\/?$/
// Posters have their own limiter (routes/posters.js): images load without a sign-in header, many per screen.
const POSTER_PATH = /^\/(v1\/)?posters\//

/**
 * Who a request counts against. Signed-in requests count against the account, not the network:
 * Indian mobile carriers put many customers behind one shared address, and one busy person on that
 * address must not lock out everyone else on it. Anonymous requests count against the address.
 * A token that has run out still names its account: the app sends one when someone comes back after an
 * hour, just before it asks for a new one.
 */
export function rateLimitKey(req) {
  if (req.rateLimitKey) return req.rateLimitKey
  let key = `ip:${ipKeyGenerator(req.ip || '')}`
  const header = req.headers.authorization
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    try {
      const claims = jwt.verify(header.slice(7), env.JWT_SECRET, { algorithms: ['HS256'], ignoreExpiration: true })
      if (claims?.id) key = `user:${claims.id}`
    } catch {
      // A token this server didn't make counts like an anonymous request.
    }
  }
  req.rateLimitKey = key
  return key
}

export function applySecurityMiddleware(app) {
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false
    })
  )

  app.disable('x-powered-by')

  const globalLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: (req) => (rateLimitKey(req).startsWith('user:') ? env.RATE_LIMIT_USER_MAX : env.RATE_LIMIT_MAX),
    keyGenerator: rateLimitKey,
    skip: (req) => HEALTH_PATH.test(req.path) || POSTER_PATH.test(req.path),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests', code: 'RATE_LIMITED' }
  })

  app.use('/api', globalLimiter)
}

const authMessage = { message: 'Too many attempts. Try again in a few minutes.', code: 'AUTH_RATE_LIMITED' }

// Which Google account a sign-in names, read from Google's token before its signature is checked. Only for
// counting: who someone is always comes from the checked token.
function googleAccount(idToken) {
  try {
    return typeof idToken === 'string' ? String(jwt.decode(idToken)?.sub || '').slice(0, 64) : ''
  } catch {
    return ''
  }
}

/**
 * Sign-in style endpoints get two limits. A tight one per address and account (the email in the
 * body, or the signed-in user) stops password guessing against one account; a looser one per
 * address stops one machine from trying many accounts, while still letting many people who share
 * a mobile carrier's address, or a college's Wi-Fi, sign in.
 *
 * google: the route takes Google's token instead of an email, so people are told apart by the Google
 * account in it. Joining takes two calls and nobody gets in by guessing, so an address has more room there.
 *
 * name: each route's limits are its own. As a Supabase function the counts are kept in the database, under this
 * name, because a worker's memory doesn't last (lib/rateLimitStore.js); on Render they stay in memory.
 */
export function authRateLimiter({ google = false, name = google ? 'google' : 'sign-in' } = {}) {
  const store = (part) =>
    onSupabase()
      ? databaseRateLimitStore({ name: `${name}:${part}`, secret: env.JWT_SECRET, database: loadDatabase })
      : undefined
  const perAccount = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.AUTH_RATE_LIMIT_MAX,
    keyGenerator: (req) => {
      if (google) return `ip:${ipKeyGenerator(req.ip || '')}|google:${googleAccount(req.body?.idToken)}`
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : ''
      return email ? `ip:${ipKeyGenerator(req.ip || '')}|email:${email}` : rateLimitKey(req)
    },
    store: store('account'),
    standardHeaders: true,
    legacyHeaders: false,
    message: authMessage
  })
  const perAddress = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.AUTH_IP_RATE_LIMIT_MAX * (google ? 5 : 1),
    keyGenerator: (req) => `ip:${ipKeyGenerator(req.ip || '')}`,
    store: store('address'),
    standardHeaders: false,
    legacyHeaders: false,
    message: authMessage
  })
  return [perAccount, perAddress]
}

// Loaded on first use, so code that only needs the limits in memory never opens a database client.
async function loadDatabase() {
  return (await import('../supabaseClient.js')).supabase
}
