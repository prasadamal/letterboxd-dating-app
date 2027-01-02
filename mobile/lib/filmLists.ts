import type { TopFilm } from './types'
import type { Upcoming } from './outDate'

// Lists of films that people make themselves ("Most awaited of 2027"), as the server sends them (server/services/filmListsService.js),
// and the small steps of making one. Pure, for tests.

/** `justOut`: on one's own list, a film that came out in the last two weeks. */
export type ListFilm = TopFilm & { upcoming?: Upcoming; justOut?: boolean }
/** A list in the row on the People page. `by`: a friend's first name, null on one's own. `films`: its first three. */
export type ListCard = { code: string; title: string; by: string | null; count: number; films: TopFilm[] }
export type ListsAnswer = { mine: ListCard[]; friends: ListCard[] }
/** `ownerId` is there for somebody who is signed in and looks at another member's list: whom a report is about. */
export type FilmList = { code: string; url: string; title: string; by: string; mine: boolean; ownerId?: string; films: ListFilm[] }

/** As the server has them. */
export const LIST_FILMS = 20
export const LIST_TITLE = 60

export const filmsCount = (count: number) => `${count} ${count === 1 ? 'film' : 'films'}`
/** "You · 6 films", "Nila · 1 film". */
export const cardLine = (card: ListCard) => `${card.by ?? 'You'} · ${filmsCount(card.count)}`

/** The film at the end of the list; the same list when it is on it already, or full. */
export function addFilm<T extends { id: number }>(films: T[], film: T): T[] {
  return films.length >= LIST_FILMS || films.some((one) => one.id === film.id) ? films : [...films, film]
}

/** One place earlier (-1) or later (1); the same list at either end. */
export function moveFilm<T extends { id: number }>(films: T[], id: number, by: -1 | 1): T[] {
  const from = films.findIndex((film) => film.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= films.length) return films
  const next = [...films]
  next[from] = films[to]
  next[to] = films[from]
  return next
}

/** What goes with the picture, or in its place where pictures can't be shared. */
export const listShareText = (list: Pick<FilmList, 'title' | 'url'>) => `“${list.title}”, my film list on TwoTickets 🎬 ${list.url}`

/** "It’s number 3 on your list." for each film that just came out. */
export const justOutLines = (films: ListFilm[]) => films.flatMap((film, i) => (film.justOut ? [{ id: film.id, title: `${film.title} is out`, line: `It’s number ${i + 1} on your list.` }] : []))

const POSTER = 1.5
/**
 * The biggest posters (2:3) with which `count` films fill a place of this size, `gap` apart, with `below` free under each for
 * its number. For the picture to share, which has one size however long the list is.
 */
export function wallOf(count: number, width: number, height: number, gap: number, below: number): { columns: number; poster: number } {
  let best = { columns: 1, poster: 0 }
  for (let columns = 1; columns <= Math.max(1, count); columns += 1) {
    const rows = Math.ceil(count / columns)
    const poster = Math.floor(Math.min((width - gap * (columns - 1)) / columns, (height / rows - below) / POSTER))
    if (poster > best.poster) best = { columns, poster }
  }
  return best
}

// The list that was just saved, as the server answered: handed to its page, which then shows the change at once and needn't ask
// for it again. Taken once, so that a later visit asks the server.
let justSaved: FilmList | null = null
export const handOver = (list: FilmList) => {
  justSaved = list
}
export function takeOver(code: string): FilmList | null {
  const list = justSaved?.code === code ? justSaved : null
  justSaved = null
  return list
}
