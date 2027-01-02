import { supabase } from '../supabaseClient.js'
import { logger } from '../lib/logger.js'
import { chunk, mapLimit } from '../lib/paging.js'
import { isWebPushToken } from '../lib/webPushToken.js'
import { sendWebPush } from './webPushService.js'

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts'
// Expo takes at most 100 messages in one request.
export const PUSH_BATCH = 100
// Requests that wait for a push (a like that makes a match) must not hang if Expo does.
const PUSH_TIMEOUT_MS = 10_000

const EVENT_COPY = {
  new_match: {
    title: 'New TwoTickets match',
    body: 'You matched with someone who shares your taste.'
  },
  new_message: {
    title: 'New message',
    body: 'Someone sent you a message on TwoTickets.'
  },
  daily_game: {
    title: 'Daily taste game',
    body: 'Rate today’s films to keep your match score sharp.'
  },
  friend_request: {
    title: 'Someone wants to be film friends',
    body: 'Open Film friends to answer.'
  },
  friend_accepted: {
    title: 'You have a new film friend',
    body: 'See how your taste matches.'
  },
  list_film_out: {
    title: 'A film on your list is out',
    body: 'Open your list on the People page.'
  },
  challenge_answered: {
    title: 'Someone took your film challenge',
    body: 'See how connected your taste is.'
  }
}

async function loadPushTokens(userId) {
  const { data, error } = await supabase.from('push_tokens').select('token').eq('user_id', userId)
  if (error) throw error
  return (data || []).map((row) => row.token).filter(Boolean)
}

async function sendExpoPush(tokens, title, body, data = {}) {
  if (!tokens.length) return { delivered: 0, skipped: true }
  return sendPushMessages(tokens.map((to) => ({ to, title, body, data })))
}

/**
 * Sends any number of messages ({ to, title, body, data }), a few batches at a time. One failed batch doesn't stop the rest.
 * Phones' apps get theirs through Expo, browsers from their own push service.
 */
export async function sendPushMessages(messages) {
  const [results, browsers] = await Promise.all([
    mapLimit(chunk(messages.filter(({ to }) => !isWebPushToken(to)), PUSH_BATCH), 3, (batch) =>
      sendPushBatch(batch).catch((error) => {
        logger.warn('Expo push failed', { messages: batch.length, error: error.message })
        return { delivered: 0, failed: batch.length, errors: { RequestFailed: batch.length } }
      })
    ),
    sendToBrowsers(messages.filter(({ to }) => isWebPushToken(to)))
  ])
  results.push(browsers)
  // `tickets`: Expo's receipt numbers, for getPushReceipts.
  const total = { delivered: 0, failed: 0, errors: {}, tickets: [] }
  for (const result of results) {
    total.delivered += result.delivered
    total.failed += result.failed
    total.tickets.push(...(result.tickets || []))
    for (const [code, count] of Object.entries(result.errors)) total.errors[code] = (total.errors[code] || 0) + count
  }
  return total
}

async function sendToBrowsers(messages) {
  if (!messages.length) return { delivered: 0, failed: 0, errors: {} }
  const { dead, ...summary } = await sendWebPush(messages)
  if (summary.failed) logger.warn('Web push rejected', { failed: summary.failed, errors: summary.errors })
  await pruneDeadTokens(dead)
  return summary
}

async function sendPushBatch(messages) {
  const tokens = messages.map((message) => message.to)
  const payload = messages.map((message) => ({ sound: 'default', ...message }))

  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-encoding': 'gzip, deflate',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(PUSH_TIMEOUT_MS)
  })

  if (!response.ok) {
    const text = await response.text()
    logger.warn('Expo push failed', { status: response.status, text: text.slice(0, 500) })
    return { delivered: 0, failed: tokens.length, errors: { [`Http${response.status}`]: tokens.length } }
  }

  const result = await response.json()
  const summary = summarisePushTickets(tokens, result)
  if (summary.failed) {
    // InvalidCredentials here means the FCM V1 key isn't uploaded to Expo (docs/production/PUSH_NOTIFICATIONS.md).
    logger.warn('Expo push rejected', { failed: summary.failed, errors: summary.errors })
  }
  await pruneDeadTokens(summary.dead)
  const tickets = (Array.isArray(result?.data) ? result.data : []).filter((ticket) => ticket?.status === 'ok' && ticket.id).map((ticket) => ticket.id)
  return { delivered: summary.delivered, failed: summary.failed, errors: summary.errors, tickets }
}

/**
 * Whether Google and Apple took the messages Expo accepted: { [ticket]: { status, details } }. A ticket without an
 * answer is still on its way. Expo takes up to 1,000 at a time and forgets them after a day.
 */
export async function getPushReceipts(ids) {
  const response = await fetch(EXPO_RECEIPTS_URL, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
    signal: AbortSignal.timeout(PUSH_TIMEOUT_MS)
  })
  if (!response.ok) throw new Error(`Expo receipts: HTTP ${response.status}`)
  return (await response.json())?.data || {}
}

/**
 * Reads Expo's push tickets (one per token, in order). Only tickets with status "ok" count as delivered; the rest
 * are counted by error code (DeviceNotRegistered, InvalidCredentials, MessageRateExceeded...), never with tokens.
 * Request-level errors (`errors` in the reply) fail every token.
 */
export function summarisePushTickets(tokens, reply) {
  const errors = {}
  const count = (code) => { errors[code] = (errors[code] || 0) + 1 }
  if (Array.isArray(reply?.errors) && reply.errors.length) {
    for (const err of reply.errors) count(err?.code || 'RequestError')
    return { delivered: 0, failed: tokens.length, errors, dead: [] }
  }
  const tickets = Array.isArray(reply?.data) ? reply.data : []
  let delivered = 0
  const dead = []
  tokens.forEach((token, index) => {
    const ticket = tickets[index]
    if (ticket?.status === 'ok') return void (delivered += 1)
    const code = ticket?.details?.error || (ticket ? 'Error' : 'NoTicket')
    count(code)
    // Expo answers DeviceNotRegistered for uninstalled apps; stop sending to those tokens.
    if (code === 'DeviceNotRegistered') dead.push(token)
  })
  return { delivered, failed: tokens.length - delivered, errors, dead }
}

async function pruneDeadTokens(dead) {
  // A few at a time: they go in the address of the request, and a browser's is long.
  for (const some of chunk(dead, 5)) {
    const { error } = await supabase.from('push_tokens').delete().in('token', some)
    if (error) logger.warn('Pruning dead push tokens failed', { error: error.message })
  }
}

export async function unregisterPushToken(token, userId) {
  if (!userId) throw new Error('Push token owner required')
  const { error } = await supabase.from('push_tokens').delete().eq('token', token).eq('user_id', userId)
  if (error) throw error
}

export async function registerPushToken(userId, token, platform) {
  // A device belongs to whoever signed in last on it.
  const { error: claimError } = await supabase.from('push_tokens').delete().eq('token', token).neq('user_id', userId)
  if (claimError) throw claimError

  const { error } = await supabase.from('push_tokens').upsert(
    {
      user_id: userId,
      token,
      platform,
      created_at: new Date().toISOString()
    },
    { onConflict: 'user_id,token' }
  )
  if (error) throw error
  if (isWebPushToken(token)) await keepNewestBrowsers(userId)
  return { ok: true }
}

// A browser gets a new address each time its data is cleared, and nobody uses this many at once.
export const BROWSERS_KEPT = 8
async function keepNewestBrowsers(userId) {
  const { data, error } = await supabase
    .from('push_tokens')
    .select('token')
    .eq('user_id', userId)
    .eq('platform', 'web')
    .order('created_at', { ascending: false })
    .range(BROWSERS_KEPT, BROWSERS_KEPT + 50)
  if (error) return logger.warn('Old browsers not forgotten', { error: error.message })
  for (const some of chunk((data || []).map((row) => row.token), 5)) await supabase.from('push_tokens').delete().eq('user_id', userId).in('token', some)
}

export async function notifyUser(userId, event, payload = {}) {
  const copy = EVENT_COPY[event] || { title: 'TwoTickets', body: 'You have a new update.' }
  const title = payload.title || copy.title
  const body = payload.body || copy.body

  try {
    const tokens = await loadPushTokens(userId)
    const result = await sendExpoPush(tokens, title, body, { event, ...payload })
    logger.info('Notification sent', { userId, event, delivered: result.delivered })
    return { queued: true, ...result }
  } catch (error) {
    logger.warn('Notification failed', { userId, event, error: error.message })
    return { queued: true, delivered: 0, error: error.message }
  }
}
