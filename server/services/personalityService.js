import { supabase } from '../supabaseClient.js'
import { selectAllIn } from '../lib/paging.js'
import { filmPersonality, personalityBadge } from '../lib/filmPersonality.js'
import { hotTakes } from '../lib/hotTakes.js'
import { filmRowsById } from './filmCatalogueService.js'
import { chartFilmsById } from './filmService.js'

// Film personalities for a handful of people (the cards actually shown), from their likes and dislikes.
export async function getPersonalities(userIds) {
  const byUser = await getPeople(userIds)
  return new Map([...new Set(userIds)].map((id) => [id, filmPersonality((byUser.get(id) || []).map((r) => ({ rating: r.rating, ...r.movies })))]))
}

// Each person's likes and dislikes, with the film details personalities and hot takes read.
async function getPeople(userIds) {
  const rows = await selectAllIn(userIds, (ids) =>
    supabase
      .from('user_ratings')
      .select('user_id, movie_id, rating')
      .in('user_id', ids)
      .in('rating', ['love', 'hate'])
      .order('user_id')
      .order('movie_id')
  )
  const films = await filmRowsById(rows.map((row) => row.movie_id))
  const byUser = new Map()
  for (const row of rows) {
    const movies = films.get(row.movie_id)
    if (!movies) continue
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, [])
    byUser.get(row.user_id).push({ ...row, movies })
  }
  return byUser
}

// Adds a compact `personality` badge (or null while someone is still a Fresh Reel) to each person.
// Also adds `hotTake`: their hot-take badge ({ name, emoji, count }) or null. Only the badge: which films
// they answered against the crowd stays private.
export async function withPersonalities(people) {
  if (!people.length) return people
  const [byUser, films] = await Promise.all([getPeople(people.map((p) => p.id)), chartFilmsById().catch(() => new Map())])
  return people.map((p) => {
    const rows = byUser.get(p.id) || []
    const personality = filmPersonality(rows.map((r) => ({ rating: r.rating, ...r.movies })))
    const takes = hotTakes(rows.map((r) => ({ movieId: r.movie_id, rating: r.rating })), films, { max: 0 })
    return { ...p, personality: personalityBadge(personality), hotTake: takes.badge }
  })
}
