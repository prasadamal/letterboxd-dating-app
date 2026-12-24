// The game in progress, kept on this device (browser only): a phone that reloads the page in the middle of
// twenty taps shouldn't cost anyone the twenty taps. Private browsing just doesn't remember it.
import type { TopFilm } from './films2026'
import type { Game } from './game'

const KEY = 'twotickets_top10_2026'
export type Own = { id: number; title: string }
export type Kept = { game: Game; own: Own[]; name: string; code: string }

export function keepGame(kept: Kept) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(kept))
  } catch {
    // Not remembered; nothing else changes.
  }
}

export function forgetGame() {
  try {
    globalThis.localStorage?.removeItem(KEY)
  } catch {
    // Nothing was kept.
  }
}

/** The kept game, if every film in it still exists. A link from a friend starts its own game. */
export function keptGame(films: TopFilm[], code: string): Kept | null {
  try {
    const kept = JSON.parse(globalThis.localStorage?.getItem(KEY) || 'null') as Kept | null
    if (!kept || kept.code !== code || !Array.isArray(kept.own) || !['choose', 'rank', 'done'].includes(kept.game?.phase)) return null
    const real = new Set([...films, ...kept.own].map((f) => f.id))
    const { picked, shown, top, answers, pair } = kept.game
    if (![...picked, ...shown, ...top, ...answers.flat(), ...(pair || [])].every((id) => real.has(id))) return null
    return kept
  } catch {
    return null
  }
}
