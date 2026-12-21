// What two people's answers to the same few films say, without a headline percentage: with three
// answers, the films themselves are more useful than a score. Used by the friend challenge and Compare.
export type Answer = 'love' | 'hate' | 'meh' | 'skip'
export type CompareFilm = { id: number; title: string }

export type ThreeCompare = {
  rows: { film: CompareFilm; a: Answer; b: Answer; same: boolean }[]
  /** A film both loved, if any. */
  bothLoved: CompareFilm | null
  /** A film where one loved it and the other didn't like it (or, failing that, any seen film they answered differently). */
  split: CompareFilm | null
  /** Something to watch next: neither has seen it, or one loved it and the other hasn't seen it. */
  nextWatch: { film: CompareFilm; forWhom: 'both' | 'a' | 'b' } | null
}

const seen = (x: Answer) => x !== 'skip'

/**
 * @param films  the films in the order shown
 * @param a      the first person's answers (the reader)
 * @param b      the other person's answers
 * Categories with no film stay null: nothing is invented to fill them.
 */
export function compareThree(films: CompareFilm[], a: Record<number, Answer>, b: Record<number, Answer>): ThreeCompare {
  const rows = films.filter((f) => a[f.id] && b[f.id]).map((film) => ({ film, a: a[film.id], b: b[film.id], same: a[film.id] === b[film.id] }))
  const bothLoved = rows.find((r) => r.a === 'love' && r.b === 'love')?.film ?? null
  const hardSplit = rows.find((r) => (r.a === 'love' && r.b === 'hate') || (r.a === 'hate' && r.b === 'love'))
  const softSplit = rows.find((r) => seen(r.a) && seen(r.b) && r.a !== r.b)
  const split = (hardSplit ?? softSplit)?.film ?? null
  const together = rows.find((r) => r.a === 'skip' && r.b === 'skip')
  const forA = rows.find((r) => r.b === 'love' && r.a === 'skip')
  const forB = rows.find((r) => r.a === 'love' && r.b === 'skip')
  const nextWatch = together
    ? { film: together.film, forWhom: 'both' as const }
    : forA
      ? { film: forA.film, forWhom: 'a' as const }
      : forB
        ? { film: forB.film, forWhom: 'b' as const }
        : null
  return { rows, bothLoved, split, nextWatch }
}
