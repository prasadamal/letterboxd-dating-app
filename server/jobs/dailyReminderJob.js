import { supabase } from '../supabaseClient.js'
import { notifyUser } from '../services/notificationService.js'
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

// Reminds everyone with a device who hasn't played today. streak_last_day is set by the first rating of each UTC day.
export async function sendDailyGameReminders(now = new Date()) {
  const day = utcDay(now)

  const tokenRows = await selectAll(() => supabase.from('push_tokens').select('user_id').order('id'))
  const userIds = [...new Set(tokenRows.map((row) => row.user_id))]
  const users = await selectAllIn(userIds, (ids) =>
    supabase
      .from('users')
      .select('id, streak_current, streak_best, streak_last_day, streak_freeze_day, deleted_at, is_active')
      .in('id', ids)
      .order('id')
  )

  let sent = 0
  let skipped = 0
  for (const user of users) {
    if (user.deleted_at || user.is_active === false || user.streak_last_day === day) {
      skipped += 1
      continue
    }
    const shown = displayStreak({ current: user.streak_current, best: user.streak_best, lastDay: user.streak_last_day, freezeDay: user.streak_freeze_day }, day)
    await notifyUser(user.id, 'daily_game', reminderCopy(shown.current, { frozen: shown.freeze.pending }))
    sent += 1
  }

  return { day, sent, skipped, candidates: userIds.length }
}
