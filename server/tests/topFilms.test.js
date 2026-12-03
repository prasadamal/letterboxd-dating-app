import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { signToken } = await import('../middleware/auth.js')
const topFilms = await import('../services/topFilmsService.js')
const { sharedWatchlistIds } = await import('../services/watchlistService.js')
const { buildIcebreakers } = await import('../lib/icebreakers.js')

// In-memory users / movies / watchlist. `legacy: true` behaves like a database without the top-list column;
// `fourLimit: true` like one where the Top Five migration hasn't run (at most four films).
function fakeDatabase({ legacy = false, fourLimit = false } = {}) {
  const db = {
    users: [
      { id: 'u1', auth_version: 0, is_active: true, favorite_movie_id: 7, top_movie_ids: legacy ? undefined : [] },
      { id: 'u2', auth_version: 0, is_active: true, favorite_movie_id: null, top_movie_ids: legacy ? undefined : [9, 7] }
    ],
    movies: [7, 8, 9, 10, 11, 12].map((id) => ({ id, title: `Film ${id}`, year: 2000 + id, genres: ['Drama'], origin_language: 'ml' })),
    watchlist: []
  }
  const missing = { code: '42703', message: 'column users.top_movie_ids does not exist' }
  const tooMany = { code: '23514', message: 'new row for relation "users" violates check constraint "users_top_movie_ids_max_four"' }
  const from = (table) => {
    const filters = []
    let op = 'select'
    let columns = '*'
    let patch = null
    let max = Infinity
    let range = null
    const rows = () => db[table].filter((row) => filters.every(([kind, key, value]) => (kind === 'eq' ? row[key] === value : value.includes(row[key]))))
    const pick = (row) => {
      if (columns === '*') return { ...row }
      return Object.fromEntries(columns.split(',').map((c) => c.trim()).map((c) => [c, row[c]]))
    }
    const builder = {
      select(cols) { columns = cols; return builder },
      update(values) { op = 'update'; patch = values; return builder },
      eq(key, value) { filters.push(['eq', key, value]); return builder },
      in(key, values) { filters.push(['in', key, values]); return builder },
      order() { return builder },
      limit(n) { max = n; return builder },
      range(a, b) { range = [a, b]; return builder },
      maybeSingle: async () => {
        const row = rows()[0]
        return { data: row ? pick(row) : null, error: null }
      },
      then(resolve) {
        const touchesTop = (op === 'select' && columns.includes('top_movie_ids')) || (op === 'update' && 'top_movie_ids' in patch)
        if (legacy && table === 'users' && touchesTop) return resolve({ data: null, error: missing })
        if (op === 'update') {
          if (fourLimit && table === 'users' && patch.top_movie_ids?.length > 4) return resolve({ error: tooMany })
          for (const row of rows()) Object.assign(row, patch)
          return resolve({ error: null })
        }
        let found = rows()
        if (table === 'watchlist') found = [...found].sort((a, b) => b.created_at.localeCompare(a.created_at))
        if (range) found = found.slice(range[0], range[1] + 1)
        return resolve({ data: found.slice(0, max).map(pick), error: null })
      }
    }
    return builder
  }
  return { db, from }
}

async function withFake(options, fn) {
  const original = supabase.from
  const fake = fakeDatabase(options)
  supabase.from = fake.from
  try {
    await fn(fake.db)
  } finally {
    supabase.from = original
  }
}

test('Top Five: pure helpers keep number one and the favourite in step', () => {
  assert.equal(topFilms.MAX_TOP_FILMS, 5)
  assert.deepEqual(topFilms.topIdsOf({ top_movie_ids: [3, 3, 4], favorite_movie_id: 9 }), [3, 4])
  assert.deepEqual(topFilms.topIdsOf({ top_movie_ids: [], favorite_movie_id: 9 }), [9], 'rows from before the top list show their favourite')
  assert.deepEqual(topFilms.topIdsOf({ favorite_movie_id: null }), [])
  assert.deepEqual(topFilms.topIdsOf({ top_movie_ids: [1, 2, 3, 4, 5, 6] }), [1, 2, 3, 4, 5])

  assert.deepEqual(topFilms.topWithFavorite([1, 2, 3, 4], 3), [3, 1, 2, 4], 'an older app picking a favourite moves it to number one')
  assert.deepEqual(topFilms.topWithFavorite([1, 2, 3, 4, 5], 6), [6, 1, 2, 3, 4], 'a new favourite pushes number five out')
  assert.deepEqual(topFilms.topWithFavorite([1, 2], null), [2], 'clearing the favourite removes number one')
  assert.deepEqual(topFilms.topWithFavorite([], null), [])
})

test('Top Five: saving sets the list and the favourite; bad lists change nothing', async () => {
  await withFake({}, async (db) => {
    assert.deepEqual(await topFilms.setTopFilms('u1', [9, 8, 7]), [9, 8, 7])
    assert.deepEqual(db.users[0].top_movie_ids, [9, 8, 7])
    assert.equal(db.users[0].favorite_movie_id, 9)

    await assert.rejects(topFilms.setTopFilms('u1', [8, 8]), /only be in your Top Five once/)
    await assert.rejects(topFilms.setTopFilms('u1', [7, 8, 9, 10, 11, 12]), /up to 5/)
    await assert.rejects(topFilms.setTopFilms('u1', [8, 404]), (err) => err.statusCode === 404 || err.status === 404 || /not found/i.test(err.message))
    assert.deepEqual(db.users[0].top_movie_ids, [9, 8, 7], 'a refused save leaves the old list')

    assert.deepEqual(await topFilms.setTopFilms('u1', []), [])
    assert.equal(db.users[0].favorite_movie_id, null, 'an empty Top Five clears the favourite')
    assert.deepEqual(await topFilms.setTopFilms('u1', [11, 10, 9, 8, 7]), [11, 10, 9, 8, 7], 'five films fit')
    await topFilms.setTopFilms('u1', [])

    // The old one-favourite call from earlier app versions.
    assert.deepEqual(await topFilms.setFavoriteFilm('u2', 7), [7, 9])
    assert.equal(db.users[1].favorite_movie_id, 7)
    assert.deepEqual(await topFilms.setFavoriteFilm('u2', null), [9])
    assert.equal(db.users[1].favorite_movie_id, 9)

    const shown = await topFilms.getTopFilmsForUsers(['u1', 'u2'])
    assert.deepEqual(shown.get('u1'), [])
    assert.deepEqual(shown.get('u2').map((f) => f.title), ['Film 9'])
    assert.ok('poster_url' in shown.get('u2')[0])
  })
})

test('Top Five: films removed from the catalog are skipped when shown', async () => {
  await withFake({}, async (db) => {
    db.users[1].top_movie_ids = [9, 555, 7]
    const shown = await topFilms.getTopFilmsForUsers(['u2'])
    assert.deepEqual(shown.get('u2').map((f) => f.id), [9, 7])
  })
})

test('Top Five: before the migrations the favourite and four films keep working', async () => {
  await withFake({ legacy: true }, async (db) => {
    const shown = await topFilms.getTopFilmsForUsers(['u1'])
    assert.deepEqual(shown.get('u1').map((f) => f.id), [7])
    await topFilms.setTopFilms('u1', [8, 9])
    assert.equal(db.users[0].favorite_movie_id, 8)
  })
  // The four-film limit still in place: four save, a fifth gets a clear message and nothing changes.
  await withFake({ fourLimit: true }, async (db) => {
    assert.deepEqual(await topFilms.setTopFilms('u1', [7, 8, 9, 10]), [7, 8, 9, 10])
    await assert.rejects(topFilms.setTopFilms('u1', [7, 8, 9, 10, 11]), (err) => err.status === 409 && /fifth favourite/.test(err.message))
    assert.deepEqual(db.users[0].top_movie_ids, [7, 8, 9, 10])
  })
})

test('Top Five: the route refuses bad input before saving', async () => {
  await withFake({}, async (db) => {
    const server = createApp().listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const url = `http://127.0.0.1:${server.address().port}/api/v1/users/top-films`
    const put = (body, auth = true) =>
      fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${signToken({ id: 'u1', authVersion: 0 })}` } : {}) },
        body: JSON.stringify(body)
      })
    try {
      assert.equal((await put({ movieIds: [7] }, false)).status, 401)
      for (const bad of [{}, { movieIds: [7, 8, 9, 10, 11, 12] }, { movieIds: ['7'] }, { movieIds: [0] }, { movieIds: [1.5] }, { movieIds: 7 }]) {
        assert.equal((await put(bad)).status, 400, JSON.stringify(bad))
      }
      assert.equal((await put({ movieIds: [8, 8] })).status, 400)
      assert.equal((await put({ movieIds: [404] })).status, 404)
      assert.deepEqual(db.users[0].top_movie_ids, [], 'nothing was saved')
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  })
})

test('shared watchlist: only films on both lists, newest first, never the rest', async () => {
  await withFake({}, async (db) => {
    const at = (minute) => `2026-12-01T10:${String(minute).padStart(2, '0')}:00.000Z`
    db.watchlist = [
      { user_id: 'u1', movie_id: 7, created_at: at(1) },
      { user_id: 'u1', movie_id: 8, created_at: at(5) },
      { user_id: 'u1', movie_id: 10, created_at: at(3) },
      { user_id: 'u2', movie_id: 8, created_at: at(2) },
      { user_id: 'u2', movie_id: 7, created_at: at(4) },
      { user_id: 'u2', movie_id: 11, created_at: at(6) }
    ]
    assert.deepEqual(await sharedWatchlistIds('u1', 'u2'), [8, 7])
    assert.deepEqual(await sharedWatchlistIds('u2', 'u1'), [7, 8], 'each side sees the overlap in their own order')
    assert.deepEqual(await sharedWatchlistIds('u1', 'u2', 1), [8])
    db.watchlist = db.watchlist.filter((row) => row.user_id === 'u1')
    assert.deepEqual(await sharedWatchlistIds('u1', 'u2'), [])
  })
})

test('icebreakers: a film on both watchlists becomes a movie-night invite', () => {
  const ideas = buildIcebreakers({ bothWatchlist: ['Aavesham (2024)'] })
  assert.equal(ideas[0], 'We both have Aavesham on our watchlists. Movie night?')
})
