import type { DailyResults, FilmFinish, FilmLevel } from './types'

// Film levels in the app: the server works them out (server/lib/filmLevel.js); this is how they read. Pure, so it is
// tested on its own (tests/filmLevel.test.cjs).

/** How far along the way to the next level, in percent; 100 at the top. */
export function levelProgress(level: FilmLevel): number {
  if (!level.next) return 100
  const way = level.next.at - level.from
  return way > 0 ? Math.max(0, Math.min(100, ((level.count - level.from) / way) * 100)) : 0
}

export const films = (n: number) => `${n} ${n === 1 ? 'film' : 'films'}`

/** "13 more films to Front Row", or what to say at the top. */
export const nextStep = (level: FilmLevel) =>
  level.next ? `${level.next.left} more ${level.next.left === 1 ? 'film' : 'films'} to ${level.next.name}` : 'The highest level there is'

/** True on the day a new level was reached: fewer films were rated before today's than the level asks for. */
export function reachedToday(level: FilmLevel, today: DailyResults['films']): boolean {
  if (level.number < 2) return false
  const seenToday = today.filter((f) => f.myRating && f.myRating !== 'skip').length
  return level.count - seenToday < level.from
}

/** The look a level gives a card: the colours of its edge, or null for none. */
export const FINISHES: Record<FilmFinish, [string, string, ...string[]]> = {
  silver: ['#F7F9FC', '#8E9BAA', '#E3E9F0'],
  gold: ['#FFE9A8', '#C98A12', '#FFD766'],
  platinum: ['#F4FBFF', '#7FB2D9', '#D9ECFA'],
  rainbow: ['#FF715B', '#FFD23F', '#5FD3A0', '#62CFF4', '#AC9BEE']
}
export const finishOf = (finish?: string | null) => (finish && Object.prototype.hasOwnProperty.call(FINISHES, finish) ? FINISHES[finish as FilmFinish] : null)
