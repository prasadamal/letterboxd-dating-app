import { secureStorage } from './session'
import type { Movie, Reaction } from './types'

// Answers given on the welcome page's "Swipe today's films", before there is an account. They stay on this
// phone (or browser) until the person signs in; Today then saves those of today's films they haven't
// answered yet, and forgets the rest. Yesterday's are never sent: the films changed at 00:00 UTC.
const KEY = 'twotickets_guest_answers'

export type GuestAnswer = { movieId: number; reaction: Reaction }
export type GuestAnswers = { day: string; answers: GuestAnswer[] }

const REACTIONS: Reaction[] = ['love', 'hate', 'meh', 'skip']

/** The UTC day the daily films belong to, 'YYYY-MM-DD'. */
export const utcDay = (now: Date = new Date()) => now.toISOString().slice(0, 10)

/** What was stored, or null when there's nothing usable (old shape, broken text). */
export function parseGuestAnswers(raw: string | null | undefined): GuestAnswers | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value.day !== 'string' || !Array.isArray(value.answers)) return null
    const answers = value.answers.filter(
      (a: unknown): a is GuestAnswer =>
        !!a && typeof a === 'object' && Number.isSafeInteger((a as GuestAnswer).movieId) && REACTIONS.includes((a as GuestAnswer).reaction)
    )
    return { day: value.day, answers }
  } catch {
    return null
  }
}

/** Adds an answer for today; a second answer for the same film replaces the first, and a new day starts afresh. */
export function withAnswer(saved: GuestAnswers | null, answer: GuestAnswer, day: string = utcDay()): GuestAnswers {
  const kept = saved && saved.day === day ? saved.answers.filter((a) => a.movieId !== answer.movieId) : []
  return { day, answers: [...kept, answer] }
}

/** Takes an answer back (Undo). */
export function withoutAnswer(saved: GuestAnswers | null, movieId: number): GuestAnswers | null {
  if (!saved) return null
  return { ...saved, answers: saved.answers.filter((a) => a.movieId !== movieId) }
}

/** The answers worth saving now: today's, for films the account still has to answer (never one it already gave). */
export function answersToSend(saved: GuestAnswers | null, pendingIds: readonly number[], day: string = utcDay()): GuestAnswer[] {
  if (!saved || saved.day !== day) return []
  const pending = new Set(pendingIds)
  return saved.answers.filter((a) => pending.has(a.movieId))
}

export async function readGuestAnswers(): Promise<GuestAnswers | null> {
  return parseGuestAnswers(await secureStorage.getItem(KEY).catch(() => null))
}

// One change at a time: each reads what is stored and writes it back, so two quick swipes would lose the first.
let changes: Promise<unknown> = Promise.resolve()
function change(next: (saved: GuestAnswers | null) => GuestAnswers | null): Promise<void> {
  const done = changes.then(async () => {
    const value = next(await readGuestAnswers())
    if (value?.answers.length) await secureStorage.setItem(KEY, JSON.stringify(value))
    else if (value) await secureStorage.removeItem(KEY)
  })
  changes = done.catch(() => undefined)
  return done
}

export const keepGuestAnswer = (answer: GuestAnswer): Promise<void> => change((saved) => withAnswer(saved, answer))

export const dropGuestAnswer = (movieId: number): Promise<void> => change((saved) => withoutAnswer(saved, movieId))

/** Films already answered on this phone before signing in, among those the account still has to answer. */
export const guestAnsweredIds = async (pendingIds: readonly number[]): Promise<number[]> =>
  answersToSend(await readGuestAnswers(), pendingIds).map((a) => a.movieId)

export const clearGuestAnswers = () => secureStorage.removeItem(KEY).catch(() => undefined)

// How many films are saved side by side after the first one: ten in a row took a quarter of a minute on a slow line.
const AT_ONCE = 3

// One send at a time: Today can load twice at once (pull to refresh, the new day), and both must not post.
let sending: Promise<number[]> | null = null

/**
 * Saves the answers given before sign-in with `post` and answers the ids it saved: the first alone (it starts
 * the day's streak), then a few side by side. A failure starts no more and keeps what isn't saved for the next
 * load; once everything worth sending is saved, or the answers are a day old, they are forgotten. Never throws.
 */
export function sendGuestAnswers(pendingIds: readonly number[], post: (movieId: number, reaction: Reaction) => Promise<unknown>): Promise<number[]> {
  if (sending) return sending
  sending = (async () => {
    const saved = await readGuestAnswers()
    if (!saved) return []
    const toSend = answersToSend(saved, pendingIds)
    const sent: number[] = []
    const waiting = [...toSend]
    let failed = false
    const work = async (most: number) => {
      for (let n = 0; n < most && !failed; n++) {
        const a = waiting.shift()
        if (!a) return
        try {
          await post(a.movieId, a.reaction)
          sent.push(a.movieId)
        } catch {
          failed = true
        }
      }
    }
    await work(1)
    await Promise.all(Array.from({ length: AT_ONCE }, () => work(toSend.length)))
    if (sent.length === toSend.length) await clearGuestAnswers()
    else await secureStorage.setItem(KEY, JSON.stringify({ day: saved.day, answers: toSend.filter((a) => !sent.includes(a.movieId)) })).catch(() => undefined)
    return sent
  })()
    .catch(() => [] as number[])
    .finally(() => {
      sending = null
    })
  return sending
}

/** How many of your opinions match most people's so far (films you haven't seen, or with too few votes, aren't counted). */
export function crowdMatch(films: Movie[], answers: Map<number, Reaction>): { agreed: number; compared: number } {
  let agreed = 0
  let compared = 0
  for (const film of films) {
    const answer = answers.get(film.id)
    const pct = film.community?.likedPercent
    if ((answer !== 'love' && answer !== 'hate') || pct == null || (film.community?.votes ?? 0) < 3 || pct === 50) continue
    compared++
    if ((answer === 'love') === pct > 50) agreed++
  }
  return { agreed, compared }
}

