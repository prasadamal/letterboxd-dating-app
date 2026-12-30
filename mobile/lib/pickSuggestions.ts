// Films to choose from before typing, when picking a film you love or can't stand: first the ones you gave the most (or
// the fewest) stars in your diary, then the films you rated that way (newest first), then a mix of well-known films,
// without the ones already picked. Pure, for tests.
type Film = { id: number; title: string; year?: number | null; genres?: string[]; origin_language?: string | null; poster_url?: string | null }
type Rated = { rating: string; film: Film }
type Starred = { stars: number | null; film: Film }

// Stars are halves, 1 to 10. The same line as a Letterboxd import: 3.5 and up is liked, 2 and under is not.
const LIKED = 7
const DISLIKED = 4

export const SUGGESTIONS = 20

export function pickSuggestions(kind: 'loved' | 'hated', diary: Starred[], rated: Rated[], starter: Film[], taken: number[]): Film[] {
  const want = kind === 'loved' ? 'love' : 'hate'
  // Sorting keeps the diary's own order (newest first) among films with the same stars.
  const starred = diary
    .flatMap(({ stars, film }) => (stars === null || (kind === 'loved' ? stars < LIKED : stars > DISLIKED) ? [] : [{ stars, film }]))
    .sort((a, b) => (kind === 'loved' ? b.stars - a.stars : a.stars - b.stars))
  const seen = new Set(taken)
  const out: Film[] = []
  for (const film of [...starred.map((e) => e.film), ...rated.filter((r) => r.rating === want).map((r) => r.film), ...starter]) {
    if (seen.has(film.id)) continue
    seen.add(film.id)
    out.push(film)
    if (out.length === SUGGESTIONS) break
  }
  return out
}
