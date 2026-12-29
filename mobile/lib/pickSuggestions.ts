// Films to choose from before typing, when picking a film you love or can't stand: first the films you rated that
// way (newest first), then a mix of well-known films, without the ones already in that list. Pure, for tests.
type Film = { id: number; title: string; year?: number | null; genres?: string[]; origin_language?: string | null; poster_url?: string | null }
type Rated = { rating: string; film: Film }

export const SUGGESTIONS = 20

export function pickSuggestions(kind: 'loved' | 'hated', rated: Rated[], starter: Film[], taken: number[]): Film[] {
  const want = kind === 'loved' ? 'love' : 'hate'
  const seen = new Set(taken)
  const out: Film[] = []
  for (const film of [...rated.filter((r) => r.rating === want).map((r) => r.film), ...starter]) {
    if (seen.has(film.id)) continue
    seen.add(film.id)
    out.push(film)
    if (out.length === SUGGESTIONS) break
  }
  return out
}
