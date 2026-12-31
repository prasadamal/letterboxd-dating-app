import type { Stamp, StampGroup, StampTier } from './types'

// Film stamps in the app: the server works them out (server/lib/filmStamps.js); this is how they read. Pure, so it
// is tested on its own (tests/filmStamps.test.cjs).

export const TIER_COLORS: Record<StampTier, string> = { bronze: '#D39A6A', silver: '#CFC9DC', gold: '#FFC857' }
export const TIER_NAMES: Record<StampTier, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' }

export const GROUP_TITLES: Record<StampGroup, string> = {
  cinemas: 'Cinemas',
  directors: 'Directors',
  eras: 'Decades',
  genres: 'Genres',
  habits: 'Habits'
}
const GROUP_ORDER: StampGroup[] = ['cinemas', 'directors', 'eras', 'genres', 'habits']

/** Stamps in the book's order: by group, held ones first within it. */
export function stampGroups(stamps: Stamp[]): { group: StampGroup; title: string; stamps: Stamp[] }[] {
  return GROUP_ORDER.map((group) => ({
    group,
    title: GROUP_TITLES[group],
    stamps: stamps.filter((s) => s.group === group).sort((a, b) => Number(Boolean(b.tier)) - Number(Boolean(a.tier)))
  })).filter((g) => g.stamps.length)
}

/** "Korean Silver", or the name alone while locked. */
export const stampTitle = (s: { name: string; tier: StampTier | null }) => (s.tier ? `${s.name} ${TIER_NAMES[s.tier]}` : s.name)

/** How far along the way to the next tier, in percent; 100 at gold. */
export function stampProgress(s: Stamp): number {
  if (!s.next) return 100
  const way = s.next.at - s.at
  return way > 0 ? Math.max(0, Math.min(100, ((s.count - s.at) / way) * 100)) : 0
}

const UNIT: Partial<Record<string, [string, string]>> = {
  languages: ['language', 'languages'],
  decades: ['decade', 'decades'],
  genres: ['genre', 'genres'],
  streak: ['day', 'days']
}

/** What counts, in words: "Korean films", "films by Christopher Nolan", "languages". */
function what(s: Stamp, n: number): string {
  const unit = UNIT[s.key]
  if (unit) return unit[n === 1 ? 0 : 1]
  const films = n === 1 ? 'film' : 'films'
  if (s.key.startsWith('cinema:')) return `${s.name} ${films}`
  if (s.key.startsWith('director:')) return `${films} by ${s.name}`
  if (s.key.startsWith('genre:')) return `${s.name.toLowerCase()} ${films}`
  if (s.key === 'classics') return `${films} from before 1970`
  if (s.key === 'gems') return `hidden ${n === 1 ? 'gem' : 'gems'}`
  return films
}

/**
 * "1 more Korean film for Silver", or what to say at gold. A stamp whose films say its name already doesn't say it twice: the
 * line on Today has room for about 40 letters.
 */
export function stampNextLine(s: Stamp): string {
  if (!s.next) return `${TIER_NAMES.gold}: the top of this stamp`
  const left = s.next.left
  const tier = TIER_NAMES[s.next.tier]
  if (s.key.startsWith('director:')) return `${left} more ${s.name} ${left === 1 ? 'film' : 'films'} for ${tier}`
  if (s.key.startsWith('cinema:') || s.key.startsWith('genre:')) return `${left} more ${what(s, left)} for ${tier}`
  return `${left} more ${what(s, left)} for ${s.name} ${tier}`
}

/** The line above Today's films: the stamp a film or two away, or the one that was just earned. */
export type StampLine = { stamp: Stamp; earned: StampTier | null }

/** What GET /users/next-stamp answers: the closest stamp, and which ones are a film or two away. */
export type NextStamp = { stamp: Stamp | null; near?: { key: string; tier: StampTier }[] }

/**
 * What the line says after an answer (or Undo). A stamp that was one film away and isn't on its way to that tier any more is
 * earned, and says so until the next answer. The line itself stays while the films are on screen, so the poster keeps its size.
 */
export function stampLineAfter(line: StampLine, now: NextStamp): StampLine {
  const { stamp, earned } = line
  const onItsWay = !now.near || now.near.some((s) => s.key === stamp.key && s.tier === stamp.next?.tier)
  if (!earned && stamp.next?.left === 1 && !onItsWay) return { stamp, earned: stamp.next.tier }
  // Taken back: it is on its way again.
  if (now.stamp) return { stamp: now.stamp, earned: null }
  return line
}

/** "24 Korean films" */
export const stampCount = (s: Stamp) => `${s.count} ${what(s, s.count)}`

/** Whether rating this film as seen moves this stamp, as far as the app can tell from the film alone. */
export function countsFor(s: Stamp, film: { origin_language?: string | null; genres?: string[] | null; year?: number | null }): boolean {
  if (s.key.startsWith('cinema:')) return film.origin_language === s.name
  if (s.key.startsWith('genre:')) return Boolean(film.genres?.includes(s.name))
  if (s.key === 'languages') return Boolean(film.origin_language && film.origin_language !== 'English')
  if (s.key === 'classics') return Number(film.year) < 1970
  // Directors, hidden gems and new decades or genres: only the server knows, so it is asked.
  return s.key !== 'streak'
}
