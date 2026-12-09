// The films a Letterboxd import found in TwoTickets, as the server returned them, and the pure helpers the
// "Your imported films" screen uses: filters, labels and the one change a long-press can make to a row.

// love: liked it · hate: didn't · meh: seen it, so-so · skip: haven't seen it (older imports used it for 2½–3★)
export type Answer = 'love' | 'hate' | 'meh' | 'skip'

export type ImportedFilm = {
  id: number
  title: string
  year: number | null
  poster_url?: string | null
  /** The answer in TwoTickets now: what the member had before the import wins. */
  answer: Answer | null
  /** Letterboxd stars, 1 to 10 (half stars). */
  stars: number | null
  liked: boolean
  watchedOn: string | null
  onWatchlist: boolean
  added: { answer: boolean; diary: number; watchlist: boolean }
}

export type ImportResult = {
  rated: number
  liked: number
  disliked: number
  logged: number
  watchlisted: number
  diaryFull: boolean
  watchlistFull: boolean
  notFoundCount: number
  notFound: string[]
  /** Older servers do not send the list. */
  films?: ImportedFilm[]
}

/** The last import, kept on the phone for the account that ran it. */
export type SavedImport = { owner: string; savedAt: string; films: ImportedFilm[] }

export type FilmFilter = 'all' | 'love' | 'hate' | 'meh' | 'skip' | 'none' | 'new'

export const FILTERS: { key: FilmFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'love', label: 'Liked it' },
  { key: 'hate', label: 'Didn’t like' },
  { key: 'meh', label: 'So-so' },
  { key: 'skip', label: 'Not seen' },
  { key: 'none', label: 'Not rated' },
  { key: 'new', label: 'New here' }
]

/** The answers the overlay offers: every imported film was watched, so "haven't seen it" isn't one. */
export const ANSWERS: { key: Answer; label: string }[] = [
  { key: 'love', label: 'Liked it' },
  { key: 'meh', label: 'So-so' },
  { key: 'hate', label: 'Didn’t like' }
]

const LABELS: Record<Answer, string> = { love: 'Liked it', meh: 'So-so', hate: 'Didn’t like', skip: 'Not seen' }

export function answerLabel(answer: Answer | null) {
  return answer ? LABELS[answer] : 'Not rated'
}

/** 7 → "★★★½" (Letterboxd half stars). */
export function starsText(stars: number | null) {
  if (!stars || stars < 1 || stars > 10) return ''
  return '★'.repeat(Math.floor(stars / 2)) + (stars % 2 ? '½' : '')
}

/** Anything this import added: a new answer, diary days or a watchlist film. */
export function isNew(film: ImportedFilm) {
  return film.added.answer || film.added.diary > 0 || film.added.watchlist
}

export function matchesFilter(film: ImportedFilm, filter: FilmFilter) {
  if (filter === 'all') return true
  if (filter === 'new') return isNew(film)
  if (filter === 'none') return film.answer === null
  return film.answer === filter
}

export function filterCounts(films: ImportedFilm[]): Record<FilmFilter, number> {
  const counts: Record<FilmFilter, number> = { all: 0, love: 0, hate: 0, meh: 0, skip: 0, none: 0, new: 0 }
  for (const film of films) for (const { key } of FILTERS) if (matchesFilter(film, key)) counts[key]++
  return counts
}

/** The row after a new answer saved. Any answer but "haven't seen it" means seen: the server took it off the watchlist. */
export function withAnswer(films: ImportedFilm[], id: number, answer: Answer): ImportedFilm[] {
  return films.map((f) => (f.id === id ? { ...f, answer, onWatchlist: answer === 'skip' ? f.onWatchlist : false } : f))
}

export function withWatchlist(films: ImportedFilm[], id: number, onWatchlist: boolean): ImportedFilm[] {
  return films.map((f) => (f.id === id ? { ...f, onWatchlist } : f))
}

/** A saved import is only ever shown to the account that ran it; anything malformed reads as nothing. */
export function readSaved(raw: unknown, owner: string | null | undefined): SavedImport | null {
  if (!owner || !raw || typeof raw !== 'object') return null
  const saved = raw as Partial<SavedImport>
  if (saved.owner !== owner || !Array.isArray(saved.films) || typeof saved.savedAt !== 'string') return null
  const films = saved.films.filter((f) => f && Number.isInteger(f.id) && typeof f.title === 'string' && f.added && typeof f.added === 'object')
  return { owner, savedAt: saved.savedAt, films }
}
