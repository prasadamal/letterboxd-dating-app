import crypto from 'crypto'
import { env } from '../config/env.js'
import { ownerOf } from '../services/ownerSignIn.js'
import { logger } from '../lib/logger.js'

export function sameSecret(given, expected) {
  const a = Buffer.from(String(given || ''))
  const b = Buffer.from(expected)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/**
 * Lets in the owner: with the admin key (x-admin-key, the older admin page), or signed in on the admin app with the Google
 * account that is an admin (Authorization: Bearer …, services/ownerSignIn.js). `req.admin` says which.
 */
export async function adminMiddleware(req, res, next) {
  const bearer = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1]
  if (bearer && !req.headers['x-admin-key']) {
    try {
      const owner = await ownerOf(bearer)
      if (!owner) return res.status(401).json({ message: 'Unauthorized', code: 'UNAUTHORIZED' })
      req.admin = { id: owner.id, via: 'sign-in' }
      return next()
    } catch (error) {
      logger.warn('Admin sign-in could not be checked', { error: error.message })
      return res.status(503).json({ message: 'Your sign-in could not be checked. Try again in a moment.', code: 'SIGN_IN_UNCHECKED' })
    }
  }
  if (!env.ADMIN_API_KEY) {
    return res.status(503).json({ message: 'Admin API not configured', code: 'ADMIN_DISABLED' })
  }
  if (!sameSecret(req.headers['x-admin-key'], env.ADMIN_API_KEY)) {
    return res.status(401).json({ message: 'Unauthorized', code: 'UNAUTHORIZED' })
  }
  req.admin = { id: null, via: 'key' }
  return next()
}

export function cronMiddleware(req, res, next) {
  const key = req.headers['x-cron-secret']
  if (!env.CRON_SECRET) {
    return res.status(503).json({ message: 'Cron not configured', code: 'CRON_DISABLED' })
  }
  if (!sameSecret(key, env.CRON_SECRET)) {
    return res.status(401).json({ message: 'Unauthorized', code: 'UNAUTHORIZED' })
  }
  next()
}
