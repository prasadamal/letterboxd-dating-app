import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const { supabase } = await import('../supabaseClient.js')
const { getRatingsForUsers } = await import('../db.js')
const { compareTaste } = await import('../lib/tasteMatch.js')

// The tables matching reads, in memory. `legacy: true` behaves like a database without the picks columns.
function fakeDatabase({ legacy = false } = {}) {
  const film = (id, title, year, popularity) => ({ id, title, year, popularity, genres: ['Drama'], origin_language: 'English', tags: [] })
  const movies = [film(1, 'Paris, Texas', 1984, 50), film(2, 'Joji', 2021, 55), film(3, 'Interstellar', 2014, 95), film(4, 'Old Gone Film', 1950, 20)]
  const db = {
    users: [
      { id: 'u1', favorite_movie_id: 1, top_movie_ids: [1, 2, 3], hated_movie_ids: [3] },
      { id: 'u2', favorite_movie_id: 2, top_movie_ids: [4, 1], hated_movie_ids: [3, 2] },
      { id: 'u3', favorite_movie_id: 3, top_movie_ids: [], hated_movie_ids: [] }
    ],
    movies,
    user_ratings: [{ user_id: 'u1', movie_id: 3, rating: 'love', movies: movies[2] }],
    diary_entries: []
  }
  // A film that left the catalog: still in u2's list, no longer in movies.
  db.movies = db.movies.filter((m) => m.id !== 4)
  const from = (table) => {
    const tests = []
    let columns = '*'
    let range = null
    const builder = {
      select(cols) { columns = cols; return builder },
      eq(key, value) { tests.push((row) => row[key] === value); return builder },
      in(key, values) { tests.push((row) => values.includes(row[key])); return builder },
      not(key, op, value) { tests.push((row) => (op === 'is' && value === null ? row[key] != null : true)); return builder },
      order() { return builder },
      range(a, b) { range = [a, b]; return builder },
      then(resolve) {
        if (legacy && table === 'users' && /top_movie_ids|hated_movie_ids/.test(columns)) {
          const column = columns.includes('hated_movie_ids') ? 'hated_movie_ids' : 'top_movie_ids'
          return resolve({ data: null, error: { code: '42703', message: `column users.${column} does not exist` } })
        }
        const pick = (row) => (table === 'users' ? Object.fromEntries(columns.split(',').map((c) => c.trim()).map((c) => [c, row[c]])) : { ...row })
        let rows = db[table].filter((row) => tests.every((t) => t(row))).map(pick)
        if (range) rows = rows.slice(range[0], range[1] + 1)
        return resolve({ data: rows, error: null })
      }
    }
    return builder
  }
  return { db, from }
}

async function withFake(options, fn) {
  const original = supabase.from
  supabase.from = fakeDatabase(options).from
  try {
    await fn()
  } finally {
    supabase.from = original
  }
}

test('matching reads both picks lists with their films, and shared picks lead the score', async () => {
  await withFake({}, async () => {
    const ratings = await getRatingsForUsers(['u1', 'u2', 'u3'])
    const [one, two, three] = ['u1', 'u2', 'u3'].map((id) => ratings.get(id))
    assert.deepEqual(one.top, [1, 2], 'a Top Four from before keeps its first two')
    assert.deepEqual(one.bottom, [3])
    assert.deepEqual(two.top, [1], 'a film that left the catalog drops out')
    assert.deepEqual(two.bottom, [3, 2])
    assert.equal(two.favorite, 1)
    assert.equal(one.titles.get(3), 'Interstellar (2014)')
    assert.equal(one.films.get(1).title, 'Paris, Texas', 'picked films carry their details (director, franchise)')
    assert.equal(three.favorite, 3, 'a row from before picks counts its favourite as the film loved most')

    const both = compareTaste(one, two)
    assert.deepEqual(both.sharedTopTitles, ['Paris, Texas (1984)'])
    assert.deepEqual(both.sharedBottomTitles, ['Interstellar (2014)'])
    assert.equal(both.sharedPickCount, 2)
    assert.deepEqual(both.pickClashTitles, ['Joji (2021)'], 'u1 loves Joji, u2 can\'t stand it')
    assert.ok(both.score >= 65, `two shared picks, one clash: ${both.score}`)
    assert.ok(both.score > compareTaste(one, three).score)
  })
})

test('before the top-list column exists, the favourite still counts', async () => {
  await withFake({ legacy: true }, async () => {
    const ratings = await getRatingsForUsers(['u1', 'u2'])
    assert.deepEqual(ratings.get('u1').top, [1])
    assert.deepEqual(ratings.get('u2').top, [2])
  })
})
