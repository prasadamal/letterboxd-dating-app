// Many people at once: what everybody asks for is asked of the database once, a request doesn't ask twice for what it has
// just read, and nothing waits for ever. The answers themselves are the ones they always were.
import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-many-people-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { DATABASE_WAIT_MS, STORAGE_WAIT_MS, fetchInTime, supabase } = await import('../supabaseClient.js')
const { getConversationsForUser, getDailyMovies, getUserProfile } = await import('../db.js')
const { getPlatformStatus, invalidatePlatformStatus } = await import('../platformService.js')
const { forgetDailySet, getDailySet } = await import('../services/dailySetService.js')
const { CROWD, communityCounts, countsWithMine, forgetCommunityCounts, getDailyMoviesWithCommunity, getDailyResults } = await import('../services/dailyService.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

const today = new Date().toISOString().slice(0, 10)
const film = (id, more = {}) => ({ id, title: `Film ${id}`, year: 2000 + id, genres: ['Drama'], origin_language: 'English', imdb_id: null, in_deck: true, ...more })
const TEN = [3, 1, 2, 4, 5, 6, 7, 8, 9, 10]
const crowdOf = (each) => TEN.map((movie_id) => ({ movie_id, likes: each, dislikes: 1, not_seen: 0, so_so: 0 }))
const tables = (each, more = {}) => ({
  movies: TEN.map((id) => film(id)),
  daily_sets: [{ day: today, movie_ids: TEN, slots: [], face_off: null, algorithm: 'v2' }],
  daily_batches: [],
  movie_rating_stats: crowdOf(each),
  user_ratings: [],
  users: [{ id: 'u1', streak_current: 0 }],
  ...more
})
const fresh = () => { forgetDailySet(); forgetCommunityCounts() }

test('a crowd opening Today asks for the day, its films and everybody’s answers once', async () => {
  fresh()
  const stand = useMemoryDatabase(supabase, tables(CROWD))
  const asked = (table) => stand.log.filter((entry) => entry.table === table).length
  try {
    const all = await Promise.all(Array.from({ length: 50 }, (_, i) => getDailyMoviesWithCommunity(`member-${i}`)))
    assert.ok(all.every((movies) => movies.length === 10))
    assert.deepEqual(all[0].map((m) => m.id), TEN, 'in the day’s order')
    assert.deepEqual(all[0][0].community, { likedPercent: 100, votes: CROWD + 1 })
    assert.deepEqual([asked('daily_sets'), asked('movie_rating_stats')], [1, 1])
    // Someone who has answered some of them is served by the same count.
    stand.db.user_ratings.push({ user_id: 'u1', movie_id: 3, rating: 'love', rated_at: new Date().toISOString() })
    assert.equal((await getDailyMoviesWithCommunity('u1')).length, 9)
    assert.equal(asked('movie_rating_stats'), 1)
  } finally {
    stand.restore()
    fresh()
  }
})

test('while few have answered, every answer shows at once', async () => {
  fresh()
  const stand = useMemoryDatabase(supabase, tables(3))
  try {
    assert.equal((await communityCounts(TEN)).counts.get(3).likes, 3)
    stand.db.movie_rating_stats[0].likes = 4
    assert.equal((await communityCounts(TEN)).counts.get(3).likes, 4)
  } finally {
    stand.restore()
    fresh()
  }
})

test('your own answer is in the crowd you see, even when the count was made before it', async () => {
  fresh()
  const stand = useMemoryDatabase(supabase, tables(CROWD))
  try {
    await communityCounts(TEN)
    const later = new Date(Date.now() + 1000).toISOString()
    stand.db.user_ratings.push({ user_id: 'u1', movie_id: 3, rating: 'hate', rated_at: later })
    const { films } = await getDailyResults('u1', new Date(), { account: stand.db.users[0] })
    assert.deepEqual([films[0].id, films[0].likes, films[0].dislikes, films[0].myRating], [3, CROWD, 2, 'hate'])
    assert.equal(films[1].dislikes, 1, 'only the film they answered')
  } finally {
    stand.restore()
    fresh()
  }
  const counts = { likes: 5, dislikes: 1, notSeen: 0, soSo: 0 }
  assert.deepEqual(countsWithMine(counts, { rating: 'meh', rated_at: '2026-12-31T10:00:01Z' }, Date.parse('2026-12-31T10:00:00Z')).soSo, 1)
  assert.equal(countsWithMine(counts, { rating: 'love', rated_at: '2026-12-31T09:59:59Z' }, Date.parse('2026-12-31T10:00:00Z')), counts, 'counted already')
  assert.equal(countsWithMine(counts, undefined, 0), counts)
})

test('a failed question is asked again, not remembered', async () => {
  fresh()
  let down = true
  const stand = useMemoryDatabase(supabase, tables(CROWD), { fail: () => (down ? { message: 'down' } : null) })
  try {
    await assert.rejects(Promise.all([getDailySet(today), getDailySet(today)]))
    await assert.rejects(communityCounts(TEN))
    down = false
    assert.deepEqual((await getDailySet(today)).movie_ids, TEN)
    assert.equal((await communityCounts(TEN)).counts.size, 10)
    assert.equal((await getDailyMovies('u1')).length, 10)
  } finally {
    stand.restore()
    fresh()
  }
})

test('the profile that goes with every answer: from the member’s row and three small questions', async () => {
  const account = { id: 'u1', display_name: 'Asha', favorite_movie_id: 1, top_movie_ids: [1, 2], hated_movie_ids: [4] }
  const stand = useMemoryDatabase(supabase, {
    users: [account],
    movies: TEN.map((id) => film(id)),
    user_ratings: [
      { user_id: 'u1', movie_id: 1, rating: 'love', movies: { title: 'Film 1', year: 2001 } },
      { user_id: 'u1', movie_id: 4, rating: 'hate', movies: { title: 'Film 4', year: 2004 } },
      { user_id: 'u1', movie_id: 5, rating: 'skip', movies: { title: 'Film 5', year: 2005 } }
    ]
  })
  try {
    const user = await getUserProfile('u1', { account })
    assert.deepEqual([user.loved, user.hated], [['Film 1 (2001)'], ['Film 4 (2004)']])
    assert.deepEqual(user.favorite, { id: 1, title: 'Film 1 (2001)', name: 'Film 1', year: 2001, genres: ['Drama'] })
    assert.deepEqual([user.topFilms.map((f) => f.id), user.hatedFilms.map((f) => f.id)], [[1, 2], [4]])
    assert.equal(stand.log.some((entry) => entry.table === 'users'), false, 'the row was read with the sign-in')
    assert.ok(stand.log.length <= 2)
    assert.deepEqual(await getUserProfile('u1'), user, 'the same without the row')
    assert.equal(await getUserProfile('nobody'), null)
  } finally {
    stand.restore()
  }
})

test('the list of chats: each with its latest message and what is unread, in as many questions for one chat as for forty', async () => {
  const people = Array.from({ length: 40 }, (_, i) => `p${i}`)
  const at = (minute) => new Date(Date.UTC(2026, 11, 31, 10, minute)).toISOString()
  const messages = people.flatMap((p, i) => [
    { id: `${p}-1`, conversation_id: `c-${p}`, sender_id: p, body: 'first', created_at: at(1), read_at: at(2) },
    { id: `${p}-2`, conversation_id: `c-${p}`, sender_id: i % 2 ? 'u1' : p, body: `latest ${i}`, created_at: at(10), read_at: null }
  ])
  const questions = async (count) => {
    const some = people.slice(0, count)
    const stand = useMemoryDatabase(supabase, {
      users: [{ id: 'u1', is_active: true }, ...some.map((id) => ({ id, display_name: id, is_active: true, deleted_at: null }))],
      matches: some.map((p) => ({ id: `m-${p}`, user_a: 'u1', user_b: p, user_a_intro_sent: true, user_b_intro_sent: true, updated_at: at(1), created_at: at(0) })),
      conversations: some.map((p) => ({ id: `c-${p}`, match_id: `m-${p}`, messages: messages.filter((m) => m.conversation_id === `c-${p}`) })),
      messages,
      blocks: []
    })
    try {
      return { chats: await getConversationsForUser('u1'), asked: stand.log.length }
    } finally {
      stand.restore()
    }
  }
  const one = await questions(1)
  const many = await questions(40)
  assert.equal(many.chats.length, 40)
  assert.equal(many.asked, one.asked)
  const text = JSON.stringify(many.chats)
  assert.ok(text.includes('latest 39') && !text.includes('"first"'))
  const unread = many.chats.reduce((sum, chat) => sum + (chat.unreadCount ?? chat.unread ?? 0), 0)
  assert.equal(unread, 20, 'only what the others wrote and is not read yet')
})

test('the launch status doesn’t count every member; only the admin’s question does', async () => {
  const stand = useMemoryDatabase(supabase, { platform_settings: [{ id: 1, male_target: 2, female_target: 2, country_target: 2, open_countries: [], dating_launched_at: null }], users: [] })
  try {
    invalidatePlatformStatus()
    const status = await getPlatformStatus()
    assert.equal(stand.log.some((entry) => entry.table === 'users'), false)
    assert.equal('maleCount' in status, false)
    assert.equal((await getPlatformStatus({ fresh: true })).maleCount, 0)
  } finally {
    stand.restore()
    invalidatePlatformStatus()
  }
})

test('a database that doesn’t answer ends the request; pictures get longer', async () => {
  const limits = []
  const original = AbortSignal.timeout
  AbortSignal.timeout = (ms) => (limits.push(ms), AbortSignal.abort(new DOMException('too long', 'TimeoutError')))
  const never = (_, { signal }) => new Promise((resolve, reject) => (signal.aborted ? reject(signal.reason) : signal.addEventListener('abort', () => reject(signal.reason))))
  try {
    await assert.rejects(fetchInTime('https://x.supabase.co/rest/v1/movies', {}, never), { name: 'TimeoutError' })
    await assert.rejects(fetchInTime('https://x.supabase.co/storage/v1/object/avatars/a.jpg', { signal: new AbortController().signal }, never), { name: 'TimeoutError' })
    assert.deepEqual(limits, [DATABASE_WAIT_MS, STORAGE_WAIT_MS])
  } finally {
    AbortSignal.timeout = original
  }
  assert.equal((await fetchInTime('https://x/rest/v1/movies', {}, async () => new Response('ok'))).status, 200)
})
