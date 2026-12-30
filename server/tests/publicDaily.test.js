import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-public-daily-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

const today = new Date().toISOString().slice(0, 10)
const film = (id, title) => ({ id, title, year: 2019, genres: ['Drama'], in_deck: true })

async function withServer(tables, run) {
  const stand = useMemoryDatabase(supabase, tables)
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    await run(`http://127.0.0.1:${server.address().port}`, stand)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    stand.restore()
  }
}

test('someone without an account gets today\u2019s ten, in the day\u2019s order, with the crowd\u2019s verdict', async () => {
  await withServer(
    {
      movies: [film(11, 'Night Ferry'), film(12, 'Paper Monsoon'), film(13, 'Not today')],
      daily_sets: [{ day: today, movie_ids: [12, 11], slots: [{ id: 12, slot: 'debate', label: 'Splits the room' }], face_off: null, algorithm: 'test' }],
      movie_rating_stats: [{ movie_id: 12, likes: 3, dislikes: 1, not_seen: 0, so_so: 0 }],
      daily_batches: [],
      user_ratings: []
    },
    async (base, stand) => {
      const res = await fetch(`${base}/api/v1/public/daily`)
      assert.equal(res.status, 200)
      const body = await res.json()
      assert.deepEqual(body.movies.map((m) => m.title), ['Paper Monsoon', 'Night Ferry'])
      assert.equal(body.movies[0].community.likedPercent, 75)
      assert.equal(body.movies[0].slot.label, 'Splits the room')
      assert.equal(typeof body.number, 'number')
      // It only reads: no member's batch and no answer is written.
      assert.equal(stand.db.daily_batches.length, 0)
      assert.equal(stand.db.user_ratings.length, 0)
      // The old address works too.
      assert.equal((await fetch(`${base}/api/public/daily`)).status, 200)
    }
  )
})

test('rating still needs an account', async () => {
  await withServer({ movies: [film(11, 'Night Ferry')], user_ratings: [] }, async (base) => {
    const res = await fetch(`${base}/api/v1/movies/11/rate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reaction: 'love' }) })
    assert.equal(res.status, 401)
  })
})
