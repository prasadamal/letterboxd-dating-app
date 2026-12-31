import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { signToken } = await import('../middleware/auth.js')

// In-memory stand-in for the tables search reads. Filters are applied the way PostgREST would.
function fakeDatabase() {
  const db = {
    users: [{ id: 'u1', auth_version: 0, is_active: true }],
    movies: [
      { id: 1, title: 'Malcolm X', year: 1992, genres: ['Drama'], origin_language: 'English', tags: [], popularity: 60 },
      { id: 2, title: 'Kumbalangi Nights', year: 2019, genres: ['Drama'], origin_language: 'Malayalam', tags: [], popularity: 70 },
      { id: 3, title: 'Joji', year: 2021, genres: ['Crime', 'Drama'], origin_language: 'Malayalam', tags: [], popularity: 55 },
      { id: 4, title: 'Interstellar', year: 2014, genres: ['Sci-Fi'], origin_language: 'English', tags: [], popularity: 95 },
      { id: 5, title: 'Hereditary', year: 2018, genres: ['Horror'], origin_language: 'English', tags: [], popularity: 70 },
      { id: 6, title: 'Old Space Film', year: 1970, genres: ['Science Fiction'], origin_language: 'English', tags: [], popularity: 10 }
    ],
    movie_rating_stats: [],
    user_ratings: [{ user_id: 'u1', movie_id: 2, rating: 'love' }]
  }
  // The database fills search_terms from the title (migration 20261203120000_wikidata_film_lookup.sql).
  for (const movie of db.movies) movie.search_terms = movie.title.toLowerCase()
  const from = (table) => {
    const tests = []
    let order = null
    let limit = Infinity
    let range = null
    const run = () => {
      let rows = db[table].filter((row) => tests.every((t) => t(row)))
      if (order) rows = [...rows].sort((a, b) => (order.ascending ? 1 : -1) * ((a[order.key] ?? 0) - (b[order.key] ?? 0)))
      if (range) rows = rows.slice(range[0], range[1] + 1)
      return rows.slice(0, limit).map((row) => ({ ...row }))
    }
    const builder = {
      select() { return builder },
      eq(key, value) { tests.push((row) => row[key] === value); return builder },
      not(key) { tests.push((row) => row[key] != null); return builder },
      gt(key, value) { tests.push((row) => row[key] > value); return builder },
      in(key, values) { tests.push((row) => values.includes(row[key])); return builder },
      ilike(key, pattern) {
        const re = new RegExp(`^${pattern.replace(/\\([%_\\])/g, '$1').split('%').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i')
        tests.push((row) => re.test(String(row[key] ?? '')))
        return builder
      },
      overlaps(key, values) { tests.push((row) => (row[key] || []).some((v) => values.includes(v))); return builder },
      order(key, options = {}) { if (!order) order = { key, ascending: options.ascending !== false }; return builder },
      limit(n) { limit = n; return builder },
      range(a, b) { range = [a, b]; return builder },
      maybeSingle: async () => ({ data: run()[0] || null, error: null }),
      then(resolve, reject) {
        try { resolve({ data: run(), error: null }) } catch (error) { reject(error) }
      }
    }
    return builder
  }
  return { db, from }
}

test('film search: titles first, then directors and actors with why, genres and languages', async () => {
  const original = supabase.from
  supabase.from = fakeDatabase().from
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/v1/movies/search`
  const search = async (q) => {
    const res = await fetch(`${base}?q=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${signToken({ id: 'u1', authVersion: 0 })}` } })
    assert.equal(res.status, 200)
    return (await res.json()).films
  }
  try {
    // A director: the film says why it was found.
    const nolan = await search('nolan')
    assert.deepEqual(nolan.map((f) => f.title), ['Interstellar'])
    assert.equal(nolan[0].matchNote, 'Directed by Christopher Nolan')

    // An actor, from any part of the name; my own rating comes along.
    const fahadh = await search('Faasil')
    assert.deepEqual(fahadh.map((f) => f.title).sort(), ['Joji', 'Kumbalangi Nights'])
    assert.equal(fahadh.find((f) => f.title === 'Kumbalangi Nights').myRating, 'love')
    assert.match(fahadh[0].matchNote, /^With Fahadh Faasil$/)

    // "mal": the title match first, then Malayalam films (most popular first), each once.
    const mal = await search('mal')
    assert.deepEqual(mal.map((f) => f.title), ['Malcolm X', 'Kumbalangi Nights', 'Joji'])
    assert.equal(mal[0].matchNote, undefined)

    // A genre, also in an older spelling; titles still work as before.
    assert.deepEqual((await search('sci-fi')).map((f) => f.title), ['Interstellar', 'Old Space Film'])
    assert.deepEqual((await search('horror')).map((f) => f.title), ['Hereditary'])
    assert.deepEqual((await search('hered')).map((f) => f.title), ['Hereditary'])
    assert.deepEqual(await search('x'), [], 'one letter is too short')
  } finally {
    supabase.from = original
    server.close()
  }
})
