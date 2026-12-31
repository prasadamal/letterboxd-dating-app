// Everything someone has answered, with their films: what film personalities, levels and "your taste in numbers" read.
import { supabase } from '../supabaseClient.js'
import { selectAllIn } from '../lib/paging.js'
import { answeredFromDailyTen } from '../lib/filmPersonality.js'
import { filmRowsById } from './filmCatalogueService.js'
import { dailySetsByDay } from './dailySetService.js'
import { hatedIdsOf, readTopRows, topIdsOf } from './topFilmsService.js'

/** Everything these people answered, by person and film: { user_id, movie_id, rating, rated_at }. */
export const readAnswers = (userIds) =>
  selectAllIn(userIds, (part) =>
    supabase.from('user_ratings').select('user_id, movie_id, rating, rated_at').in('user_id', part).order('user_id').order('movie_id')
  )

/**
 * Map<user id, { rows, films, picks }> for these people: `rows` their answers as { movie_id, rating, movies } (`movies`
 * null for a film that is gone), `films` the same as the personality reads them, `picks` the films they love most and
 * can't stand. Someone without answers has empty lists. What the request has read already isn't asked for again:
 * `accounts`, rows of members with their picks (all of these people); `answers`, their { user_id, movie_id, rating, rated_at }.
 */
export async function getAnswers(userIds, { accounts = null, answers: read = null } = {}) {
  const ids = [...new Set(userIds)].filter(Boolean)
  const [answers, pickRows, sets] = await Promise.all([
    read || readAnswers(ids),
    // A personality without the four picks is better than none.
    accounts || readTopRows(ids).catch(() => []),
    dailySetsByDay()
  ])
  const pickIds = new Map(pickRows.map((row) => [row.id, { loved: topIdsOf(row), hated: hatedIdsOf(row) }]))
  const films = await filmRowsById([...answers.map((r) => r.movie_id), ...[...pickIds.values()].flatMap((p) => [...p.loved, ...p.hated])])
  const rowsOf = (list) => (list || []).map((id) => films.get(id)).filter(Boolean)
  const byUser = new Map(
    ids.map((id) => [id, { rows: [], films: [], picks: { loved: rowsOf(pickIds.get(id)?.loved), hated: rowsOf(pickIds.get(id)?.hated) } }])
  )
  for (const row of answers) {
    const person = byUser.get(row.user_id)
    if (!person) continue
    const film = films.get(row.movie_id) || null
    person.rows.push({ movie_id: row.movie_id, rating: row.rating, movies: film })
    if (film) person.films.push({ ...film, rating: row.rating, shown: answeredFromDailyTen(sets, row.movie_id, row.rated_at) })
  }
  return byUser
}
