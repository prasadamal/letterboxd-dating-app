// Films that aren't out yet: found and saved like any other, but not rated, logged, picked, ranked or suggested.
// What we know of their dates is in data/upcomingFilms.js; for films found on Wikidata it is in the database table
// upcoming_films. Any other film is out, unless its year hasn't begun.
import { supabase } from '../supabaseClient.js'
import { selectAll } from '../lib/paging.js'
import { LOOKED_ON, upcomingFilms } from '../data/upcomingFilms.js'
import { AppError } from '../middleware/errors.js'
import { isOut, laterDate, latestYear } from '../lib/films/releaseDate.js'

const TTL_MS = 5 * 60_000
const ours = new Map(upcomingFilms.map((film) => [film.id, film.out_on]))

let cached = null
let pending = null

async function read() {
  // Without the table (or an answer), our own dates still hold.
  const rows = await selectAll(() => supabase.from('upcoming_films').select('movie_id, out_on').order('movie_id')).catch(() => [])
  const dates = new Map(ours)
  for (const { movie_id: id, out_on: on } of rows) dates.set(id, ours.has(id) ? laterDate(ours.get(id), on, LOOKED_ON) : on)
  cached = { dates, readAt: Date.now() }
  return dates
}

async function releaseDates() {
  if (cached && Date.now() - cached.readAt < TTL_MS) return cached.dates
  pending ||= read().finally(() => {
    pending = null
  })
  return pending
}

/** For tests, and after a film was stored: the next call reads the table again. */
export function forgetReleaseDates() {
  cached = null
}

/** A test of a film (its id and year): `{ on }` while it isn't out yet (null inside: no date known), or null. */
export async function comingFilms() {
  const dates = await releaseDates()
  const now = Date.now()
  return (film) => {
    const on = dates.has(film.id) ? dates.get(film.id) : film.year > latestYear(now) ? String(film.year) : undefined
    return on === undefined || isOut(on, now) ? null : { on: on ?? null }
  }
}

/** Refuses an answer about a film that isn't out yet. `films`: rows with id, title and year. */
export async function assertOut(films) {
  // Nearly every film is older than this, and needs no look at the dates.
  const recent = films.filter((film) => (film.year || 0) >= latestYear() - 1)
  if (!recent.length) return
  const coming = await comingFilms()
  const film = recent.find(coming)
  if (film) throw new AppError(`${film.title} isn’t out yet. Save it with the bookmark and rate it once you’ve seen it.`, 409, 'FILM_NOT_OUT')
}

/**
 * Keeps the dates of films just found on Wikidata (`found`: [{ id, year, out_on }]): of those not out yet, and of those
 * we thought weren't, so they are out from their day on. Searching goes on without it.
 */
export async function rememberReleaseDates(found) {
  const coming = await comingFilms()
  const rows = found.filter((film) => film.out_on && (!isOut(film.out_on) || coming(film))).map((film) => ({ movie_id: film.id, out_on: film.out_on }))
  if (!rows.length) return
  const { error } = await supabase.from('upcoming_films').upsert(rows, { onConflict: 'movie_id' })
  if (!error) forgetReleaseDates()
}
