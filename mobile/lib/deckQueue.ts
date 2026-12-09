// The daily deck removes a film the moment it's swiped, before the server has saved the rating.
// When the parent's film list updates (after any save), films still being saved must stay out of the
// deck, or a fast second swipe can bring the first film back. Failed saves return to the front.
export type DeckFilm = { id: number | string }

export function visibleQueue<T extends DeckFilm>(movies: T[], inFlight: ReadonlySet<T['id']>): T[] {
  return movies.filter((m) => !inFlight.has(m.id))
}

export function restoreFailed<T extends DeckFilm>(queue: T[], film: T): T[] {
  return [film, ...queue.filter((m) => m.id !== film.id)]
}

export type Answer = 'love' | 'hate' | 'meh' | 'skip'

/**
 * How Undo takes an answer back on the server. `previous` is what the server said the answer replaced:
 * null (nothing) removes the answer, an older answer is sent again, and undefined (the server didn't say)
 * changes nothing there: the film just comes back to be answered again, which replaces the saved answer.
 * `restoreWatchlist`: the film was on the watchlist and this answer took it off (any answer but "not seen"
 * does), while the state Undo returns to would have kept it there.
 */
export function undoPlan(
  movieId: number,
  answer: Answer,
  previous: Answer | null | undefined,
  wasSaved: boolean
): { request: { path: string; method: 'DELETE' | 'POST'; body?: { reaction: Answer } } | null; restoreWatchlist: boolean } {
  const path = `/movies/${movieId}/rate`
  const request =
    previous === undefined ? null : previous === null ? { path, method: 'DELETE' as const } : { path, method: 'POST' as const, body: { reaction: previous } }
  const restoreWatchlist = request !== null && wasSaved && answer !== 'skip' && (previous === null || previous === 'skip')
  return { request, restoreWatchlist }
}
