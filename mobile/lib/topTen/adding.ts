// Adding a film by hand, step by step (components/topTen/AddFilm.tsx). Whatever the check says, the person can have the
// film they typed on their own list; only a checked one is shared with others.
import { findFilms, sameTitle } from './find'
import type { Own } from './keep'
import { FILMS_2026 } from './films2026'
import type { Found } from './shared'

type Elsewhere = NonNullable<Found['elsewhere']>
export type Adding =
  | { at: 'typing' }
  | { at: 'checking'; title: string }
  /** Not sure: the films it could be, or the year it is from. They choose one, or keep what they typed. */
  | { at: 'asking'; title: string; films: Own[]; elsewhere: Elsewhere | null }

/** The app's own film when it is one: each film has one number in the game. */
export const asOurs = (film: Own): Own => FILMS_2026.find((ours) => sameTitle(ours.title, film.title)) || film

/** What comes after the check: this film, a question, or the title as typed (`checked`: nobody knows a film of this year called that). */
export type Outcome = { add: Own } | { ask: Extract<Adding, { at: 'asking' }> } | { keep: string; checked: boolean }

export function outcome(title: string, found: Found, known: Own[]): Outcome {
  const theirs = found.films.map(asOurs)
  if (found.exact) return { add: theirs[0] }
  // The films already here may be the ones meant too: the server doesn't know all of them.
  const films = [...theirs, ...findFilms(known.filter((film) => film.id > 0), title)]
    .filter((film, i, all) => all.findIndex((other) => sameTitle(other.title, film.title)) === i)
    .slice(0, 4)
  if (films.length || found.elsewhere) return { ask: { at: 'asking', title, films, elsewhere: found.elsewhere } }
  return { keep: title, checked: found.checked }
}
