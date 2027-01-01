// The films other people added to "My top 10 of 2026". The app has some 150 films of its own (films2026.ts); a film
// somebody adds by hand is looked up by the server, and when it is a film of 2026 it is there for the next person, under
// its proper title (server/services/yearListService.js). The game itself never waits for this: without a server it is
// played with the app's own films. The requests carry no account, and only a title that somebody asked to add.
import { API_BASE, API_CONFIGURED, timedFetch } from '../api'
import { FILMS_2026, type Cinema, type TopFilm } from './films2026'
import { sameTitle } from './find'

/** `added`: by people, so it is shown to everyone. The others are known to the server and found by typing. */
export type SharedFilm = TopFilm & { added: boolean }
/** What came of looking up a title. `checked`: false when nobody could say. */
export type Found = { films: SharedFilm[]; exact: boolean; elsewhere: { title: string; year: number } | null; checked: boolean }

const CINEMAS: Cinema[] = ['hollywood', 'horror', 'family', 'hindi', 'malayalam', 'tamil', 'telugu', 'kannada', 'east-asia', 'festival']
// The server numbers its films in its own way: in the game its films start here, so that no two films share a number.
const FROM = 1_000_000_000
const PATH = '/public/top10/2026'
/** A film nobody has looked up before takes the server a few seconds. Longer than this, nobody waits. */
const PATIENCE_MS = 12_000

export const isShared = (id: number) => id > FROM
export const gameId = (serverId: number) => FROM + serverId
export const serverId = (id: number) => id - FROM

/** What the server sent, as films of the game; anything that isn't one is left out. */
export function asShared(rows: unknown): SharedFilm[] {
  if (!Array.isArray(rows)) return []
  return rows
    .filter((row) => Number.isInteger(row?.id) && row.id > 0 && typeof row.title === 'string' && row.title.trim() && CINEMAS.includes(row.cinema))
    .map((row) => ({ id: gameId(row.id), title: row.title.trim(), cinema: row.cinema, language: typeof row.language === 'string' ? row.language : '', fame: Math.max(1, Math.min(50, Number(row.fame) || 10)), added: row.added === true }))
}

async function ask<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!API_CONFIGURED) throw new Error('no server')
  const res = await timedFetch(`${API_BASE}${PATH}${path}`, { ...options, headers: { 'Content-Type': 'application/json' } }, PATIENCE_MS)
  if (!res.ok) throw new Error(`answered ${res.status}`)
  return (await res.json()) as T
}

/** The films of the year the server knows and the app doesn't, the ones people added most first. None without an answer. */
export async function sharedFilms(): Promise<SharedFilm[]> {
  try {
    return asShared((await ask<{ films?: unknown }>('')).films).filter((film) => !FILMS_2026.some((ours) => sameTitle(ours.title, film.title)))
  } catch {
    return []
  }
}

/** Looks a typed title up: is there such a film, of this year, and how is it spelled? Never throws. */
export async function lookUp(title: string): Promise<Found> {
  try {
    const said = await ask<Partial<Found>>(`/find?q=${encodeURIComponent(title)}`)
    const films = asShared(said.films)
    const other = said.elsewhere
    return {
      films,
      exact: said.exact === true && films.length > 0,
      elsewhere: other && typeof other.title === 'string' && Number.isInteger(other.year) ? { title: other.title, year: other.year } : null,
      checked: said.checked === true
    }
  } catch {
    return { films: [], exact: false, elsewhere: null, checked: false }
  }
}

/** Tells the server that somebody added this film: from now on everybody is shown it. True once it knows. */
export async function shareFilm(id: number): Promise<boolean> {
  if (!isShared(id)) return false
  try {
    await ask('/films', { method: 'POST', body: JSON.stringify({ id: serverId(id) }) })
    return true
  } catch {
    return false
  }
}
