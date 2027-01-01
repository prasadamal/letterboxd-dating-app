import test from 'node:test'
import assert from 'node:assert/strict'

const { createTmdbClient, isReadToken } = await import('../lib/films/tmdb.js')
const { createTmdbSearch, createImdbFilmSearch, parseTmdbFilm, tmdbLanguage } = await import('../lib/films/tmdbFilms.js')

// Films typed into "My top 10 of 2026": TMDB first, OMDb second (lib/films/tmdbFilms.js, services/yearListService.js).

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJ0ZXN0In0.c2lnbmF0dXJl'

test('the client sends a Read Access Token as a header, an API key as a parameter, and never names either in an error', async () => {
  const seen = []
  const fetchImpl = async (url, init) => { seen.push({ url: String(url), auth: init.headers.authorization || null }); return json({ ok: true }) }
  assert.equal(createTmdbClient({}), null, 'no key, no client')
  assert.equal(createTmdbClient({ key: '  ' }), null)
  assert.equal(isReadToken(TOKEN), true)
  assert.equal(isReadToken('0123456789abcdef0123456789abcdef'), false)
  await createTmdbClient({ key: TOKEN, fetchImpl }).get('/search/movie', { query: 'x' })
  await createTmdbClient({ key: 'key-123456', fetchImpl }).get('/find/tt1')
  assert.equal(seen[0].auth, `Bearer ${TOKEN}`)
  assert.ok(!seen[0].url.includes(TOKEN))
  assert.equal(seen[1].auth, null)
  assert.match(seen[1].url, /^https:\/\/api\.themoviedb\.org\/3\/find\/tt1\?api_key=key-123456$/)

  const refused = createTmdbClient({ key: 'key-123456', fetchImpl: async () => json({ status_message: 'Invalid API key' }, 401) })
  await assert.rejects(refused.get('/x'), (error) => error.status === 401 && !error.message.includes('key-123456'))
  const gone = createTmdbClient({ key: 'key-123456', fetchImpl: async () => { throw new Error('reset key-123456') } })
  await assert.rejects(gone.get('/x'), (error) => /unreachable/.test(error.message) && !error.message.includes('key-123456'))
  assert.equal(await createTmdbClient({ key: 'key-123456', fetchImpl: async () => json({}, 404) }).get('/x'), null)
})

// TMDB's answers for films typed into "My top 10 of 2026".
const details = (more = {}) => ({
  id: 101, title: 'Modha Rathiri', original_title: 'மோதா ராத்திரி', release_date: '2026-03-14', adult: false,
  original_language: 'ta', spoken_languages: [{ iso_639_1: 'ta', english_name: 'Tamil' }],
  genres: [{ id: 35, name: 'Comedy' }, { id: 18, name: 'Drama' }], vote_count: 1204,
  external_ids: { imdb_id: 'tt42262473' }, ...more
})

test('TMDB film details read as the catalog stores them; films it shouldn\'t list are left out', () => {
  assert.deepEqual(parseTmdbFilm(details()), { imdb_id: 'tt42262473', title: 'Modha Rathiri', year: 2026, years: [2026], origin_language: 'Tamil', genres: ['Comedy', 'Drama'], popularity: 33 })
  for (const more of [{ adult: true }, { external_ids: { imdb_id: null } }, { release_date: '' }, { title: '' }, { genres: [{ name: 'TV Movie' }] }]) assert.equal(parseTmdbFilm(details(more)), null, JSON.stringify(more))
  assert.deepEqual(parseTmdbFilm(details({ genres: [{ name: 'Science Fiction' }, { name: 'Animation' }] })).genres, ['Sci-Fi', 'Animation'])
  assert.equal(tmdbLanguage({ original_language: 'cn' }), 'Cantonese')
  assert.equal(tmdbLanguage({ original_language: 'zh' }), 'Mandarin')
  assert.equal(tmdbLanguage({ original_language: 'ml' }), 'Malayalam')
  assert.equal(tmdbLanguage({ original_language: 'sv', spoken_languages: [{ iso_639_1: 'sv', english_name: 'Swedish' }] }), 'Swedish')
  assert.equal(tmdbLanguage({ original_language: 'xx' }), null)
})

function fakeTmdb(answer) {
  const asked = []
  const client = { get: async (path, params) => { asked.push({ path, ...params }); return answer(path, params) } }
  return { asked, client }
}

test('a TMDB title search finds the film of that year, or tells which year that very title is from', async () => {
  const hit = (id, title, date) => ({ id, title, original_title: title, release_date: date })
  const found = fakeTmdb((path, p) => {
    if (path === '/search/movie') return { results: p.primary_release_year ? [hit(101, 'Modha Rathiri', '2026-03-14'), hit(102, 'Something Else', '2026-01-01')] : [] }
    return details()
  })
  assert.deepEqual((await createTmdbSearch({ client: found.client })('modha rathiri', 2026)).map((film) => film.imdb_id), ['tt42262473'])
  assert.deepEqual(found.asked.filter((a) => a.path.startsWith('/movie/')).map((a) => a.path), ['/movie/101'], 'only the film that fits is opened')
  assert.equal(found.asked.find((a) => a.path === '/search/movie').include_adult, 'false')

  const older = fakeTmdb((path, p) => {
    if (path === '/search/movie') return { results: p.primary_release_year ? [] : [hit(7, 'Modha Rathiri', '2024-05-01')] }
    return details({ id: 7, release_date: '2024-05-01', external_ids: { imdb_id: 'tt7777777' } })
  })
  const [film] = await createTmdbSearch({ client: older.client })('Modha Rathiri', 2026)
  assert.equal(film.year, 2024)

  const none = fakeTmdb(() => ({ results: [] }))
  assert.deepEqual(await createTmdbSearch({ client: none.client })('nothing at all', 2026), [])
})

test('film lookups ask TMDB first and OMDb only when TMDB finds nothing or fails, within OMDb\'s allowance', async () => {
  const film = { imdb_id: 'tt1234567' }
  const calls = []
  const tmdb = (answer) => async () => { calls.push('tmdb'); if (answer instanceof Error) throw answer; return answer }
  const omdb = async () => { calls.push('omdb'); return [{ imdb_id: 'tt7654321' }] }
  const quiet = () => {}

  assert.equal(createImdbFilmSearch({}), null)
  assert.deepEqual(await createImdbFilmSearch({ tmdb: tmdb([film]), omdb, log: quiet })('x', 2026), [film])
  assert.deepEqual(calls.splice(0), ['tmdb'])
  assert.deepEqual(await createImdbFilmSearch({ tmdb: tmdb([]), omdb, log: quiet })('x', 2026), [{ imdb_id: 'tt7654321' }])
  assert.deepEqual(calls.splice(0), ['tmdb', 'omdb'])
  assert.deepEqual(await createImdbFilmSearch({ tmdb: tmdb(new Error('TMDB refused (503)')), omdb, log: quiet })('x', 2026), [{ imdb_id: 'tt7654321' }])
  assert.deepEqual(calls.splice(0), ['tmdb', 'omdb'])
  assert.deepEqual(await createImdbFilmSearch({ omdb })('x', 2026), [{ imdb_id: 'tt7654321' }], 'no TMDB key: OMDb, as before')
  calls.splice(0)

  // OMDb's allowance used up: TMDB's empty answer stands, TMDB's failure is passed on, OMDb alone says so.
  const full = async () => 250
  assert.deepEqual(await createImdbFilmSearch({ tmdb: tmdb([]), omdb, titlesToday: full, log: quiet })('x', 2026), [])
  await assert.rejects(createImdbFilmSearch({ tmdb: tmdb(new Error('TMDB refused (503)')), omdb, titlesToday: full, log: quiet })('x', 2026), /TMDB refused/)
  await assert.rejects(createImdbFilmSearch({ omdb, titlesToday: full })('x', 2026), /enough asked for today/)
  assert.ok(!calls.includes('omdb'))
  await assert.rejects(createImdbFilmSearch({ tmdb: tmdb(new Error('TMDB refused (401)')) })('x', 2026), /401/, 'TMDB alone: its failure is passed on')
})
