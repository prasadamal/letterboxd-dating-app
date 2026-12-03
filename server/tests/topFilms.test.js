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

// In-memory users / movies / watchlist. `stage` is how far the database's migrations have got:
// 'picks' (loved and hated picks), 'loved' (no hated_movie_ids yet), 'legacy' (no top list at all).
function fakeDatabase({ stage = 'picks' } = {}) {
  const db = {
    users: [
      { id: 'u1', auth_version: 0, is_active: true, favorite_movie_id: 7, top_movie_ids: [], hated_movie_ids: [] },
      { id: 'u2', auth_version: 0, is_active: true, favorite_movie_id: null, top_movie_ids: [9, 7], hated_movie_ids: [12] }
    ],
    movies: [7, 8, 9, 10, 11, 12].map((id) => ({ id, title: `Film ${id}`, year: 2000 + id, genres: ['Drama'], origin_language: 'ml' })),
    watchlist: []
  }
  const absent = stage === 'legacy' ? ['top_movie_ids', 'hated_movie_ids'] : stage === 'loved' ? ['hated_movie_ids'] : []
  for (const row of db.users) for (const column of absent) delete row[column]
  // What PostgREST answers: a missing column in a read is Postgres 42703, in a write PGRST204.
  const readError = (column) => ({ code: '42703', message: `column users.${column} does not exist` })
  const writeError = (column) => ({ code: 'PGRST204', message: `Could not find the '${column}' column of 'users' in the schema cache` })
  const from = (table) => {
    const filters = []
    let op = 'select'
    let columns = '*'
    let patch = null
    let max = Infinity
    let range = null
    const rows = () => (db[table] || []).filter((row) => filters.every(([kind, key, value]) => (kind === 'eq' ? row[key] === value : value.includes(row[key]))))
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
      not() { return builder },
      gte() { return builder },
      maybeSingle: async () => {
        const row = rows()[0]
        return { data: row ? pick(row) : null, error: null }
      },
      single: async () => {
        const row = rows()[0]
        return row ? { data: pick(row), error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } }
      },
      then(resolve) {
        if (table === 'users') {
          const missing = absent.find((column) => (op === 'select' ? columns.includes(column) : column in patch))
          if (missing) return resolve({ data: null, error: op === 'select' ? readError(missing) : writeError(missing) })
        }
        if (op === 'update') {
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

test('picks: pure helpers keep the film loved most and the favourite in step', () => {
  assert.equal(topFilms.MAX_LOVED_PICKS, 2)
  assert.equal(topFilms.MAX_HATED_PICKS, 2)
  assert.deepEqual(topFilms.topIdsOf({ top_movie_ids: [3, 3, 4], favorite_movie_id: 9 }), [3, 4])
  assert.deepEqual(topFilms.topIdsOf({ top_movie_ids: [], favorite_movie_id: 9 }), [9], 'rows from before the top list show their favourite')
  assert.deepEqual(topFilms.topIdsOf({ favorite_movie_id: null }), [])
  assert.deepEqual(topFilms.topIdsOf({ top_movie_ids: [1, 2, 3, 4] }), [1, 2], 'a Top Four from before keeps its first two')
  assert.deepEqual(topFilms.hatedIdsOf({ top_movie_ids: [1], hated_movie_ids: [1, 5, 5, 6, 7] }), [5, 6], 'never a loved pick; two at most')
  assert.deepEqual(topFilms.hatedIdsOf({ favorite_movie_id: 3 }), [])

  assert.deepEqual(topFilms.topWithFavorite([1, 2], 2), [2, 1], 'an older app picking a favourite moves it first')
  assert.deepEqual(topFilms.topWithFavorite([1, 2], 6), [6, 1], 'a new favourite pushes the second out')
  assert.deepEqual(topFilms.topWithFavorite([1, 2], null), [2], 'clearing the favourite removes the first')
  assert.deepEqual(topFilms.topWithFavorite([], null), [])
})

test('picks: saving sets both lists and the favourite; bad picks change nothing', async () => {
  await withFake({}, async (db) => {
    assert.deepEqual(await topFilms.setFilmPicks('u1', { loved: [9, 8], hated: [10, 11] }), { loved: [9, 8], hated: [10, 11] })
    assert.deepEqual(db.users[0].top_movie_ids, [9, 8])
    assert.deepEqual(db.users[0].hated_movie_ids, [10, 11])
    assert.equal(db.users[0].favorite_movie_id, 9)

    await assert.rejects(topFilms.setFilmPicks('u1', { loved: [8, 8], hated: [] }), /only be picked once/)
    await assert.rejects(topFilms.setFilmPicks('u1', { loved: [7, 8, 9], hated: [] }), /up to 2 films you love/)
    await assert.rejects(topFilms.setFilmPicks('u1', { loved: [], hated: [7, 8, 9] }), /up to 2 films you can’t stand/)
    await assert.rejects(topFilms.setFilmPicks('u1', { loved: [7], hated: [7] }), /love and one you can’t stand/)
    await assert.rejects(topFilms.setFilmPicks('u1', { loved: [8], hated: [404] }), (err) => err.status === 404)
    assert.deepEqual([db.users[0].top_movie_ids, db.users[0].hated_movie_ids], [[9, 8], [10, 11]], 'a refused save leaves the old picks')

    assert.deepEqual(await topFilms.setFilmPicks('u1', { loved: [], hated: [] }), { loved: [], hated: [] })
    assert.equal(db.users[0].favorite_movie_id, null, 'no loved picks clears the favourite')

    const shown = await topFilms.getFilmPicksForUsers(['u1', 'u2'])
    assert.deepEqual(shown.get('u1'), { loved: [], hated: [] })
    assert.deepEqual(shown.get('u2').loved.map((f) => f.title), ['Film 9', 'Film 7'])
    assert.deepEqual(shown.get('u2').hated.map((f) => f.title), ['Film 12'])
    assert.ok('poster_url' in shown.get('u2').loved[0])
    const people = await topFilms.withTopFilms([{ id: 'u2' }])
    assert.deepEqual([people[0].topFilms.length, people[0].hatedFilms.length], [2, 1])
  })
})

test('picks: the calls older app versions send keep working and keep the hated picks', async () => {
  await withFake({}, async (db) => {
    // Top Four/Five: the first two become the loved picks; a hated film that is now loved leaves that list.
    assert.deepEqual(await topFilms.setTopFilms('u2', [12, 8, 7, 10]), [12, 8])
    assert.deepEqual(db.users[1].top_movie_ids, [12, 8])
    assert.deepEqual(db.users[1].hated_movie_ids, [])
    await assert.rejects(topFilms.setTopFilms('u2', [8, 8]), /only be picked once/)
    await assert.rejects(topFilms.setTopFilms('u2', [7, 8, 9, 10, 11, 12]), /up to 5/)

    db.users[1].hated_movie_ids = [11]
    assert.deepEqual(await topFilms.setFavoriteFilm('u2', 7), [7, 12])
    assert.equal(db.users[1].favorite_movie_id, 7)
    assert.deepEqual(db.users[1].hated_movie_ids, [11], 'hated picks stay')
    assert.deepEqual(await topFilms.setFavoriteFilm('u2', null), [12])
    assert.equal(db.users[1].favorite_movie_id, 12)
  })
})

test('picks: films removed from the catalog are skipped when shown', async () => {
  await withFake({}, async (db) => {
    db.users[1].top_movie_ids = [555, 7]
    db.users[1].hated_movie_ids = [556, 12]
    const shown = await topFilms.getFilmPicksForUsers(['u2'])
    assert.deepEqual(shown.get('u2').loved.map((f) => f.id), [7])
    assert.deepEqual(shown.get('u2').hated.map((f) => f.id), [12])
  })
})

test('picks: before the migrations, loved picks and the favourite keep working', async () => {
  // No hated column yet: loved picks save, hated ones get a clear message and nothing changes.
  await withFake({ stage: 'loved' }, async (db) => {
    assert.deepEqual((await topFilms.getFilmPicksForUsers(['u2'])).get('u2').hated, [])
    assert.deepEqual(await topFilms.setFilmPicks('u1', { loved: [8, 9], hated: [] }), { loved: [8, 9], hated: [] })
    assert.deepEqual(db.users[0].top_movie_ids, [8, 9])
    await assert.rejects(topFilms.setFilmPicks('u1', { loved: [10], hated: [11] }), (err) => err.status === 409 && err.code === 'HATED_PICKS_PENDING')
    assert.deepEqual(db.users[0].top_movie_ids, [8, 9])
    assert.deepEqual(await topFilms.setTopFilms('u1', [10, 11, 12]), [10, 11])
    assert.deepEqual(await topFilms.setFavoriteFilm('u1', 7), [7, 10])
  })
  // No top list at all: the favourite still saves.
  await withFake({ stage: 'legacy' }, async (db) => {
    const shown = await topFilms.getFilmPicksForUsers(['u1'])
    assert.deepEqual(shown.get('u1').loved.map((f) => f.id), [7])
    await topFilms.setFilmPicks('u1', { loved: [8, 9], hated: [] })
    assert.equal(db.users[0].favorite_movie_id, 8)
    await topFilms.setTopFilms('u1', [9])
    assert.equal(db.users[0].favorite_movie_id, 9)
  })
})

test('picks: the routes refuse bad input before saving', async () => {
  await withFake({}, async (db) => {
    const server = createApp().listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const base = `http://127.0.0.1:${server.address().port}/api/v1/users`
    const put = (path, body, auth = true) =>
      fetch(`${base}/${path}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${signToken({ id: 'u1', authVersion: 0 })}` } : {}) },
        body: JSON.stringify(body)
      })
    try {
      assert.equal((await put('film-picks', { loved: [7], hated: [] }, false)).status, 401)
      for (const bad of [{}, { loved: [7] }, { loved: [7, 8, 9], hated: [] }, { loved: [], hated: [7, 8, 9] }, { loved: ['7'], hated: [] }, { loved: [0], hated: [] }, { loved: [1.5], hated: [] }]) {
        assert.equal((await put('film-picks', bad)).status, 400, JSON.stringify(bad))
      }
      assert.equal((await put('film-picks', { loved: [8], hated: [8] })).status, 400)
      assert.equal((await put('film-picks', { loved: [404], hated: [] })).status, 404)
      assert.deepEqual([db.users[0].top_movie_ids, db.users[0].hated_movie_ids], [[], []], 'nothing was saved')

      const saved = await put('film-picks', { loved: [9, 8], hated: [12] })
      assert.equal(saved.status, 200)
      const { user } = await saved.json()
      assert.deepEqual(user.topFilms.map((f) => f.id), [9, 8])
      assert.deepEqual(user.hatedFilms.map((f) => f.id), [12])

      for (const bad of [{}, { movieIds: [7, 8, 9, 10, 11, 12] }, { movieIds: ['7'] }, { movieIds: 7 }]) {
        assert.equal((await put('top-films', bad)).status, 400, JSON.stringify(bad))
      }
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
