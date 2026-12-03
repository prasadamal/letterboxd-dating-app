import { supabase } from '../supabaseClient.js'
import { AppError } from '../middleware/errors.js'
import { canonicalGenres } from '../lib/genres.js'
import { posterUrl } from '../lib/films/filmFeatures.js'
import { selectAllIn } from '../lib/paging.js'

// "Your Top Five": up to five favourite films per member, in order. Favourites in common lead matching
// (lib/tasteMatch.js). Number one is also stored as favorite_movie_id, which icebreakers and older app
// versions use, so the two never disagree.
export const MAX_TOP_FILMS = 5

// The ids a member's row stands for. Rows saved before the top list existed only have a favourite.
export function topIdsOf(row) {
  const ids = Array.isArray(row?.top_movie_ids) ? row.top_movie_ids.filter((id) => Number.isInteger(id) && id > 0) : []
  if (ids.length) return [...new Set(ids)].slice(0, MAX_TOP_FILMS)
  return Number.isInteger(row?.favorite_movie_id) ? [row.favorite_movie_id] : []
}

// The old "one favourite" call (still sent by older app versions) as a change to the Top Five:
// a film becomes number one and the rest move down; clearing removes number one.
export function topWithFavorite(top, movieId) {
  const current = [...new Set(top)]
  if (movieId == null) return current.slice(1)
  return [movieId, ...current.filter((id) => id !== movieId)].slice(0, MAX_TOP_FILMS)
}

// Postgres "column does not exist": the top-list migration is not applied yet, so fall back to the favourite.
const missingColumn = (error) => error?.code === '42703' || /top_movie_ids/.test(error?.message || '')
// Postgres "check violation" from the older four-film limit (before 20261203120000_top_five_films.sql).
const fourFilmLimit = (error) => error?.code === '23514' && /top_movie_ids/.test(`${error.message || ''} ${error.details || ''}`)

/** [{ id, top_movie_ids?, favorite_movie_id }] for these members, in safe pieces. */
export async function readTopRows(userIds) {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (!ids.length) return []
  try {
    return await selectAllIn(ids, (part) => supabase.from('users').select('id, top_movie_ids, favorite_movie_id').in('id', part).order('id'))
  } catch (error) {
    if (!missingColumn(error)) throw error
    return selectAllIn(ids, (part) => supabase.from('users').select('id, favorite_movie_id').in('id', part).order('id'))
  }
}

export async function filmsById(ids) {
  if (!ids.length) return new Map()
  const { data, error } = await supabase.from('movies').select('id, title, year, genres, origin_language').in('id', ids)
  if (error) throw error
  return new Map(
    (data || []).map((film) => [
      film.id,
      { id: film.id, title: film.title, year: film.year ?? null, genres: canonicalGenres(film.genres), origin_language: film.origin_language ?? null, poster_url: posterUrl(film) }
    ])
  )
}

// userId -> [film, ...] in the member's order; films no longer in the catalog are skipped.
export async function getTopFilmsForUsers(userIds) {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (!ids.length) return new Map()
  const rows = await readTopRows(ids)
  const topByUser = new Map(rows.map((row) => [row.id, topIdsOf(row)]))
  const films = await filmsById([...new Set([...topByUser.values()].flat())])
  return new Map(ids.map((id) => [id, (topByUser.get(id) || []).map((filmId) => films.get(filmId)).filter(Boolean)]))
}

// Adds `topFilms` to each person (dating cards, matches, friends, likes-you).
export async function withTopFilms(people) {
  if (!people.length) return people
  const map = await getTopFilmsForUsers(people.map((p) => p.id))
  return people.map((p) => ({ ...p, topFilms: map.get(p.id) || [] }))
}

async function assertFilmsExist(ids) {
  if (!ids.length) return
  const { data, error } = await supabase.from('movies').select('id').in('id', ids)
  if (error) throw error
  const found = new Set((data || []).map((row) => row.id))
  if (ids.some((id) => !found.has(id))) throw new AppError('Film not found', 404, 'NOT_FOUND')
}

async function saveTop(userId, ids) {
  const now = new Date().toISOString()
  const { error } = await supabase
    .from('users')
    .update({ top_movie_ids: ids, favorite_movie_id: ids[0] ?? null, last_active_at: now })
    .eq('id', userId)
  if (!error) return
  if (fourFilmLimit(error)) throw new AppError('Your fifth favourite can be added after the next update. Keep four for now.', 409, 'TOP_FIVE_PENDING')
  if (!missingColumn(error)) throw error
  // Before the migration: keep the favourite working.
  const legacy = await supabase.from('users').update({ favorite_movie_id: ids[0] ?? null, last_active_at: now }).eq('id', userId)
  if (legacy.error) throw legacy.error
}

// Replaces the whole Top Five (0-5 distinct films, number one first). Saving the same list twice is harmless.
export async function setTopFilms(userId, movieIds) {
  const ids = [...new Set(movieIds)]
  if (ids.length !== movieIds.length) throw new AppError('Each film can only be in your Top Five once', 400, 'VALIDATION_ERROR')
  if (ids.length > MAX_TOP_FILMS) throw new AppError(`Pick up to ${MAX_TOP_FILMS} films`, 400, 'VALIDATION_ERROR')
  await assertFilmsExist(ids)
  await saveTop(userId, ids)
  return ids
}

// The old single-favourite call, kept for app versions before the top list.
export async function setFavoriteFilm(userId, movieId) {
  if (movieId != null) await assertFilmsExist([movieId])
  const [row] = await readTopRows([userId])
  const ids = topWithFavorite(topIdsOf(row), movieId)
  await saveTop(userId, ids)
  return ids
}
