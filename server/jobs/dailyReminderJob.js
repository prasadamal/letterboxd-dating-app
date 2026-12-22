import { supabase } from '../supabaseClient.js'
import { sendPushMessages } from '../services/notificationService.js'
import { writeAuditLog } from '../services/auditService.js'
import { selectAll, selectAllIn } from '../lib/paging.js'
import { displayStreak, utcDay } from '../lib/streaks.js'

// Push copy: people with a streak worth protecting hear about the streak.
// `frozen`: yesterday was missed and the weekly streak freeze is holding the streak until today ends.
export function reminderCopy(streak, { frozen = false } = {}) {
  if (frozen && streak >= 2) {
    return { title: `🧊 Your streak freeze is holding your ${streak}-day streak`, body: 'You missed yesterday. Swipe today\'s films and it carries on.' }
  }
  if (streak >= 2) {
    return { title: `🔥 ${streak}-day streak on the line`, body: "Today's 10 films are in. Swipe them to keep it going." }
  }
  return { title: "Today's films just dropped 🎬", body: 'Swipe 10 films, see how everyone voted and find your film people.' }
}

// Reminders go out only between 10:00 and 16:30 UTC (15:30 to 22:00 in India). GitHub starts the scheduled
// job hours late, at any time of day, and a late one must not wake people at night.
const FROM_MINUTE = 10 * 60
const UNTIL_MINUTE = 16 * 60 + 30
export function insideReminderHours(now) {
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes()
  return minute >= FROM_MINUTE && minute < UNTIL_MINUTE
}

// One reminder a day, however often the job is called: the schedule runs it several times and retries it
// when it is slow. The day is noted in the audit log, so it holds after a restart too.
const SENT_ACTION = 'job.daily_reminders'
let sentDay = null

async function alreadySent(day) {
  if (sentDay === day) return true
  const { data, error } = await supabase.from('audit_logs').select('id').eq('action', SENT_ACTION).eq('resource_id', day).limit(1)
  if (error) throw error
  return Boolean(data?.length)
}

let running = null

/** Reminds everyone with a device who hasn't played today. A call that arrives while one is running shares its result. */
export function sendDailyGameReminders(now = new Date()) {
  running ??= run(now).finally(() => {
    running = null
  })
  return running
}

async function run(now) {
  const day = utcDay(now)
  const nothing = { day, sent: 0, skipped: 0, candidates: 0 }
  if (!insideReminderHours(now)) return { ...nothing, reason: 'outside_hours' }
  if (await alreadySent(day)) return { ...nothing, reason: 'already_sent' }

  const tokenRows = await selectAll(() => supabase.from('push_tokens').select('user_id, token').order('id'))
  const tokensByUser = new Map()
  for (const row of tokenRows) {
    if (row.token) tokensByUser.set(row.user_id, [...(tokensByUser.get(row.user_id) || []), row.token])
  }
  // streak_last_day is set by the first rating of each UTC day.
  const users = await selectAllIn([...tokensByUser.keys()], (ids) =>
    supabase
      .from('users')
      .select('id, streak_current, streak_best, streak_last_day, streak_freeze_day, deleted_at, is_active')
      .in('id', ids)
      .order('id')
  )

  const messages = []
  let sent = 0
  let skipped = 0
  for (const user of users) {
    if (user.deleted_at || user.is_active === false || user.streak_last_day === day) {
      skipped += 1
      continue
    }
    const shown = displayStreak({ current: user.streak_current, best: user.streak_best, lastDay: user.streak_last_day, freezeDay: user.streak_freeze_day }, day)
    const copy = reminderCopy(shown.current, { frozen: shown.freeze.pending })
    for (const to of tokensByUser.get(user.id)) messages.push({ to, ...copy, data: { event: 'daily_game', ...copy } })
    sent += 1
  }

  // Noted before sending: if the server stops half way, some people miss one reminder; nobody gets it twice.
  sentDay = day
  await writeAuditLog({ action: SENT_ACTION, resourceType: 'job', resourceId: day, metadata: { sent, skipped } })
  const { delivered, failed } = await sendPushMessages(messages)
  return { day, sent, skipped, candidates: tokensByUser.size, delivered, failed }
}
