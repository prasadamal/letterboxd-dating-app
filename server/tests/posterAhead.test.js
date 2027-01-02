import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const posters = await import('../lib/films/omdbPosters.js')
const { createPosterAhead, posterIdsDue } = await import('../services/posterAheadService.js')

const NOW = Date.parse('2027-01-10T00:00:00Z')
const DAY = 86_400_000
const at = (days) => new Date(NOW - days * DAY).toISOString()
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function configure(fetchImpl = async () => json({}), extra = {}) {
  const store = posters.memoryPosterStore()
  posters.configureOmdbPosters({ apiKey: 'omdb-key', tmdbKey: 'tmdb-key', baseUrl: 'https://api.example.com', secret: 's3cret-for-tests', fetchImpl, store, ...extra })
  return store
}

const film = (id, popularity, imdb_id = null) => ({ id, title: `Film ${id}`, year: 2024, imdb_id, popularity })

test('looked up first: old blurred posters, then films never looked up, then those without one; the best known first', () => {
  configure()
  const films = [
    film(1, 10, 'tt0000001'), film(2, 90, 'tt0000002'), film(3, 50), film(4, 99, 'tt0000004'),
    film(5, 99, 'tt0000005'), film(6, 99, 'tt0000006'), film(7, 1, 'tt0000007'), film(8, 99, 'tt0000008'), film(9, 99, 'tt0000002'),
    { id: 10, title: 'Psycho', year: 1960, imdb_id: 'tt0054215', popularity: 100 }
  ]
  const old = 'https://m.media-amazon.com/images/M/x._V1_SX600.jpg'
  const rows = [
    { imdb_id: 'tt0000004', source_url: 'https://image.tmdb.org/t/p/w500/fineposter.jpg', checked_at: at(5) },
    { imdb_id: 'tt0000005', source_url: null, checked_at: at(4) },
    { imdb_id: 'tt0000006', source_url: null, checked_at: at(1) },
    { imdb_id: 'tt0000007', source_url: old, checked_at: at(20) },
    { imdb_id: 'tt0000008', source_url: old, checked_at: at(1) }
  ]
  assert.deepEqual(posterIdsDue(films, rows, NOW), ['tt0000007', 'tt0000002', 'f3', 'tt0000001', 'tt0000005'])
})

test('one server at a time, a limited number each, and it is through when every film has an answer', async () => {
  const all = Array.from({ length: 7 }, (_, i) => `tt000000${i}`)
  const looked = []
  const calls = []
  let mine = true
  const store = { claim: async () => mine, finish: async () => calls.push('finish'), due: async () => all.filter((id) => !looked.includes(id)) }
  const ahead = createPosterAhead({ store, look: async (id) => { looked.push(id) }, filmsARun: 4, atOnce: 2 })
  assert.deepEqual(await ahead.run(), { status: 'done', found: 4, left: 3 })
  assert.deepEqual(looked, all.slice(0, 4))
  assert.deepEqual(calls, [], 'there is more to do in two minutes')
  assert.deepEqual(await ahead.run(), { status: 'done', found: 3, left: 0 })
  assert.deepEqual(calls, ['finish'])
  mine = false
  assert.deepEqual(await ahead.run(), { status: 'not-now' })
  assert.equal(looked.length, 7)
})

test('it stops when nobody answers, when its time is up, and never breaks a request', async () => {
  const all = Array.from({ length: 50 }, (_, i) => `tt00000${10 + i}`)
  const store = { claim: async () => true, finish: async () => { throw new Error('not through') }, due: async () => all }
  let asked = 0
  const down = createPosterAhead({ store, look: async () => { asked++; throw new Error('down') }, atOnce: 1 })
  assert.deepEqual(await down.run(), { status: 'done', found: 0, left: 50 })
  assert.equal(asked, 5)

  let clock = 0
  const slow = createPosterAhead({ store, look: async () => { clock += 1000 }, atOnce: 1, maxMs: 3000, now: () => clock })
  assert.deepEqual(await slow.run(), { status: 'done', found: 3, left: 47 })

  const lines = []
  const broken = createPosterAhead({ store: { ...store, claim: async () => { throw new Error('secret detail') } }, look: async () => {}, log: (line) => lines.push(line) })
  assert.deepEqual(await broken.run(), { status: 'failed' })
  assert.ok(!lines.join().includes('secret detail'))
})

test('a poster found ahead is there for the first person without a lookup; OMDb is not asked in TMDB’s place', async () => {
  const asked = []
  let down = false
  const fetchImpl = async (url) => {
    const { hostname, pathname } = new URL(url)
    asked.push(hostname)
    if (hostname === 'image.tmdb.org') return new Response(Buffer.from([1]), { headers: { 'content-type': 'image/jpeg' } })
    if (hostname === 'www.omdbapi.com') return json({ Response: 'False', Error: 'Incorrect IMDb ID.' })
    if (down) return json({}, 500)
    return json({ movie_results: pathname.endsWith('tt0000001') ? [{ poster_path: '/wideposter.jpg' }] : [] })
  }
  const store = configure(fetchImpl)
  assert.equal(await posters.findPosterAhead('tt0000001'), 'https://image.tmdb.org/t/p/w500/wideposter.jpg')
  assert.deepEqual(asked, ['api.themoviedb.org'], 'the picture itself waits until somebody looks')
  asked.length = 0
  assert.ok(await posters.getOmdbPoster('tt0000001'))
  assert.deepEqual(asked, ['image.tmdb.org'])

  assert.equal(await posters.findPosterAhead('tt0000002'), null)
  assert.equal(store.rows.get('tt0000002').source_url, null)
  down = true
  asked.length = 0
  await assert.rejects(posters.findPosterAhead('tt0000003'), /could not be asked/)
  assert.deepEqual(asked, ['api.themoviedb.org'])
  assert.equal(store.rows.has('tt0000003'), false)
  posters.configureOmdbPosters({})
  assert.equal(await posters.findPosterAhead('tt0000001'), null, 'switched off')
})

test('films OMDb does not know, or says nothing about, never hold up the others', async () => {
  let refusal = 'Error getting data.'
  const fetchImpl = async (url) => {
    const { hostname, pathname } = new URL(url)
    if (hostname === 'www.omdbapi.com') return json({ Response: 'False', Error: refusal }, refusal === 'Request limit reached!' ? 401 : 200)
    return json({ movie_results: pathname.endsWith('tt0000020') ? [{ poster_path: '/lastinline.jpg' }] : [] })
  }
  const films = Array.from({ length: 21 }, (_, i) => `tt00000${String(i).padStart(2, '0')}`)
  for (refusal of ['Error getting data.', 'Request limit reached!']) {
    const store = configure(fetchImpl)
    const ahead = createPosterAhead({
      store: { claim: async () => true, finish: async () => {}, due: async () => films.filter((id) => !posters.posterKnown(store.rows.get(id))) },
      look: (id) => posters.findPosterAhead(id)
    })
    assert.deepEqual(await ahead.run(), { status: 'done', found: 21, left: 0 }, refusal)
    assert.equal(store.rows.get('tt0000020').source_url, 'https://image.tmdb.org/t/p/w500/lastinline.jpg')
    assert.equal(store.rows.get('tt0000000').source_url, null)
  }

  // Somebody who looks at one gets "there is none", not an error that is asked again and again.
  refusal = 'Error getting data.'
  configure(fetchImpl)
  assert.equal(await posters.getOmdbPoster('tt0000003'), null)
  refusal = 'Request limit reached!'
  await assert.rejects(posters.getOmdbPoster('tt0000004'), /OMDb lookup refused/)
})

test('a poster OMDb gave before stays while OMDb says nothing', async () => {
  const store = configure(async (url) => (new URL(url).hostname === 'www.omdbapi.com' ? json({ Response: 'False', Error: 'Request limit reached!' }, 401) : json({ movie_results: [] })))
  const old = 'https://m.media-amazon.com/images/M/x._V1_SX600.jpg'
  await store.put('tt0000001', old, new Date(NOW - 40 * DAY))
  assert.equal(await posters.findPosterAhead('tt0000001', NOW), old)
  assert.equal(store.rows.get('tt0000001').source_url, old)
})

test('five failures in a row stop a round, five here and there do not', async () => {
  const all = Array.from({ length: 30 }, (_, i) => i)
  const store = { claim: async () => true, finish: async () => {}, due: async () => all }
  const shaky = createPosterAhead({ store, look: async (i) => { if (i % 3 === 0) throw new Error('once') }, atOnce: 1 })
  assert.deepEqual(await shaky.run(), { status: 'done', found: 20, left: 10 })
})
