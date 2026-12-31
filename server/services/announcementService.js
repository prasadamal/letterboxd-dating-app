// Messages the owner writes on the admin page and sends to members' phones and browsers.
//
// Meant to be rare. Nothing here runs by itself, and it has nothing to do with the daily reminder
// (jobs/dailyReminderJob.js): that one has its own words, its own note of the day and its own switch.
//
// The way to everyone has three steps, and the server insists on them: the exact words were tried on one person's
// devices first, the number of people is still the one that was confirmed, and the same words never went out before.
import crypto from 'node:crypto'
import { supabase } from '../supabaseClient.js'
import { AppError } from '../middleware/errors.js'
import { chunk, selectAll, selectAllIn } from '../lib/paging.js'
import { isWebPushToken } from '../lib/webPushToken.js'
import { logger } from '../lib/logger.js'
import { getPushReceipts, sendPushMessages } from './notificationService.js'
import { writeAuditLog } from './auditService.js'

export const TITLE_MAX = 60
export const BODY_MAX = 180
/** How long a try-out counts for the same words. */
const TRIED_FOR_MS = 24 * 60 * 60 * 1000
/** Expo keeps its receipts for a day. */
const RECEIPTS_KEPT_MS = 24 * 60 * 60 * 1000
const PEOPLE_SHOWN = 200
const COLUMNS = 'id, audience, title, body, status, people, devices, accepted, refused, errors, tickets, receipts, created_at, finished_at'

/** The same words are the same message, whatever the spaces and capitals. */
export const contentKey = (title, body) =>
  crypto.createHash('sha256').update([title, body].map((text) => text.trim().replace(/\s+/g, ' ').toLowerCase()).join('\n')).digest('hex')

// The table comes with a migration of its own; the page works, and says so, until it is there.
const noTable = (error) => error?.code === '42P01' || error?.code === 'PGRST205'
const notReady = () => new AppError('Announcements aren’t switched on yet: the database still needs its new table.', 409, 'ANNOUNCEMENTS_NOT_READY')
function check(error) {
  if (!error) return
  throw noTable(error) ? notReady() : error
}

/** Everyone who can be reached now: members who allowed notifications and whose account is open, with their devices. */
async function reachable() {
  const rows = await selectAll(() => supabase.from('push_tokens').select('user_id, token').order('id'))
  const tokens = new Map()
  for (const row of rows) if (row.token) tokens.set(row.user_id, [...(tokens.get(row.user_id) || []), row.token])
  const users = await selectAllIn([...tokens.keys()], (ids) =>
    supabase.from('users').select('id, display_name, last_active_at, deleted_at, is_active').in('id', ids).order('id')
  )
  return users
    .filter((user) => !user.deleted_at && user.is_active !== false)
    .map((user) => ({ id: user.id, name: user.display_name, lastActiveAt: user.last_active_at ?? null, tokens: tokens.get(user.id) }))
}

const summary = (row) => {
  const tickets = Array.isArray(row.tickets) ? row.tickets.length : 0
  return {
    id: row.id,
    audience: row.audience,
    title: row.title,
    body: row.body,
    status: row.status,
    people: row.people,
    devices: row.devices,
    accepted: row.accepted,
    refused: row.refused,
    errors: row.errors || {},
    // Phones Expo took it for. The rest of `accepted` are browsers, whose own services answer at once.
    tickets,
    // null: nothing to ask about (browsers answer at once), or not asked yet.
    receipts: row.receipts ?? null,
    arrived: arrived(row),
    canCheck: tickets > 0 && (row.receipts?.waiting ?? tickets) > 0 && Date.now() - Date.parse(row.created_at) < RECEIPTS_KEPT_MS,
    createdAt: row.created_at
  }
}

/** Who would get a message now, and what was sent before. `me`: a member to have in the list however long it is. */
export async function getAnnouncements(me = null) {
  const [people, sent] = await Promise.all([
    reachable(),
    supabase.from('announcements').select(COLUMNS).order('created_at', { ascending: false }).limit(20)
  ])
  if (sent.error && !noTable(sent.error)) throw sent.error
  const newestFirst = [...people].sort((a, b) => (Date.parse(b.lastActiveAt) || 0) - (Date.parse(a.lastActiveAt) || 0))
  const shown = newestFirst.filter((person, index) => index < PEOPLE_SHOWN || person.id === me)
  const devices = people.flatMap((person) => person.tokens)
  return {
    ready: !sent.error,
    people: people.length,
    phones: devices.filter((token) => !isWebPushToken(token)).length,
    browsers: devices.filter(isWebPushToken).length,
    list: shown.map(({ tokens, ...person }) => ({
      ...person,
      phones: tokens.filter((token) => !isWebPushToken(token)).length,
      browsers: tokens.filter(isWebPushToken).length
    })),
    history: (sent.data || []).map(summary)
  }
}

// A message that may have arrived although no answer came back. Those are never sent a second time.
const UNSURE = /^(RequestFailed|WebPushRequestFailed|NoTicket|Http5|WebPush5)/

async function send(audience, { title, body }, people) {
  const row = { audience, title, body, content_key: contentKey(title, body), people: people.length, devices: people.reduce((n, person) => n + person.tokens.length, 0) }
  // Noted before sending: should the server stop half way, some people miss it, and nobody gets it twice.
  const { data: noted, error } = await supabase.from('announcements').insert(row).select(COLUMNS).single()
  if (error?.code === '23505') throw new AppError('These words went to everyone before. Change them to send again.', 409, 'ALREADY_SENT')
  check(error)

  const data = { event: 'announcement', id: noted.id }
  const result = await sendPushMessages(people.flatMap((person) => person.tokens.map((to) => ({ to, title, body, data }))))
  const reachedNobody = result.delivered === 0 && !Object.keys(result.errors).some((code) => UNSURE.test(code))
  const done = {
    status: reachedNobody ? 'failed' : 'sent',
    accepted: result.delivered,
    refused: result.failed,
    errors: result.errors,
    tickets: result.tickets,
    finished_at: new Date().toISOString()
  }
  const { error: closing } = await supabase.from('announcements').update(done).eq('id', noted.id)
  // It has gone out: the answer still says so, and the row stays "sending", which nothing sends again.
  if (closing) logger.warn('Announcement result not noted', { id: noted.id, error: closing.message })
  await writeAuditLog({
    action: audience === 'test' ? 'admin.announcement_test' : 'admin.announcement_send',
    resourceType: 'announcement',
    resourceId: String(noted.id),
    metadata: { people: row.people, devices: row.devices, accepted: result.delivered, refused: result.failed }
  })
  return summary({ ...noted, ...done })
}

/** Step one: the message on one member's own devices (the owner's). */
export async function testAnnouncement({ title, body, personId }) {
  const person = (await reachable()).find((one) => one.id === personId)
  if (!person) throw new AppError('This member has no device with notifications on.', 409, 'NOT_REACHABLE')
  return send('test', { title, body }, [person])
}

/** Whether a try-out counts. Without a Firebase key only browsers get a message, so everyone's phone would miss it. */
const arrived = (one) => {
  const errors = { ...one.errors, ...one.receipts?.errors }
  return one.accepted > (one.receipts?.refused ?? 0) && !errors.InvalidCredentials && !errors.MismatchSenderId
}

/** The last step: everyone. `people` is the number the owner confirmed. */
export async function sendAnnouncement({ title, body, people }) {
  const since = new Date(Date.now() - TRIED_FOR_MS).toISOString()
  const { data: tried, error } = await supabase
    .from('announcements')
    .select('accepted, errors, receipts')
    .eq('audience', 'test')
    .eq('content_key', contentKey(title, body))
    .gt('created_at', since)
  check(error)
  // Expo taking a message isn't enough: Google can still refuse it, and says so in the receipt.
  if (!tried.some(arrived)) throw new AppError('Try exactly these words on your own phone first.', 409, 'TRY_FIRST')

  const everyone = await reachable()
  if (!everyone.length) throw new AppError('Nobody has notifications on yet.', 409, 'NOBODY')
  if (everyone.length !== people) {
    throw new AppError(`It would reach ${everyone.length} now, not ${people}. Look again, then send.`, 409, 'AUDIENCE_CHANGED', { people: everyone.length })
  }
  return send('everyone', { title, body }, everyone)
}

/** Asks Expo whether Google and Apple took the messages, which a send alone doesn't tell. */
export async function checkAnnouncement(id) {
  const { data: row, error } = await supabase.from('announcements').select(COLUMNS).eq('id', id).maybeSingle()
  check(error)
  if (!row) throw new AppError('Not found', 404, 'NOT_FOUND')
  if (!summary(row).canCheck) return summary(row)

  const receipts = { ok: 0, refused: 0, waiting: 0, errors: {} }
  for (const ids of chunk(row.tickets, 1000)) {
    const answers = await getPushReceipts(ids)
    for (const ticket of ids) {
      const answer = answers[ticket]
      if (!answer) receipts.waiting += 1
      else if (answer.status === 'ok') receipts.ok += 1
      else {
        const code = answer.details?.error || 'Error'
        receipts.refused += 1
        receipts.errors[code] = (receipts.errors[code] || 0) + 1
      }
    }
  }
  const { error: writing } = await supabase.from('announcements').update({ receipts }).eq('id', id)
  if (writing) logger.warn('Announcement receipts not noted', { id, error: writing.message })
  return summary({ ...row, receipts })
}
