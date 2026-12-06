import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
process.env.OMDB_API_KEY = 'test-key'

const posters = await import('../lib/films/omdbPosters.js')
const { posterUrl } = await import('../lib/films/filmFeatures.js')

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

// A stand-in for img.omdbapi.com: tt0000001 has a poster, tt0000002 has none, tt0000003 is a server error.
function fakeOmdb() {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    const id = new URL(url).searchParams.get('i')
    if (id === 'tt0000001') return new Response(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } })
    if (id === 'tt0000002') return new Response('Poster not found!', { status: 404, headers: { 'content-type': 'text/plain' } })
    return new Response('Request limit reached!', { status: 401, headers: { 'content-type': 'text/plain' } })
  }
  return { calls, fetchImpl }
}

function configure(fetchImpl, extra = {}) {
  return posters.configureOmdbPosters({ apiKey: 'test-key', baseUrl: 'https://api.example.com/', secret: 's3cret-for-tests', fetchImpl, ...extra })
}

test('unconfigured or switched off, no OMDb poster URLs are made', () => {
  posters.configureOmdbPosters({})
  assert.equal(posters.omdbPosterUrl('tt0111161'), null)
  assert.equal(configure(fakeOmdb().fetchImpl, { enabled: false }), false)
  assert.equal(posters.omdbPosterUrl('tt0111161'), null)
  assert.equal(posters.validPosterSignature('tt0111161', 'anything'), false)
})

test('poster URLs are signed per film and point at our API, never at OMDb with the key', () => {
  configure(fakeOmdb().fetchImpl)
  const url = posters.omdbPosterUrl('tt0111161')
  assert.match(url, /^https:\/\/api\.example\.com\/api\/v1\/posters\/tt0111161\.jpg\?s=[\w-]{16}$/)
  assert.ok(!url.includes('test-key'))
  const sig = new URL(url).searchParams.get('s')
  assert.equal(posters.validPosterSignature('tt0111161', sig), true)
  assert.equal(posters.validPosterSignature('tt0111162', sig), false, 'a signature only opens its own film')
  assert.equal(posters.validPosterSignature('tt0111161', sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A')), false)
  assert.equal(posters.omdbPosterUrl('nm0000001'), null, 'only IMDb film ids')
  assert.equal(posters.omdbPosterUrl('tt1; drop'), null)
})

test('a poster is fetched once, then served from memory, even for a burst of requests', async () => {
  const omdb = fakeOmdb()
  configure(omdb.fetchImpl)
  const [a, b] = await Promise.all([posters.getOmdbPoster('tt0000001'), posters.getOmdbPoster('tt0000001')])
  assert.deepEqual(a.body, JPEG)
  assert.equal(a.type, 'image/jpeg')
  assert.equal(b, a)
  await posters.getOmdbPoster('tt0000001')
  assert.equal(omdb.calls.length, 1)
  assert.match(omdb.calls[0], /^https:\/\/img\.omdbapi\.com\/\?apikey=test-key&i=tt0000001&h=\d+$/)
})

test('a film without a poster is remembered for a day; an OMDb failure is not cached', async () => {
  const omdb = fakeOmdb()
  configure(omdb.fetchImpl)
  const now = Date.now()
  assert.equal(await posters.getOmdbPoster('tt0000002', now), null)
  assert.equal(await posters.getOmdbPoster('tt0000002', now + 60_000), null)
  assert.equal(omdb.calls.length, 1)
  assert.equal(await posters.getOmdbPoster('tt0000002', now + 25 * 60 * 60 * 1000), null)
  assert.equal(omdb.calls.length, 2, 'asked again after a day')

  await assert.rejects(posters.getOmdbPoster('tt0000003'), /401/)
  await assert.rejects(posters.getOmdbPoster('tt0000003'), /401/)
  assert.equal(omdb.calls.length, 4, 'a refusal (bad key, quota) is retried on the next request')
})

test('posterUrl prefers the free public-domain poster, then OMDb by IMDb id, else none', () => {
  configure(fakeOmdb().fetchImpl)
  assert.match(posterUrl({ title: 'Psycho', year: 1960, imdb_id: 'tt0054215' }), /wikimedia\.org/)
  assert.match(posterUrl({ title: 'Some Added Film', year: 2024, imdb_id: 'tt9999999' }), /\/posters\/tt9999999\.jpg\?s=/)
  assert.equal(posterUrl({ title: 'Unknown Film', year: 2024 }), null)
  posters.configureOmdbPosters({})
  assert.equal(posterUrl({ title: 'Some Added Film', year: 2024, imdb_id: 'tt9999999' }), null)
})

test('GET /api/v1/posters serves signed posters with long caching and rejects unsigned ones', async () => {
  const realFetch = globalThis.fetch
  const omdb = fakeOmdb()
  globalThis.fetch = (url, init) => (String(url).startsWith('https://img.omdbapi.com/') ? omdb.fetchImpl(url, init) : realFetch(url, init))
  const { createApp } = await import('../createApp.js')
  const app = createApp()
  const server = app.listen(0)
  try {
    const base = `http://127.0.0.1:${server.address().port}`
    const path = (id) => new URL(posters.omdbPosterUrl(id)).pathname + new URL(posters.omdbPosterUrl(id)).search

    const ok = await realFetch(base + path('tt0000001'))
    assert.equal(ok.status, 200)
    assert.equal(ok.headers.get('content-type'), 'image/jpeg')
    assert.match(ok.headers.get('cache-control'), /public, max-age=2592000, immutable/)
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), JPEG)

    const legacy = await realFetch(base + path('tt0000001').replace('/api/v1/', '/api/'))
    assert.equal(legacy.status, 200, 'the /api prefix serves posters too')

    assert.equal((await realFetch(`${base}/api/v1/posters/tt0000001.jpg`)).status, 404, 'unsigned')
    assert.equal((await realFetch(`${base}/api/v1/posters/tt0000001.jpg?s=AAAAAAAAAAAAAAAA`)).status, 404, 'bad signature')

    const none = await realFetch(base + path('tt0000002'))
    assert.equal(none.status, 404)
    assert.match(none.headers.get('cache-control'), /max-age=86400/)

    const down = await realFetch(base + path('tt0000003'))
    assert.equal(down.status, 502)
    assert.match(down.headers.get('cache-control'), /no-store/, 'a temporary failure is never cached by phones')
  } finally {
    server.close()
    globalThis.fetch = realFetch
  }
})
