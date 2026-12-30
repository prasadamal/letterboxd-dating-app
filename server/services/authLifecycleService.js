import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { supabase } from '../supabaseClient.js'
import { findUserByEmail, findUserById, updateUserProfile } from '../db.js'
import { createAuthToken, consumeAuthToken, sendEmail } from './auditService.js'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'

export async function requestPasswordReset(email) {
  const user = await findUserByEmail(email)
  if (!user || user.deleted_at) {
    return { ok: true }
  }

  // From here on, a failure must look the same as an unknown email: an error only for known ones would
  // tell anyone who asks which emails have an account. It is logged instead.
  try {
    const { token } = await createAuthToken(user.id, 'password_reset', 30)
    const link = `${env.APP_PUBLIC_URL || 'http://localhost:3000'}/reset-password?token=${token}`

    const sent = await sendEmail({
      to: user.email,
      subject: 'Reset your TwoTickets password',
      html: `<p>Reset your password:</p><p><a href="${link}">${link}</a></p><p>Link expires in 30 minutes.</p><p style="color:#777;font-size:12px">TwoTickets · from Ariyoo</p>`
    })

    return { ok: true, devResetUrl: sent.queued ? undefined : link }
  } catch (error) {
    logger.error('Password reset email failed', { error: error.message })
    return { ok: true }
  }
}

export async function resetPassword(token, password) {
  const hash = await bcrypt.hash(password, 10)
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
  // Consume the link, change the password and invalidate sessions in one database transaction.
  const { data, error } = await supabase.rpc('reset_password_with_token', { p_token_hash: tokenHash, p_password_hash: hash })
  if (error) throw error
  if (!data) throw Object.assign(new Error('Invalid or expired reset token'), { status: 400, code: 'INVALID_TOKEN' })
  await silencePhones(tokenHash)
  return { ok: true }
}

/**
 * Every phone was just signed out, a lost one too, and none should go on getting the account's notifications. Each asks for
 * them again when somebody signs in on it. The password has changed by now, so a failure here is only logged.
 */
async function silencePhones(tokenHash) {
  try {
    const { data: link, error } = await supabase.from('auth_tokens').select('user_id').eq('token_hash', tokenHash).maybeSingle()
    if (error) throw error
    if (!link) return
    const { error: failed } = await supabase.from('push_tokens').delete().eq('user_id', link.user_id)
    if (failed) throw failed
  } catch (error) {
    logger.error('Phones still registered after a password reset', { error: error.message })
  }
}

/**
 * Hands an account whose email was never confirmed to the owner of that email, who has just signed in with Google
 * (`connected`: the column their account there is kept in, and its id).
 * Someone else may have made it with this address: their password, sessions and phones must stop working first. The
 * reset does the first two in one database transaction. Their sign-in is connected last, so if anything fails before that,
 * the next sign-in does all of it again.
 */
export async function claimAccount(userId, connected) {
  const { token } = await createAuthToken(userId, 'password_reset', 5)
  await resetPassword(token, crypto.randomBytes(32).toString('hex'))
  const { error } = await supabase.from('push_tokens').delete().eq('user_id', userId)
  if (error) throw error
  return updateUserProfile(userId, { ...connected, email_verified_at: new Date().toISOString() })
}

export async function requestEmailVerification(userId) {
  const user = await findUserById(userId)
  if (!user || user.deleted_at) throw Object.assign(new Error('User not found'), { status: 404 })

  if (user.email_verified_at) return { ok: true, alreadyVerified: true }

  const { token } = await createAuthToken(user.id, 'email_verify', 60 * 24)
  const link = `${env.APP_PUBLIC_URL || 'http://localhost:3000'}/verify-email?token=${token}`

  const sent = await sendEmail({
    to: user.email,
    subject: 'Verify your TwoTickets email',
    html: `<p>Verify your email:</p><p><a href="${link}">${link}</a></p><p style="color:#777;font-size:12px">TwoTickets · from Ariyoo</p>`
  })

  return { ok: true, devVerifyUrl: sent.queued ? undefined : link }
}

export async function verifyEmail(token) {
  const row = await consumeAuthToken(token, 'email_verify')
  if (!row) throw Object.assign(new Error('Invalid or expired verification token'), { status: 400, code: 'INVALID_TOKEN' })

  await updateUserProfile(row.user_id, { email_verified_at: new Date().toISOString() })
  return { ok: true }
}
