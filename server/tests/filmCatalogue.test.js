import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const { supabase } = await import('../supabaseClient.js')
const { getRatingsForUsers } = await import('../db.js')
const { filmRowsById, getFilmCatalogue } = await import('../services/filmCatalogueService.js')
const { getCommunityOdds } = await import('../services/filmOddsService.js')
const { getCollections, getTopFilms } = await import('../services/filmService.js')
const { getPersonalityBadges } = await import('../services/personalityService.js')
const { filmOdds } = await import('../lib/films/filmStats.js')
const { enrichFilm } = await import('../lib/films/filmFeatures.js')

const film = (id, title, more = {}) => ({ id, title, year: 2010, genres: ['Drama'], origin_language: 'English', tags: [], popularity: 60, imdb_id: null, ...more })
const movies = [film(1, 'Inception', { popularity: 95, tags: ['canon'] }), film(2, 'Joji', { origin_language: 'Malayalam', popularity: null }), film(3, 'Joker', { tags: ['divisive'] })]
const db = {
  movies,
  movie_rating_stats: [{ movie_id: 1, likes: 9, dislikes: 1, not_seen: 2, so_so: null }],
  user_ratings: [
    { user_id: 'u1', movie_id: 1, rating: 'love', movies: movies[0] },
    { user_id: 'u1', movie_id: 2, rating: 'skip', movies: movies[1] },
    { user_id: 'u2', movie_id: 1, rating: 'hate', movies: movies[0] },
    { user_id: 'u2', movie_id: 3, rating: 'meh', movies: movies[2] }
  ],
  diary_entries: [],
  daily_sets: [{ day: '2026-12-01', movie_ids: [1, 3] }],
  users: [{ id: 'u1', top_movie_ids: [1], hated_movie_ids: [], favorite_movie_id: 1 }, { id: 'u2', top_movie_ids: [], hated_movie_ids: [1], favorite_movie_id: null }]
}

// The tables in memory, and what was asked of them.
const asked = []
supabase.from = (table) => {
  const tests = []
  const question = { table, columns: '*', whole: true }
  asked.push(question)
  let range = null
  const builder = {
    select(columns) { question.columns = columns; return builder },
    eq(key, value) { question.whole = false; tests.push((row) => row[key] === value); return builder },
    in(key, values) { if (key !== 'rating') question.whole = false; tests.push((row) => values.includes(row[key])); return builder },
    gt(key, value) { tests.push((row) => row[key] > value); return builder },
    limit(n) { range = [0, n - 1]; return builder },
    not() { return builder },
    order() { return builder },
    range(a, b) { range = [a, b]; return builder },
    then(resolve) {
      const withFilms = question.columns.includes('movies(')
      const rows = db[table].filter((row) => tests.every((t) => t(row))).map(({ movies: nested, ...row }) => (withFilms ? { ...row, movies: nested } : row))
      return resolve({ data: range ? rows.slice(range[0], range[1] + 1) : rows, error: null })
    }
  }
  return builder
}
const wholeLists = (table) => asked.filter((q) => q.table === table && q.whole).length

test('matching, charts, collections and personalities share one reading of the film list', async () => {
  const [ratings, odds] = await Promise.all([getRatingsForUsers(['u1', 'u2']), getCommunityOdds(), getTopFilms(null), getCollections(), getPersonalityBadges(['u1', 'u2'])])
  assert.equal(wholeLists('movies'), 1)
  assert.equal(wholeLists('movie_rating_stats'), 1)
  assert.equal(await getFilmCatalogue(), await getFilmCatalogue())
  assert.equal(await getCommunityOdds(), odds, 'worked out once')
  assert.equal(ratings.get('u1').titles.get(1), 'Inception (2010)')
  assert.equal(ratings.get('u2').films.get(3).title, 'Joker')
})

test('for several people the answers come without the films, and each film is one object for all of them', async () => {
  asked.length = 0
  const ratings = await getRatingsForUsers(['u1', 'u2'])
  assert.ok(asked.filter((q) => q.table === 'user_ratings').every((q) => !q.columns.includes('movies(')))
  assert.equal(ratings.get('u1').films.get(1), ratings.get('u2').films.get(1))
  assert.equal(ratings.get('u1').popularity.has(2), false, 'a film without a popularity has none')
})

test('one person\'s answers bring their films along, without the whole list', async () => {
  asked.length = 0
  const ratings = await getRatingsForUsers(['u1'])
  assert.ok(asked.find((q) => q.table === 'user_ratings').columns.includes('movies('))
  assert.equal(wholeLists('movies'), 0)
  assert.equal(ratings.get('u1').films.get(1).title, 'Inception')
})

test('a film added after the list was read is looked up on its own; one that is gone is left out', async () => {
  db.movies.push(film(9, 'Brand New'))
  asked.length = 0
  const rows = await filmRowsById([1, 9, 404, 9, null])
  assert.deepEqual([...rows.keys()].sort((a, b) => a - b), [1, 9])
  assert.equal(rows.get(9).title, 'Brand New')
  assert.equal(asked.length, 1)
  assert.equal(wholeLists('movies'), 0)
  db.movies.pop()
})

test('the odds are the same from a plain catalogue row as from an enriched one', async () => {
  const { counts } = await getFilmCatalogue()
  const odds = await getCommunityOdds()
  for (const row of movies) assert.deepEqual(odds.get(row.id), filmOdds(enrichFilm(row), counts.get(row.id)))
  assert.deepEqual(counts.get(1), { likes: 9, dislikes: 1, notSeen: 2, soSo: 0 })
})
