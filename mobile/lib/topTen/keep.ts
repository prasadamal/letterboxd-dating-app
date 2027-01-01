// The game in progress, kept on the device (box.ts on a phone, box.web.ts in a browser): a page that reloads, or an app
// that Android closes, in the middle of twenty taps shouldn't cost anyone the twenty taps. Where nothing can be kept
// (private browsing, a full phone) it lasts while the app is open.
import { box } from './box'
import type { TopFilm } from './films2026'
import type { Game } from './game'

const KEY = 'twotickets_top10_2026'
let inApp: string | null = null
/** A film that isn't one of the app's own: typed by the player (a number below zero), or shared by others (shared.ts), kept whole. */
export type Own = { id: number; title: string } & Partial<TopFilm>
/** What the picture looks like: a cinema's letter board, a stack of tickets, or one big film over a quiet list. */
export type Look = 'board' | 'tickets' | 'minimal'
/**
 * `look` is missing in games kept before there was a choice: those have the letter board. `added`: the films this person
 * added by hand, which are theirs to change; before it was kept, those typed for themselves only.
 */
export type Kept = { game: Game; own: Own[]; name: string; code: string; look?: Look; added?: number[] }
export const addedIn = (kept: Kept | null): number[] => (!kept ? [] : Array.isArray(kept.added) ? kept.added : kept.own.filter((film) => film.id < 0).map((film) => film.id))

export function keepGame(kept: Kept) {
  const text = JSON.stringify(kept)
  inApp = text
  try {
    const place = box()
    place?.setItem(KEY, text)
    if (place) inApp = null
  } catch {
    // Not remembered; nothing else changes.
  }
}

export function forgetGame() {
  inApp = null
  try {
    box()?.removeItem(KEY)
  } catch {
    // Nothing was kept.
  }
}

/** The kept game, if every film in it still exists. A link from a friend starts its own game. */
export function keptGame(films: TopFilm[], code: string): Kept | null {
  try {
    const kept = JSON.parse(inApp || box()?.getItem(KEY) || 'null') as Kept | null
    if (!kept || kept.code !== code || !Array.isArray(kept.own) || !['choose', 'rank', 'done'].includes(kept.game?.phase)) return null
    const real = new Set([...films, ...kept.own].map((f) => f.id))
    const { picked, shown, top, answers, pair } = kept.game
    if (![...picked, ...shown, ...top, ...answers.flat(), ...(pair || [])].every((id) => real.has(id))) return null
    return kept
  } catch {
    return null
  }
}
