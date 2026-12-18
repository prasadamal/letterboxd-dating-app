import type { TopFilm } from './types'

// The top four chosen at sign-up: two films you love and two you can't stand. Pure, so the picker's
// rules are tested on their own (tests/topFour.test.cjs).
export type PickKind = 'loved' | 'hated'
export type TopFour = { loved: TopFilm[]; hated: TopFilm[] }
export const TOP_FOUR_MAX: Record<PickKind, number> = { loved: 2, hated: 2 }
export const EMPTY_TOP_FOUR: TopFour = { loved: [], hated: [] }

export type PickResult = 'added' | 'removed' | 'moved' | 'full'

/**
 * Tapping a film while choosing `kind`: adds it; taps it again to take it out; a film already in the other
 * list moves across (one film can't be both). A full list says 'full' and changes nothing.
 */
export function togglePick(picks: TopFour, kind: PickKind, film: TopFilm): { picks: TopFour; result: PickResult } {
  const other: PickKind = kind === 'loved' ? 'hated' : 'loved'
  if (picks[kind].some((f) => f.id === film.id)) {
    return { picks: { ...picks, [kind]: picks[kind].filter((f) => f.id !== film.id) }, result: 'removed' }
  }
  if (picks[kind].length >= TOP_FOUR_MAX[kind]) return { picks, result: 'full' }
  const wasOther = picks[other].some((f) => f.id === film.id)
  return {
    picks: { ...picks, [kind]: [...picks[kind], film], [other]: picks[other].filter((f) => f.id !== film.id) } as TopFour,
    result: wasOther ? 'moved' : 'added'
  }
}

export function removePick(picks: TopFour, kind: PickKind, index: number): TopFour {
  return { ...picks, [kind]: picks[kind].filter((_, i) => i !== index) }
}

/** Which list the next tap fills: loved until it has two, then can't-stand; null when all four are in. */
export function nextKind(picks: TopFour): PickKind | null {
  if (picks.loved.length < TOP_FOUR_MAX.loved) return 'loved'
  if (picks.hated.length < TOP_FOUR_MAX.hated) return 'hated'
  return null
}

export const topFourComplete = (picks: TopFour) => nextKind(picks) === null

/** Where a film sits: 'loved', 'hated' or null. */
export function pickedAs(picks: TopFour, id: number): PickKind | null {
  if (picks.loved.some((f) => f.id === id)) return 'loved'
  if (picks.hated.some((f) => f.id === id)) return 'hated'
  return null
}

/** What the save sends: ids in order (the first loved film is the one loved most). */
export const topFourBody = (picks: TopFour) => ({ loved: picks.loved.map((f) => f.id), hated: picks.hated.map((f) => f.id) })

/** A member needs the top-four step when their account has no picks at all. */
export const needsTopFour = (user: { topFilms?: TopFilm[] | null; hatedFilms?: TopFilm[] | null } | null | undefined) =>
  Boolean(user) && !(user?.topFilms?.length || 0) && !(user?.hatedFilms?.length || 0)

/** The question the one-film-per-screen picker asks next, or null once all four are in. */
export function nextQuestion(picks: TopFour): { kind: PickKind; title: string; step: number } | null {
  const kind = nextKind(picks)
  if (!kind) return null
  const first = picks[kind].length === 0
  const title = kind === 'loved' ? (first ? 'A film you love' : 'Another film you love') : first ? 'A film you can’t stand' : 'Another film you can’t stand'
  return { kind, title, step: picks.loved.length + picks.hated.length + 1 }
}

/** Back on a question takes out the last film picked (can't-stand ones were picked after the loved ones). */
export function undoLast(picks: TopFour): TopFour {
  if (picks.hated.length) return { ...picks, hated: picks.hated.slice(0, -1) }
  if (picks.loved.length) return { ...picks, loved: picks.loved.slice(0, -1) }
  return picks
}
