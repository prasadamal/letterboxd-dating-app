import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const posters = await import('../lib/films/omdbPosters.js')
const { createTmdb, sameOnTmdb } = await import('../lib/films/tmdbPosters.js')
const { posterUrl } = await import('../lib/films/filmFeatures.js')
const { needsLink } = await import('../jobs/linkFilmsJob.js')

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const DAY = 86_400_000
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// Stand-ins for api.themoviedb.org, www.omdbapi.com and the two picture hosts. `tmdb` and `omdb` are what they know by IMDb id,
// `search` what TMDB answers to a name; `down.tmdb` and `down.omdb` switch one of them off.
function fakeWorld({ tmdb = {}, omdb = {}, search = {} } = {}) {
  const world = { asked: [], images: [], requests: [], down: {} }
  world.fetchImpl = async (url, options) => {
    const u = new URL(url)
    if (u.hostname === 'api.themoviedb.org') {
      world.requests.push({ url: u, headers: options.headers })
      if (world.down.tmdb) return json({ status_message: 'down' }, world.down.tmdb)
      if (u.pathname.startsWith('/3/find/')) {
        const id = u.pathname.split('/').pop()
        world.asked.push(`tmdb ${id}`)
        return json({ movie_results: id in tmdb ? [{ id: 1, poster_path: tmdb[id] }] : [], tv_results: [] })
      }
      const name = u.searchParams.get('query')
      world.asked.push(`tmdb "${name}" ${u.searchParams.get('primary_release_year') || 'any year'}`)
      return json({ results: search[name] || [] })
    }
    if (u.hostname === 'www.omdbapi.com') {
      const id = u.searchParams.get('i')
      world.asked.push(`omdb ${id}`)
      if (world.down.omdb) return json({ Response: 'False', Error: 'Request limit reached!' }, 401)
      return json(omdb[id] ? { Response: 'True', Poster: omdb[id] } : { Response: 'False', Error: 'Incorrect IMDb ID.' })
    }
    world.images.push(String(url))
    return new Response(JPEG, { headers: { 'content-type': 'image/jpeg' } })
  }
  return world
}

const IMDB = (id) => `https://m.media-amazon.com/images/M/${id}._V1_SX600.jpg`
// The picture as it is fetched when nobody names a width.
const FETCHED = (link) => link.replace('_SX600.', '_SX500.')
const TMDB = (name, width = 500) => `https://image.tmdb.org/t/p/w${width}/${name}.jpg`

function configure(world, extra = {}) {
  const store = extra.store || posters.memoryPosterStore()
  posters.configureOmdbPosters({ apiKey: 'omdb-key', tmdbKey: 'tmdb-key', baseUrl: 'https://api.example.com', secret: 's3cret-for-tests', fetchImpl: world.fetchImpl, ...extra, store })
  return store
}

const film = (more) => ({ title: 'Ram', year: 2027, origin_language: 'Malayalam', search_terms: 'ram', ...more })
const entry = (more) => ({ title: 'Ram', original_title: 'റാം', original_language: 'ml', release_date: '2027-05-01', poster_path: '/ramposter.jpg', ...more })

test('TMDB is asked first, and OMDb only for what TMDB has no poster of', async () => {
  const world = fakeWorld({ tmdb: { tt0000001: '/firstposter.jpg', tt0000002: null }, omdb: { tt0000001: IMDB('one'), tt0000002: IMDB('two') } })
  const store = configure(world)
  assert.deepEqual((await posters.getOmdbPoster('tt0000001')).body, JPEG)
  assert.deepEqual(world.asked, ['tmdb tt0000001'])
  assert.equal(store.rows.get('tt0000001').source_url, TMDB('firstposter'))
  await posters.getOmdbPoster('tt0000002')
  await posters.getOmdbPoster('tt0000003')
  assert.deepEqual(world.asked.slice(1), ['tmdb tt0000002', 'omdb tt0000002', 'tmdb tt0000003', 'omdb tt0000003'])
  assert.equal(store.rows.get('tt0000002').source_url, IMDB('two'))
  assert.equal(store.rows.get('tt0000003').source_url, null)
  assert.deepEqual(world.images, [TMDB('firstposter'), FETCHED(IMDB('two'))])
})

test('one key is enough, either of TMDB’s two, and it is never in an address the apps or the logs get', async () => {
  const world = fakeWorld({ tmdb: { tt0000001: '/firstposter.jpg' } })
  const warnings = []
  const logger = { warn: (...words) => warnings.push(JSON.stringify(words)) }
  configure(world, { apiKey: null, logger })
  assert.ok(!posters.omdbPosterUrl('tt0000001').includes('tmdb-key'))
  await posters.getOmdbPoster('tt0000001')
  assert.equal(world.requests[0].url.searchParams.get('api_key'), 'tmdb-key')
  assert.equal(world.requests[0].headers.authorization, undefined)

  const long = 'x'.repeat(200)
  configure(world, { apiKey: null, tmdbKey: long, logger })
  await posters.getOmdbPoster('tt0000001', Date.now())
  await posters.getOmdbPoster('tt0000044')
  assert.equal(world.requests.at(-1).url.searchParams.get('api_key'), null)
  assert.equal(world.requests.at(-1).headers.authorization, `Bearer ${long}`)

  world.down.tmdb = 401
  await assert.rejects(posters.getOmdbPoster('tt0000045'), (error) => !error.message.includes(long) && error.status === 503)
  assert.ok(warnings.length && warnings.every((line) => !line.includes(long)))
})

test('a film without an IMDb id gets an address by our own number, and TMDB is asked by its name', async () => {
  const world = fakeWorld({ search: { Ram: [entry()] } })
  const store = configure(world)
  store.films.set(3010, film())
  const url = new URL(posterUrl({ id: 3010, ...film() }))
  assert.equal(url.pathname, '/api/v1/posters/f3010.jpg')
  assert.equal(posters.validPosterSignature('f3010', url.searchParams.get('s')), true)
  assert.equal(posters.validPosterSignature('f3011', url.searchParams.get('s')), false)
  assert.deepEqual((await posters.getOmdbPoster('f3010')).body, JPEG)
  assert.equal(store.rows.get('f3010').source_url, TMDB('ramposter'))
  assert.equal(await posters.getOmdbPoster('f3999'), null, 'a number we have no film for')
  assert.ok(!world.asked.some((line) => line.startsWith('omdb')), 'OMDb can only be asked by IMDb id')

  assert.equal(posterUrl({ title: 'Ram', year: 2027 }), null, 'no number, no address')
  assert.equal(needsLink({ id: 3010, source: 'catalog', ...film() }), true, 'such a film is still looked up on Wikidata')
  configure(world, { tmdbKey: null })
  assert.equal(posterUrl({ id: 3010, ...film() }), null, 'without TMDB nobody can be asked by name')
  configure(world, { tmdbEnabled: false })
  assert.equal(posterUrl({ id: 3010, ...film() }), null, 'TMDB_POSTERS=off')
})

test('only the right film’s poster is taken: name, language and year', () => {
  const same = (results, more = {}) => sameOnTmdb(results, film(more), 2027)?.poster_path || null
  assert.equal(same([entry({ original_language: 'te', poster_path: '/telugu.jpg' }), entry()]), '/ramposter.jpg')
  assert.equal(same([entry({ original_language: 'te' })]), null, 'another language')
  assert.equal(same([entry({ release_date: '2019-01-01' })]), null, 'another year')
  assert.equal(same([entry({ title: 'Ram Lakhan', original_title: 'Ram Lakhan' })]), null, 'another name')
  assert.equal(same([entry({ release_date: '2028-01-01', poster_path: '/next.jpg' }), entry()]), '/ramposter.jpg', 'its own year first')
  assert.equal(same([entry({ release_date: '2028-01-01' })]), '/ramposter.jpg', 'the year beside it')
  assert.equal(same([entry({ release_date: '' })]), '/ramposter.jpg', 'not out yet, no date there')
  assert.equal(same([entry({ release_date: '' })], { year: 2019 }), null, 'a film that is out has a date')
  assert.equal(same([entry(), entry({ poster_path: '/other.jpg' })]), null, 'two that fit equally well are none')
  assert.equal(same([entry({ title: 'Kathanar – The Wild Sorcerer' })], { title: 'Kathanar: The Wild Sorcerer', search_terms: 'kathanar: the wild sorcerer' }), '/ramposter.jpg')
  assert.equal(same([entry({ title: 'Padayatra', original_title: '' })], { title: 'Padayaatra', search_terms: 'padayaatra' }), '/ramposter.jpg', 'another spelling, same year')
  assert.equal(same([entry({ title: 'Padayatra', original_title: '', release_date: '2028-02-01' })], { title: 'Padayaatra', search_terms: 'padayaatra' }), null, 'another spelling, other year')
  assert.equal(same([entry({ original_language: 'bn' })], { origin_language: 'Bengali' }), '/ramposter.jpg')
  assert.equal(same([entry({ original_language: 'zh' })], { origin_language: 'Mandarin' }), '/ramposter.jpg')
  assert.equal(same([entry()], { origin_language: '' }), '/ramposter.jpg', 'we do not know the language')
})

test('a name is looked up in its year, then in any, then by the film’s other names; a series is not taken for a film', async () => {
  const world = fakeWorld({ search: { 'grandfather': [entry({ title: 'Grandfather', original_title: 'മുത്തച്ഛൻ' })] } })
  const tmdb = createTmdb({ key: 'k', fetchImpl: world.fetchImpl })
  assert.equal(await tmdb.byName(film({ title: 'Muthachan', search_terms: 'muthachan | grandfather' })), TMDB('ramposter'))
  assert.deepEqual(world.asked, ['tmdb "Muthachan" 2027', 'tmdb "Muthachan" any year', 'tmdb "grandfather" 2027'])
  world.asked.length = 0
  assert.equal(await tmdb.byName({ title: 'The Last Dance', year: 2020, origin_language: 'English' }), null)
  assert.deepEqual(world.asked, [])
})

test('a missing poster is asked for again after three days: announced films get theirs any day', async () => {
  const known = {}
  const world = fakeWorld({ tmdb: known })
  const store = configure(world, { apiKey: null })
  const now = Date.now()
  assert.equal(await posters.getOmdbPoster('tt0000011', now), null)
  assert.equal(await posters.getOmdbPoster('tt0000011', now + 2 * DAY), null)
  assert.equal(world.asked.length, 1)
  known.tt0000011 = '/newposter.jpg'
  assert.deepEqual((await posters.getOmdbPoster('tt0000011', now + 4 * DAY)).body, JPEG)
  assert.equal(store.rows.get('tt0000011').source_url, TMDB('newposter'))
})

test('while TMDB does not answer, OMDb helps out, an old poster stays, and "none" is never stored', async () => {
  const world = fakeWorld({ omdb: { tt0000021: IMDB('help') } })
  const store = configure(world)
  const now = Date.now()
  world.down.tmdb = 500
  assert.deepEqual((await posters.getOmdbPoster('tt0000021', now)).body, JPEG)
  await assert.rejects(posters.getOmdbPoster('tt0000022', now), /could not be asked/)
  assert.equal(store.rows.has('tt0000022'), false)

  // A poster from OMDb, a month later: TMDB is asked whether it has one. Nobody answers: it stays.
  await store.put('tt0000023', IMDB('old'), new Date(now - 31 * DAY))
  world.down.omdb = true
  assert.deepEqual((await posters.getOmdbPoster('tt0000023', now)).body, JPEG)
  assert.equal(world.images.at(-1), FETCHED(IMDB('old')))
})

test('nothing of TMDB’s is kept longer than six months, or used once it is switched off', async () => {
  const world = fakeWorld({ tmdb: { tt0000031: '/newposter.jpg' }, omdb: { tt0000033: IMDB('instead') } })
  const store = configure(world)
  const now = Date.now()
  await store.put('tt0000031', TMDB('oldposter'), new Date(now - 139 * DAY))
  await posters.getOmdbPoster('tt0000031', now)
  assert.equal(world.images.at(-1), TMDB('oldposter'))
  configure(world, { store })
  await posters.getOmdbPoster('tt0000031', now + 2 * DAY)
  assert.equal(store.rows.get('tt0000031').source_url, TMDB('newposter'))

  await store.put('tt0000032', TMDB('oldposter'), new Date(now - 151 * DAY))
  world.down.tmdb = 500
  await assert.rejects(posters.getOmdbPoster('tt0000032', now))

  await store.put('tt0000033', TMDB('oldposter'), new Date(now))
  configure(world, { store, tmdbEnabled: false })
  await posters.getOmdbPoster('tt0000033', now)
  assert.equal(world.images.at(-1), FETCHED(IMDB('instead')))
})

test('of TMDB’s host only its poster pictures are fetched', () => {
  assert.equal(posters.posterImageUrl(TMDB('firstposter')), TMDB('firstposter'))
  for (const link of ['http://image.tmdb.org/t/p/w500/firstposter.jpg', 'https://image.tmdb.org.evil.example/t/p/w500/firstposter.jpg', 'https://image.tmdb.org/other/firstposter.jpg', 'https://image.tmdb.org/t/p/w500/../../x.jpg', 'https://image.tmdb.org/t/p/w500/firstposter.jpg?u=1']) {
    assert.equal(posters.posterImageUrl(link), null, link)
  }
  posters.configureOmdbPosters({})
})

test('the database takes posters by our own number, forgets the "nobody has one" and keeps the rest', async () => {
  const db = new PGlite()
  const sql = (name) => readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')
  const ids = async () => (await db.query('SELECT imdb_id FROM film_posters ORDER BY 1')).rows.map((row) => row.imdb_id)
  const add = (id, url = 'https://m.media-amazon.com/x.jpg') => db.query('INSERT INTO film_posters (imdb_id, source_url) VALUES ($1, $2)', [id, url])
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;')
    await db.exec(await sql('20261206120000_film_posters'))
    await add('tt0000001')
    await add('tt0000002', null)
    await assert.rejects(add('f3010'), /check/)
    const migration = await sql('20270102100000_posters_by_name')
    await db.exec(migration)
    await db.exec(migration) // Safe to reapply.
    assert.deepEqual(await ids(), ['tt0000001'])
    await add('f3010')
    for (const wrong of ['3010', 'f', 'fx1', 'nm0000001', 'f3010; drop']) await assert.rejects(add(wrong), /check/, wrong)
    assert.deepEqual(await ids(), ['f3010', 'tt0000001'])
  } finally {
    await db.close()
  }
})

test('each place gets the width it asks for, from TMDB and from OMDb; the card of the day the largest', async () => {
  const world = fakeWorld({ tmdb: { tt0000041: '/wideposter.jpg' }, omdb: { tt0000042: 'https://m.media-amazon.com/images/M/old._V1_QL75_UX380_CR0,0,380,562_.jpg' } })
  configure(world)
  for (const width of [185, 780]) await posters.getOmdbPoster('tt0000041', Date.now(), width)
  assert.deepEqual(world.images, [TMDB('wideposter', 185), TMDB('wideposter', 780)])
  assert.deepEqual(world.asked, ['tmdb tt0000041'], 'looked up once')
  await posters.getOmdbPoster('tt0000041', Date.now(), 780)
  assert.equal(world.images.length, 2, 'still in memory')
  await posters.getOmdbPoster('tt0000042', Date.now(), 780)
  assert.equal(world.images.at(-1), 'https://m.media-amazon.com/images/M/old._V1_SX780.jpg')
  assert.deepEqual([posters.posterWidth('780'), posters.posterWidth('4000'), posters.posterWidth(undefined), posters.posterWidth(['780', '1'])], [780, 500, 500, 500])

  const usual = posters.omdbPosterUrl('tt0000041')
  assert.equal(posters.largePoster(usual), usual.replace('&w=500', '&w=780'))
  assert.equal(posters.largePoster('https://upload.wikimedia.org/x.jpg?w=500'), 'https://upload.wikimedia.org/x.jpg?w=500')
  assert.equal(posters.largePoster(null), null)
})

test('two places that ask for a new film at once make one lookup', async () => {
  const world = fakeWorld({ tmdb: { tt0000051: '/wideposter.jpg' } })
  configure(world)
  await Promise.all([185, 500, 780].map((width) => posters.getOmdbPoster('tt0000051', Date.now(), width)))
  assert.deepEqual(world.asked, ['tmdb tt0000051'])
  assert.equal(world.images.length, 3)
})

test('an old poster is shown at once while TMDB is asked for a better one, and kept by phones for an hour only', async () => {
  const world = fakeWorld({ tmdb: { tt0000061: '/betterposter.jpg' } })
  const store = configure(world)
  const before = Date.parse('2026-12-20T00:00:00Z')
  await store.put('tt0000061', IMDB('old'), new Date(before))
  let answer
  const slow = new Promise((resolve) => { answer = resolve })
  const { fetchImpl } = world
  configure({ fetchImpl: async (url, options) => { if (String(url).includes('api.themoviedb.org')) await slow; return fetchImpl(url, options) } }, { store })
  const first = await posters.getOmdbPoster('tt0000061')
  assert.equal(first.lasting, false)
  assert.deepEqual(world.images, [FETCHED(IMDB('old'))], 'nobody waited for TMDB')
  answer()
  while (store.rows.get('tt0000061').source_url !== TMDB('betterposter')) await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal((await posters.getOmdbPoster('tt0000061')).lasting, true)
  assert.equal(world.images.at(-1), TMDB('betterposter'))
})

test('a name that goes on with a subtitle at TMDB is the same film; one word is too little to go by', () => {
  const lokah = { title: 'Lokah Chapter 2', search_terms: 'lokah chapter 2' }
  const same = (results, more = lokah) => sameOnTmdb(results, film(more), 2027)?.poster_path || null
  assert.equal(same([entry({ title: 'Lokah Chapter 2: Michael', original_title: 'ലോക', release_date: '' })]), '/ramposter.jpg')
  assert.equal(same([entry({ title: 'Lokah Chapter 2 – Michael', original_title: '' })]), '/ramposter.jpg')
  assert.equal(same([entry({ title: 'Lokah: Chapter 3 - Charlie', original_title: '' })]), null, 'the next part')
  assert.equal(same([entry({ title: 'Lokah Chapter 2: Michael', original_language: 'hi' })]), null, 'another language')
  assert.equal(same([entry({ title: 'Lokah Chapter 2: Michael', release_date: '2019-01-01' })]), null, 'another year')
  assert.equal(same([entry({ title: 'Lokah Chapter 2: Michael' }), entry({ title: 'Lokah Chapter 2', poster_path: '/exact.jpg' })]), '/exact.jpg', 'its very name first')
  assert.equal(same([entry({ title: 'Ram: The Return', original_title: '' })], {}), null, 'one word')
  assert.equal(same([entry({ title: 'Ram-Leela', original_title: '' })], {}), null, 'a hyphen inside a name')
})
