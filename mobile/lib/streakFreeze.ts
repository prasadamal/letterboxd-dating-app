import type { Streak } from './types'

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/** A line for Today when the weekly freeze is holding or just saved the streak; null otherwise. */
export function freezeNote(streak: Streak | null | undefined, today = new Date().toISOString().slice(0, 10)): string | null {
  const freeze = streak?.freeze
  if (!streak || !freeze || streak.current < 2) return null
  if (freeze.pending) return `🧊 You missed yesterday, but your weekly freeze is holding your ${streak.current}-day streak. Swipe today's films to keep it.`
  if (streak.playedToday && freeze.usedOn === addDays(today, -1)) return '🧊 Your weekly freeze covered yesterday, so your streak lives on.'
  return null
}

/** What tapping the streak explains: the streak, and when the freeze is ready. */
export function streakExplainer(streak: Streak | null | undefined, today = new Date().toISOString().slice(0, 10)) {
  const current = streak?.current ?? 0
  const title = current ? `🔥 ${current}-day streak` : 'No streak yet'
  const base = 'Swipe the daily films every day to grow it. Miss one day a week and your free streak freeze keeps it going.'
  const freeze = streak?.freeze
  if (!freeze) return { title, message: base }
  if (freeze.pending) return { title, message: `${base}\n\nYou missed yesterday. Play today and the freeze covers it.` }
  if (freeze.ready) return { title, message: `${base}\n\n🧊 Your freeze is ready.` }
  const back = freeze.usedOn ? addDays(freeze.usedOn, 7) : null
  return { title, message: `${base}\n\n🧊 Freeze used${freeze.usedOn ? ` on ${shortDay(freeze.usedOn)}` : ''}${back ? `. It covers a miss again from ${shortDay(back)}.` : '.'}` }
}
