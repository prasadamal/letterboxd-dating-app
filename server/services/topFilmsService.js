import { supabase } from '../supabaseClient.js'
import { AppError } from '../middleware/errors.js'
import { canonicalGenres } from '../lib/genres.js'
import { posterUrl } from '../lib/films/filmFeatures.js'
import { selectAllIn } from '../lib/paging.js'
import { assertOut } from './comingService.js'
import { filmRowsById } from './filmCatalogueService.js'

// "Your picks": the two films a member loves most and the two they can't stand. Matching leads with
// them (lib/tasteMatch.js): sharing a film you love is a strong sign, and so is sharing one you hate.
// Loved picks live in top_movie_ids (first = the one loved most, also stored as favorite_movie_id,
// which icebreakers and older app versions use); hated picks in hated_movie_ids.
export const MAX_LOVED_PICKS = 2
export const MAX_HATED_PICKS = 2
// Older app versions still send a Top Four/Five; the first two are kept as loved picks.
export const MAX_LEGACY_TOP = 5

const cleanIds = (value) => (Array.isArray(value) ? [...new Set(value.filter((id) => Number.isInteger(id) && id > 0))] : [])

// The loved picks a row stands for. Rows saved before the top list existed only have a favourite.
export function topIdsOf(row) {
  const ids = cleanIds(row?.top_movie_ids)
  if (ids.length) return ids.slice(0, MAX_LOVED_PICKS)
  return Number.isInteger(row?.favorite_movie_id) && row.favorite_movie_id > 0 ? [row.favorite_movie_id] : []
}

// The hated picks a row stands for (never a film that is also a loved pick).
export function hatedIdsOf(row) {
  const loved = new Set(topIdsOf(row))
  return cleanIds(row?.hated_movie_ids)
    .filter((id) => !loved.has(id))
    .slice(0, MAX_HATED_PICKS)
}

// The old "one favourite" call (still sent by older app versions) as a change to the loved picks:
// a film becomes the one loved most and the other moves down; clearing removes the first.
export function topWithFavorite(top, movieId) {
  const current = [...new Set(top)]
  if (movieId == null) return current.slice(1, 1 + MAX_LOVED_PICKS)
  return [movieId, ...current.filter((id) => id !== movieId)].slice(0, MAX_LOVED_PICKS)
}

// A migration is not applied yet: Postgres "column does not exist" (reads) or PostgREST "column not in
// the schema cache" (writes).
const missingAny = (error) => error?.code === '42703' || error?.code === 'PGRST204'
const missing = (error, column) => missingAny(error) && `${error.message || ''} ${error.details || ''}`.includes(column)

/** [{ id, top_movie_ids?, hated_movie_ids?, favorite_movie_id }] for these members, in safe pieces. */
export async function readTopRows(userIds) {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (!ids.length) return []
  const read = (columns) => selectAllIn(ids, (part) => supabase.from('users').select(columns).in('id', part).order('id'))
  try {
    return await read('id, top_movie_ids, hated_movie_ids, favorite_movie_id')
  } catch (error) {
    if (!missingAny(error)) throw error
  }
  // Before 20261203150000_film_picks_love_hate.sql: loved picks only.
  try {
    return await read('id, top_movie_ids, favorite_movie_id')
  } catch (error) {
    if (!missingAny(error)) throw error
  }
  return read('id, favorite_movie_id')
}

export async function filmsById(ids) {
  if (!ids.length) return new Map()
  const films = await filmRowsById(ids, { fromList: false })
  return new Map(
    [...films.values()].map((film) => [
      film.id,
      { id: film.id, title: film.title, year: film.year ?? null, genres: canonicalGenres(film.genres), origin_language: film.origin_language ?? null, poster_url: posterUrl(film) }
    ])
  )
}

/** userId -> { loved: [film, ...], hated: [film, ...] } in the member's order; films no longer in the catalog are skipped. */
export async function getFilmPicksForUsers(userIds, { accounts = null } = {}) {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (!ids.length) return new Map()
  const rows = accounts || (await readTopRows(ids))
  const byUser = new Map(rows.map((row) => [row.id, { loved: topIdsOf(row), hated: hatedIdsOf(row) }]))
  const films = await filmsById([...new Set([...byUser.values()].flatMap((p) => [...p.loved, ...p.hated]))])
  const toFilms = (list) => (list || []).map((filmId) => films.get(filmId)).filter(Boolean)
  return new Map(ids.map((id) => [id, { loved: toFilms(byUser.get(id)?.loved), hated: toFilms(byUser.get(id)?.hated) }]))
}

/** userId -> loved picks only (callers that show favourites). */
export async function getTopFilmsForUsers(userIds) {
  const picks = await getFilmPicksForUsers(userIds)
  return new Map([...picks].map(([id, p]) => [id, p.loved]))
}

// Adds `topFilms` (loved picks; the name older app versions read) and `hatedFilms` to each person
// (dating cards, matches, friends, likes-you).
// `accounts`: their rows with the picks (readTopRows), when the request has read them already.
export async function withTopFilms(people, { accounts = null } = {}) {
  if (!people.length) return people
  const map = await getFilmPicksForUsers(people.map((p) => p.id), { accounts })
  return people.map((p) => ({ ...p, topFilms: map.get(p.id)?.loved || [], hatedFilms: map.get(p.id)?.hated || [] }))
}

// A film nobody has seen yet can't be one you love or can't stand.
async function assertFilmsToPick(ids) {
  if (!ids.length) return
  const { data, error } = await supabase.from('movies').select('id, title, year').in('id', ids)
  if (error) throw error
  const found = new Set((data || []).map((row) => row.id))
  if (ids.some((id) => !found.has(id))) throw new AppError('Film not found', 404, 'NOT_FOUND')
  await assertOut(data)
}

async function update(userId, fields) {
  const { error } = await supabase
    .from('users')
    .update({ ...fields, last_active_at: new Date().toISOString() })
    .eq('id', userId)
  return error
}

// Saves loved picks (and hated picks when given). Works before the migrations too: without the hated
// column, hated picks are refused with a friendly message; without either, the favourite still saves.
async function savePicks(userId, loved, hated) {
  const fields = { top_movie_ids: loved, favorite_movie_id: loved[0] ?? null }
  let error = await update(userId, hated ? { ...fields, hated_movie_ids: hated } : fields)
  if (!error) return
  if (hated && missing(error, 'hated_movie_ids')) {
    if (hated.length) throw new AppError('Films you can’t stand can be added after the next update. Your loved films are fine.', 409, 'HATED_PICKS_PENDING')
    error = await update(userId, fields)
    if (!error) return
  }
  if (!missing(error, 'top_movie_ids')) throw error
  // Before the top-list migration: keep the favourite working.
  error = await update(userId, { favorite_movie_id: loved[0] ?? null })
  if (error) throw error
}

/**
 * Replaces a member's picks: up to two loved (the one loved most first) and up to two hated. A film
 * can't be in both lists. Saving the same picks twice is harmless.
 */
export async function setFilmPicks(userId, { loved = [], hated = [] }) {
  const lovedIds = [...new Set(loved)]
  const hatedIds = [...new Set(hated)]
  if (lovedIds.length !== loved.length || hatedIds.length !== hated.length) {
    throw new AppError('Each film can only be picked once', 400, 'VALIDATION_ERROR')
  }
  if (lovedIds.length > MAX_LOVED_PICKS) throw new AppError(`Pick up to ${MAX_LOVED_PICKS} films you love`, 400, 'VALIDATION_ERROR')
  if (hatedIds.length > MAX_HATED_PICKS) throw new AppError(`Pick up to ${MAX_HATED_PICKS} films you can’t stand`, 400, 'VALIDATION_ERROR')
  if (lovedIds.some((id) => hatedIds.includes(id))) {
    throw new AppError('A film can’t be one you love and one you can’t stand', 400, 'VALIDATION_ERROR')
  }
  await assertFilmsToPick([...lovedIds, ...hatedIds])
  await savePicks(userId, lovedIds, hatedIds)
  return { loved: lovedIds, hated: hatedIds }
}

// The old Top Four/Five call (older app versions): the first two become the loved picks; hated picks stay.
export async function setTopFilms(userId, movieIds) {
  const ids = [...new Set(movieIds)]
  if (ids.length !== movieIds.length) throw new AppError('Each film can only be picked once', 400, 'VALIDATION_ERROR')
  if (ids.length > MAX_LEGACY_TOP) throw new AppError(`Pick up to ${MAX_LEGACY_TOP} films`, 400, 'VALIDATION_ERROR')
  const loved = ids.slice(0, MAX_LOVED_PICKS)
  await assertFilmsToPick(loved)
  await savePicks(userId, loved, await hatedWithout(userId, loved))
  return loved
}

// The old single-favourite call, kept for app versions before the top list.
export async function setFavoriteFilm(userId, movieId) {
  if (movieId != null) await assertFilmsToPick([movieId])
  const [row] = await readTopRows([userId])
  const loved = topWithFavorite(topIdsOf(row), movieId)
  await savePicks(userId, loved, row && 'hated_movie_ids' in row ? hatedIdsOf(row).filter((id) => !loved.includes(id)) : null)
  return loved
}

// The member's hated picks minus films that just became loved ones (null before the hated column exists).
async function hatedWithout(userId, loved) {
  const [row] = await readTopRows([userId])
  if (!row || !('hated_movie_ids' in row)) return null
  return hatedIdsOf(row).filter((id) => !loved.includes(id))
}
