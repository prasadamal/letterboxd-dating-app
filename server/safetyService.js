import { supabase } from './supabaseClient.js'
import { findUserById } from './db.js'
import { AppError } from './middleware/errors.js'
import { env } from './config/env.js'
import { runInBackground } from './lib/host.js'
import { logger } from './lib/logger.js'
import { sendTelegram } from './lib/telegram.js'
import { forgetAuditAddresses, sendEmail } from './services/auditService.js'
import { removeUserAvatars } from './services/storageService.js'
import { chunk, selectAll } from './lib/paging.js'

export async function getBlockedUserIds(userId) {
  const data = await selectAll(() =>
    supabase
      .from('blocks')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)
      .order('blocker_id')
      .order('blocked_id')
  )

  const blocked = new Set()
  for (const row of data) {
    if (row.blocker_id === userId) blocked.add(row.blocked_id)
    if (row.blocked_id === userId) blocked.add(row.blocker_id)
  }
  return blocked
}

export async function blockUser(blockerId, blockedId, reason = '') {
  if (blockerId === blockedId) throw new AppError('You cannot block yourself', 400, 'INVALID_TARGET')
  const peer = await findUserById(blockedId)
  if (!peer) throw new AppError('User not found', 404, 'NOT_FOUND')

  const { error } = await supabase.from('blocks').insert({
    blocker_id: blockerId,
    blocked_id: blockedId,
    created_at: new Date().toISOString()
  })

  if (error && error.code !== '23505') throw error
  return { ok: true, reason: reason || null }
}

export async function reportUser(reporterId, reportedId, reason, details = '') {
  if (reporterId === reportedId) throw new AppError('You cannot report yourself', 400, 'INVALID_TARGET')
  const peer = await findUserById(reportedId)
  if (!peer) throw new AppError('User not found', 404, 'NOT_FOUND')

  const { data, error } = await supabase
    .from('reports')
    .insert({
      reporter_id: reporterId,
      reported_id: reportedId,
      reason: String(reason || 'other').slice(0, 120),
      details: String(details || '').slice(0, 2000),
      status: 'open'
    })
    .select('id, status, created_at')
    .single()

  if (error) throw error

  // The admin page lists the queue, not the reports table: a report that misses the queue is never reviewed.
  // The person gets an error and can send it again rather than believing someone will read it.
  const { error: queueError } = await supabase.from('moderation_queue').insert({
    report_id: data.id,
    status: 'open'
  })
  if (queueError) throw queueError

  // Off the response path: the report is saved whether or not the alert goes out.
  runInBackground(alertModerators(data.id, reason))
  return data
}

// The app promises a review within 24 hours, so someone has to hear about a report. No names, ids of people
// or details in the alert: they stay on the admin page. It goes to Telegram and by email, whichever is set up.
async function alertModerators(reportId, reason) {
  const urgent = reason === 'underage'
  const title = `${urgent ? 'URGENT: ' : ''}TwoTickets report ${reportId} (${String(reason || 'other').replace('_', ' ')})`
  const deadline = `Review it within ${urgent ? '2' : '24'} hours`
  const sends = {
    Telegram: () => sendTelegram(`${title}\n${deadline}: ${env.ADMIN_PAGE_URL}`, { token: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }),
    email: () => sendEmail({
      to: env.REPORTS_EMAIL,
      subject: title,
      html: `<p>Someone filed a report in TwoTickets. ${deadline}.</p><p><a href="${env.ADMIN_PAGE_URL}">Open the admin page</a></p>`
    })
  }
  // Each on its own, so one that fails doesn't stop the other.
  await Promise.all(Object.entries(sends).map(async ([channel, send]) => {
    try {
      await send()
    } catch (error) {
      logger.error('Report alert failed', { channel, reportId, error: error.message })
    }
  }))
}

async function deleteWhere(table, column, values) {
  const { error } = await supabase.from(table).delete().in(column, values)
  if (error) throw error
}

// Removes everything tied to the account. Every step is idempotent, so a failed request can simply be retried.
export async function deleteUserAccount(userId) {
  const matches = await selectAll(() =>
    supabase.from('matches').select('id').or(`user_a.eq.${userId},user_b.eq.${userId}`).order('id')
  )

  const matchIds = matches.map((row) => row.id)
  for (const ids of chunk(matchIds)) {
    const conversations = await selectAll(() => supabase.from('conversations').select('id').in('match_id', ids).order('id'))
    const conversationIds = conversations.map((row) => row.id)
    if (conversationIds.length) {
      await deleteWhere('messages', 'conversation_id', conversationIds)
      await deleteWhere('conversations', 'id', conversationIds)
    }
    await deleteWhere('matches', 'id', ids)
  }

  await deleteWhere('messages', 'sender_id', [userId])
  await deleteWhere('user_swipes', 'swiper_id', [userId])
  await deleteWhere('user_swipes', 'target_id', [userId])
  for (const table of ['user_ratings', 'watchlist', 'diary_entries', 'daily_batches', 'user_deck_stats', 'profile_photos', 'push_tokens', 'auth_tokens', 'refresh_tokens']) {
    await deleteWhere(table, 'user_id', [userId])
  }
  await deleteWhere('blocks', 'blocker_id', [userId])
  await deleteWhere('blocks', 'blocked_id', [userId])
  await deleteWhere('film_friends', 'user_id', [userId])
  await deleteWhere('film_friends', 'friend_id', [userId])

  const { error: referralError } = await supabase.from('users').update({ referred_by: null }).eq('referred_by', userId)
  if (referralError) throw referralError

  // Feedback stays useful without knowing who sent it. The account row is kept as a tombstone,
  // so the column's ON DELETE SET NULL never runs by itself.
  const { error: feedbackError } = await supabase.from('feedback').update({ user_id: null }).eq('user_id', userId)
  if (feedbackError) throw feedbackError

  // Challenges they made go, with everyone's answers to them (challenge_responses cascade on the code).
  await deleteWhere('challenges', 'owner_id', [userId])

  // Challenge answers they gave stay in the other person's results, without their name.
  const { error: challengeError } = await supabase
    .from('challenge_responses')
    .update({ responder_name: 'Deleted user', responder_id: null })
    .eq('responder_id', userId)
  if (challengeError) throw challengeError

  await forgetAuditAddresses(userId)
  await removeUserAvatars(userId)

  // Keep an anonymous tombstone so reports filed about this account stay reviewable.
  const now = new Date().toISOString()
  const { error } = await supabase
    .from('users')
    .update({
      deleted_at: now,
      email: `deleted+${userId}@twotickets.invalid`,
      password_hash: 'deleted',
      // Frees the Google account too, so the person can join again with it.
      google_sub: null,
      display_name: 'Deleted user',
      bio: '',
      hobbies: [],
      photo_url: null,
      referral_code: null,
      referred_by: null,
      favorite_movie_id: null,
      top_movie_ids: [],
      hated_movie_ids: [],
      email_verified_at: null,
      taste_vector: {},
      discovery_prefs: {},
      birth_date: null,
      age: null,
      city: '',
      country: '',
      gender: null,
      language: null,
      verification_status: 'unverified',
      verified_at: null,
      verification_notes: null,
      prompts: [],
      interested_in: [],
      taste_card_public: false,
      streak_current: 0,
      streak_best: 0,
      streak_last_day: null,
      streak_freeze_day: null,
      plus_until: null,
      dating_enabled: false,
      matchmaking_enabled: false,
      is_active: false
    })
    .eq('id', userId)

  if (error) throw error
  return { ok: true, deletedAt: now }
}
