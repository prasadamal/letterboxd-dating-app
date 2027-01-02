// What the owner set for films by hand in the admin app (database table film_edits), at hand for everything that shows a
// film. The film's own row already has it, put there by the database; here it is for what goes beside the row: the facts in
// our files, which are kept by title and year, the chosen poster, and the films nobody is shown any more.
//
// services/filmEditsService.js reads the table and hands it over.
let edits = new Map()

/** `rows`: as the table has them. */
export function useFilmEdits(rows) {
  edits = new Map((rows || []).map((row) => [row.movie_id, row]))
}

/** The owner's word about a film: { fields, first, poster, poster_version, hidden }, or undefined. */
export const editOf = (film) => (edits.size ? edits.get(film?.id) : undefined)
export const isHidden = (film) => Boolean(editOf(film)?.hidden)
/** Ids of the films with something set by hand. */
export const editedIds = () => [...edits.keys()]

/** What our files keep a film's facts under: the title and year it had before anybody changed them here. */
export function factsKey(film) {
  const first = editOf(film)?.first
  return first?.title ? `${first.title}|${first.year}` : `${film?.title}|${film?.year}`
}

/** A film from our files (not from the database) with the owner's title, year, genres and language. */
export function asEdited(film) {
  const fields = editOf(film)?.fields
  if (!fields) return film
  return {
    ...film,
    ...(fields.title ? { title: fields.title } : {}),
    ...(fields.year ? { year: fields.year } : {}),
    ...(fields.genres ? { genres: fields.genres } : {}),
    ...(fields.language ? { origin_language: fields.language } : {})
  }
}
