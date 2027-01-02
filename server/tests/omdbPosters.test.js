import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
process.env.OMDB_API_KEY = 'test-key'

const posters = await import('../lib/films/omdbPosters.js')
const { posterUrl } = await import('../lib/films/filmFeatures.js')

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const LINK = (id) => `https://m.media-amazon.com/images/M/${id}._V1_SX300.jpg`

// Stand-ins for www.omdbapi.com and IMDb's image host:
// tt0000001 has a poster, tt0000002 has "N/A", tt0000004 is unknown to OMDb, tt0000005's image link is dead,
// tt0000009 is answered with "Request limit reached!".
function fakeOmdb() {
  const lookups = []
  const images = []
  const fetchImpl = async (url) => {
    const u = new URL(url)
    if (u.hostname === 'www.omdbapi.com') {
      const id = u.searchParams.get('i')
      lookups.push(id)
      const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
      if (id === 'tt0000002') return json({ Response: 'True', Title: 'No Art', Poster: 'N/A' })
      if (id === 'tt0000004') return json({ Response: 'False', Error: 'Incorrect IMDb ID.' })
      if (id === 'tt0000009') return json({ Response: 'False', Error: 'Request limit reached!' }, 401)
      return json({ Response: 'True', Title: 'Film', Poster: LINK(id) })
    }
    images.push(url)
    if (url.includes('tt0000005')) return new Response('gone', { status: 404 })
    return new Response(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } })
  }
  return { lookups, images, fetchImpl }
}

function configure(omdb, extra = {}) {
  const store = posters.memoryPosterStore()
  posters.configureOmdbPosters({ apiKey: 'test-key', baseUrl: 'https://api.example.com/', secret: 's3cret-for-tests', fetchImpl: omdb.fetchImpl, store, ...extra })
  return store
}

test('unconfigured or switched off, no OMDb poster URLs are made', () => {
  posters.configureOmdbPosters({})
  assert.equal(posters.omdbPosterUrl('tt0111161'), null)
  assert.equal(posters.configureOmdbPosters({ apiKey: 'k', baseUrl: 'https://x', secret: 's', enabled: false }), false)
  assert.equal(posters.omdbPosterUrl('tt0111161'), null)
  assert.equal(posters.validPosterSignature('tt0111161', 'anything'), false)
})

test('poster URLs are signed per film and point at our API, never at OMDb with the key', () => {
  configure(fakeOmdb())
  const url = posters.omdbPosterUrl('tt0111161')
  assert.match(url, /^https:\/\/api\.example\.com\/api\/v1\/posters\/tt0111161\.jpg\?s=[\w-]{16}&w=500$/)
  assert.ok(!url.includes('test-key'))
  const sig = new URL(url).searchParams.get('s')
  assert.equal(posters.validPosterSignature('tt0111161', sig), true)
  assert.equal(posters.validPosterSignature('tt0111162', sig), false, 'a signature only opens its own film')
  assert.equal(posters.validPosterSignature('tt0111161', sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A')), false)
  assert.equal(posters.omdbPosterUrl('nm0000001'), null, 'only IMDb film ids')
  assert.equal(posters.omdbPosterUrl('tt1; drop'), null)
})

test('only https links on IMDb image hosts are fetched, at a crisper width', () => {
  assert.equal(posters.posterImageUrl(LINK('tt1')), 'https://m.media-amazon.com/images/M/tt1._V1_SX600.jpg')
  const cut = (how) => `https://m.media-amazon.com/images/M/MV5Ab@._V1_${how}.jpg`
  for (const how of ['QL75_UX380_CR0,0,380,562_', 'QL75_UY562_CR35,0,380,562_', 'SX300', '']) assert.equal(posters.posterImageUrl(cut(how)), cut('SX600'), `the whole picture, not 380 points of it: ${how}`)
  assert.equal(posters.posterImageUrl('http://m.media-amazon.com/x.jpg'), null)
  assert.equal(posters.posterImageUrl('https://evil.example/m.media-amazon.com.jpg'), null)
  assert.equal(posters.posterImageUrl('https://169.254.169.254/latest'), null)
  assert.equal(posters.posterImageUrl('N/A'), null)
})

test('each film is looked up once and its link kept; a burst of requests makes one lookup', async () => {
  const omdb = fakeOmdb()
  const store = configure(omdb)
  const [a, b] = await Promise.all([posters.getOmdbPoster('tt0000001'), posters.getOmdbPoster('tt0000001')])
  assert.deepEqual(a.body, JPEG)
  assert.equal(a.type, 'image/jpeg')
  assert.equal(b, a)
  assert.deepEqual(omdb.lookups, ['tt0000001'])
  assert.equal(omdb.images[0], 'https://m.media-amazon.com/images/M/tt0000001._V1_SX500.jpg')
  assert.equal(store.rows.get('tt0000001').source_url, 'https://m.media-amazon.com/images/M/tt0000001._V1_SX600.jpg')

  // After a restart the image is gone from memory, but the stored link means no new OMDb lookup.
  posters.configureOmdbPosters({ apiKey: 'test-key', baseUrl: 'https://api.example.com', secret: 's3cret-for-tests', fetchImpl: omdb.fetchImpl, store })
  assert.deepEqual((await posters.getOmdbPoster('tt0000001')).body, JPEG)
  assert.deepEqual(omdb.lookups, ['tt0000001'])
  assert.equal(omdb.images.length, 2)
})

test('films without a poster are remembered; a dead link is dropped; refusals are never stored', async () => {
  const omdb = fakeOmdb()
  const store = configure(omdb)
  const now = Date.now()
  assert.equal(await posters.getOmdbPoster('tt0000002', now), null)
  assert.equal(await posters.getOmdbPoster('tt0000004', now), null)
  assert.equal(store.rows.get('tt0000002').source_url, null)
  assert.equal(store.rows.get('tt0000004').source_url, null)
  assert.equal(await posters.getOmdbPoster('tt0000002', now + 60_000), null)
  assert.deepEqual(omdb.lookups, ['tt0000002', 'tt0000004'])
  // Two days later memory forgets, but the stored "no poster" holds for three days.
  assert.equal(await posters.getOmdbPoster('tt0000002', now + 2 * 86_400_000), null)
  assert.deepEqual(omdb.lookups, ['tt0000002', 'tt0000004'])
  assert.equal(await posters.getOmdbPoster('tt0000002', now + 4 * 86_400_000), null)
  assert.equal(omdb.lookups.length, 3, 'asked again after three days')

  assert.equal(await posters.getOmdbPoster('tt0000005', now), null)
  assert.equal(store.rows.get('tt0000005').source_url, null, 'a link that 404s is dropped')

  await assert.rejects(posters.getOmdbPoster('tt0000009', now), /limit reached/i)
  await assert.rejects(posters.getOmdbPoster('tt0000009', now), /limit reached/i)
  assert.equal(store.rows.has('tt0000009'), false, 'a used-up quota is retried later, not stored as "no poster"')
})

test('a broken store never breaks posters', async () => {
  const omdb = fakeOmdb()
  const warnings = []
  configure(omdb, {
    store: { get: async () => { throw new Error('db down') }, put: async () => { throw new Error('db down') } },
    logger: { warn: (message) => warnings.push(message) }
  })
  assert.deepEqual((await posters.getOmdbPoster('tt0000001')).body, JPEG)
  assert.deepEqual(warnings, ['Poster link read failed', 'Poster link write failed'])
})

test('posterUrl prefers the free public-domain poster, then OMDb by IMDb id, else none', () => {
  configure(fakeOmdb())
  assert.match(posterUrl({ title: 'Psycho', year: 1960, imdb_id: 'tt0054215' }), /wikimedia\.org/)
  assert.match(posterUrl({ title: 'Some Added Film', year: 2024, imdb_id: 'tt9999999' }), /\/posters\/tt9999999\.jpg\?s=/)
  assert.equal(posterUrl({ title: 'Unknown Film', year: 2024 }), null)
  posters.configureOmdbPosters({})
  assert.equal(posterUrl({ title: 'Some Added Film', year: 2024, imdb_id: 'tt9999999' }), null)
})

test('GET /api/v1/posters serves signed posters with long caching and rejects unsigned ones', async () => {
  const realFetch = globalThis.fetch
  const omdb = fakeOmdb()
  const { supabase } = await import('../supabaseClient.js')
  const rows = new Map()
  // The film_posters table, in memory.
  supabase.from = (table) => {
    assert.equal(table, 'film_posters')
    let id = null
    const builder = {
      select: () => builder,
      eq: (_key, value) => { id = value; return builder },
      maybeSingle: async () => ({ data: rows.get(id) || null, error: null }),
      upsert: async (row) => { rows.set(row.imdb_id, row); return { error: null } }
    }
    return builder
  }
  globalThis.fetch = (url, init) => (/^https:\/\/(www\.omdbapi\.com|m\.media-amazon\.com)\//.test(String(url)) ? omdb.fetchImpl(url, init) : realFetch(url, init))
  const { createApp } = await import('../createApp.js')
  const server = createApp().listen(0)
  try {
    const base = `http://127.0.0.1:${server.address().port}`
    const path = (id) => { const u = new URL(posters.omdbPosterUrl(id)); return u.pathname + u.search }

    const ok = await realFetch(base + path('tt0000001'))
    assert.equal(ok.status, 200)
    assert.equal(ok.headers.get('content-type'), 'image/jpeg')
    assert.match(ok.headers.get('cache-control'), /public, max-age=2592000, immutable/)
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), JPEG)
    assert.ok(rows.get('tt0000001').source_url.startsWith('https://m.media-amazon.com/'))

    assert.equal((await realFetch(base + path('tt0000001').replace('/api/v1/', '/api/'))).status, 200, 'the /api prefix works too')
    assert.equal((await realFetch(`${base}/api/v1/posters/tt0000001.jpg`)).status, 404, 'unsigned')
    assert.equal((await realFetch(`${base}/api/v1/posters/tt0000001.jpg?s=AAAAAAAAAAAAAAAA`)).status, 404, 'bad signature')

    const none = await realFetch(base + path('tt0000002'))
    assert.equal(none.status, 404)
    assert.match(none.headers.get('cache-control'), /max-age=86400/)

    const down = await realFetch(base + path('tt0000009'))
    assert.equal(down.status, 502)
    assert.match(down.headers.get('cache-control'), /no-store/, 'a temporary failure is never cached by phones')
  } finally {
    server.close()
    globalThis.fetch = realFetch
  }
})

test('a stored link that is not on the picture host is never fetched', async () => {
  const store = posters.memoryPosterStore()
  const asked = []
  for (const link of ['https://10.0.0.1/private.png', 'http://m.media-amazon.com/images/M/x.jpg']) {
    posters.configureOmdbPosters({ apiKey: 'k', baseUrl: 'https://api.example.com', secret: 's', store, fetchImpl: async (url) => { asked.push(String(url)); return new Response('secret', { headers: { 'content-type': 'image/png' } }) } })
    await store.put('tt0000077', link)
    assert.equal(await posters.getOmdbPoster('tt0000077'), null)
  }
  assert.deepEqual(asked, [])
  assert.equal(store.rows.get('tt0000077').source_url, null)
})
