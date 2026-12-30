import { secureStorage } from './session'
import { EMPTY_TOP_FOUR, TOP_FOUR_MAX, type PickKind, type TopFour } from './topFour'
import type { TopFilm } from './types'

// Set when a new account is created at sign-up and cleared when its top four are saved, so an app closed
// in between comes back to the top four (app/index.tsx) instead of skipping it.
const KEY = 'twotickets_top_four_pending'
// The films picked so far, for that account only. Without them someone who closed the app after four picks was asked
// for the same four again.
const PICKS_KEY = 'twotickets_top_four_picks'

export const markTopFourPending = (userId: string) => secureStorage.setItem(KEY, userId)
export async function topFourPendingFor(userId: string) {
  return (await secureStorage.getItem(KEY)) === userId
}

const text = (v: unknown) => (typeof v === 'string' ? v : null)

/** The picks kept for this account; empty when there are none, or what is stored can't be used. */
export function parseKeptPicks(raw: string | null | undefined, userId: string): TopFour {
  try {
    const value = JSON.parse(raw || 'null')
    if (!value || value.userId !== userId) return EMPTY_TOP_FOUR
    const seen = new Set<number>()
    const films = (kind: PickKind): TopFilm[] =>
      (Array.isArray(value[kind]) ? value[kind] : [])
        .filter((f: TopFilm | null) => f && Number.isSafeInteger(f.id) && text(f.title) && !seen.has(f.id) && seen.add(f.id))
        .slice(0, TOP_FOUR_MAX[kind])
        .map((f: TopFilm) => ({ id: f.id, title: f.title, year: Number.isInteger(f.year) ? f.year : null, genres: [], origin_language: text(f.origin_language), poster_url: text(f.poster_url) }))
    return { loved: films('loved'), hated: films('hated') }
  } catch {
    return EMPTY_TOP_FOUR
  }
}

// One change at a time, so a quick second pick or the final clean-up is never overtaken by an older write.
let changes: Promise<unknown> = Promise.resolve()
function inTurn(work: () => Promise<unknown>): Promise<void> {
  const done = changes.then(work).then(() => undefined)
  changes = done.catch(() => undefined)
  return done
}

const small = ({ id, title, year, origin_language, poster_url }: TopFilm) => ({ id, title, year, origin_language, poster_url })

/** Keeps the picks on this phone until they are saved to the account. */
export const keepPicks = (userId: string, picks: TopFour): Promise<void> =>
  inTurn(() =>
    picks.loved.length + picks.hated.length
      ? secureStorage.setItem(PICKS_KEY, JSON.stringify({ userId, loved: picks.loved.map(small), hated: picks.hated.map(small) }))
      : secureStorage.removeItem(PICKS_KEY)
  )

export async function keptPicks(userId: string): Promise<TopFour> {
  await changes
  return parseKeptPicks(await secureStorage.getItem(PICKS_KEY).catch(() => null), userId)
}

/** The four are saved: nothing is waiting any more. */
export const clearTopFourPending = (): Promise<void> =>
  inTurn(async () => {
    await secureStorage.removeItem(KEY)
    await secureStorage.removeItem(PICKS_KEY)
  })
