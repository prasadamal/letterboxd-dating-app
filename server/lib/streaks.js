// Daily-game streak: consecutive UTC days with at least one rating.
//
// Streak freeze: one missed day a week is forgiven. Miss exactly one day, play the next, and the streak
// carries on (the missed day itself doesn't count). The freeze is free and automatic; it comes back seven
// days after the day it covered. `freezeDay` (users.streak_freeze_day) is the last day a freeze covered.

export const FREEZE_EVERY_DAYS = 7

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10)
}

function dayDiff(fromDay, toDay) {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86_400_000)
}

function addDays(day, n) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

/** Can a freeze cover a miss on `missedDay`? */
export function freezeCovers(freezeDay, missedDay) {
  return !freezeDay || dayDiff(freezeDay, missedDay) >= FREEZE_EVERY_DAYS
}

// Returns the new state, or null when nothing changes (already counted today). `saved` is the missed day
// a freeze just covered (null otherwise).
export function nextStreak({ current = 0, best = 0, lastDay = null, freezeDay = null } = {}, today = utcDay()) {
  if (lastDay === today) return null
  const gap = lastDay ? dayDiff(lastDay, today) : null
  const missed = addDays(today, -1)
  const saved = gap === 2 && current > 0 && freezeCovers(freezeDay, missed)
  const continues = gap === 1 || saved
  const nextCurrent = continues ? current + 1 : 1
  return {
    current: nextCurrent,
    best: Math.max(best, nextCurrent),
    lastDay: today,
    freezeDay: saved ? missed : freezeDay,
    saved: saved ? missed : null
  }
}

// What to show. A streak is alive if played yesterday or today, or if only yesterday was missed and the
// freeze can cover it (play today to keep it). `freeze`:
//   ready     a miss on the next day you'd miss would be forgiven
//   pending   yesterday was missed; playing today uses the freeze
//   usedOn    the last day a freeze covered (shown for a week), else null
export function displayStreak({ current = 0, best = 0, lastDay = null, freezeDay = null } = {}, today = utcDay()) {
  const gap = lastDay ? dayDiff(lastDay, today) : null
  const playedToday = gap === 0
  const pending = gap === 2 && current > 0 && freezeCovers(freezeDay, addDays(today, -1))
  const alive = gap != null && (gap <= 1 || pending)
  const nextMiss = playedToday ? addDays(today, 1) : today
  return {
    current: alive ? current : 0,
    best,
    playedToday,
    freeze: {
      ready: !pending && freezeCovers(freezeDay, nextMiss),
      pending,
      usedOn: freezeDay && dayDiff(freezeDay, today) < FREEZE_EVERY_DAYS ? freezeDay : null
    }
  }
}

export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 365]
