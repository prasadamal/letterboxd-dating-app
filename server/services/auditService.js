import crypto from 'crypto'
import { supabase } from '../supabaseClient.js'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export async function writeAuditLog({ actorId, action, resourceType, resourceId, metadata, ip, requestId }) {
  try {
    const { error } = await supabase.from('audit_logs').insert({
      actor_id: actorId || null,
      action,
      resource_type: resourceType || null,
      resource_id: resourceId || null,
      metadata: metadata || {},
      ip: ip || null,
      request_id: requestId || null
    })
    if (error) throw error
  } catch (error) {
    logger.warn('Audit log write failed', { error: error.message, action })
  }
}

/** Takes the network addresses off an account's log entries. Part of deleting the account: the privacy policy promises it. */
export async function forgetAuditAddresses(userId) {
  const { error } = await supabase.from('audit_logs').update({ ip: null }).eq('actor_id', userId).not('ip', 'is', null)
  if (error) throw error
}

export async function createAuthToken(userId, purpose, ttlMinutes = 60) {
  const token = crypto.randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString()

  const { error } = await supabase.from('auth_tokens').insert({
    user_id: userId,
    purpose,
    token_hash: hashToken(token),
    expires_at: expiresAt
  })

  if (error) throw error
  return { token, expiresAt }
}

export async function consumeAuthToken(token, purpose) {
  const tokenHash = hashToken(token)
  const { data, error } = await supabase
    .from('auth_tokens')
    .update({ consumed_at: new Date().toISOString() })
    .eq('token_hash', tokenHash)
    .eq('purpose', purpose)
    .is('consumed_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('*')
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  return data
}

export async function sendEmail({ to, subject, html }) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    logger.info('Email skipped (provider not configured)', { subject })
    return { queued: false, devMode: true }
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to, subject, html }),
    signal: AbortSignal.timeout(15_000)
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Email send failed: ${body}`)
  }

  return { queued: true }
}

// Dating needs 80: a name and a photo get you there, which is all the app asks for ("Add a photo to start matching").
// Country counted too until sign-up stopped asking for it: everyone new was told to add a photo again, for good.
export function computeProfileCompletion(user) {
  let score = 0
  if (user?.display_name) score += 20
  if (user?.photo_url) score += 60
  if (user?.country) score += 5
  if (user?.bio || (Array.isArray(user?.prompts) && user.prompts.length)) score += 10
  if (user?.email_verified_at) score += 5
  return Math.min(100, score)
}
