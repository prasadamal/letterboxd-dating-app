// The admin app's server side: who gets in, and what the owner can do with members, films and the day's ten. On a real
// Postgres, so that the routes, the services and the database functions are tried together. Everybody here is made up.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
process.env.ADMIN_API_KEY = 'test-only-admin-key-0123456789'
process.env.OWNER_SIGN_IN_URL = 'https://signin.example'
process.env.OWNER_SIGN_IN_KEY = 'public-key-for-this-test'
process.env.TMDB_API_KEY = 'tmdb-key-for-this-test'
process.env.OMDB_API_KEY = 'omdb-key'
process.env.API_PUBLIC_URL = 'https://api.example'
process.env.OMDB_POSTERS = 'on'
process.env.TMDB_POSTERS = 'on'
process.env.NODE_ENV = 'test'

// Everything outside: TMDB, OMDb, the picture hosts and the owner's sign-in.
const outside = { calls: [], admins: new Set(), tmdb: {}, omdb: null, pictures: new Map(), broken: false }
const realFetch = globalThis.fetch
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (address, options = {}) => {
  const url = new URL(String(address))
  if (url.hostname === '127.0.0.1') return realFetch(address, options)
  outside.calls.push(`${url.hostname}${url.pathname}`)
  if (url.hostname === 'signin.example') {
    if (outside.broken) return json({}, 500)
    assert.equal(options.headers.apikey, 'public-key-for-this-test')
    return json(outside.admins.has(options.headers.authorization.slice(7)))
  }
  if (url.hostname === 'api.themoviedb.org' && outside.tmdbDown) return json({}, 500)
  if (url.hostname === 'api.themoviedb.org') return outside.tmdb[url.pathname.slice(2)] ? json(outside.tmdb[url.pathname.slice(2)]) : json({}, 404)
  if (url.hostname === 'www.omdbapi.com') return json(outside.omdb ? { Response: 'True', Poster: outside.omdb } : { Response: 'False', Error: 'Movie not found!' })
  const picture = outside.pictures.get(String(address))
  return picture ? new Response(picture, { headers: { 'content-type': 'image/jpeg' } }) : new Response('', { status: 404 })
}

const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { usePgliteDatabase } = await import('./pgliteDatabase.js')
const { forgetFilmEdits } = await import('../services/filmEditsService.js')
const { forgetFilmCatalogue } = await import('../services/filmCatalogueService.js')
const { forgetCredits } = await import('../services/creditsService.js')
const { forgetReleaseDates } = await import('../services/comingService.js')
const { forgetDailySet, getDailySet } = await import('../services/dailySetService.js')
const { forgetOwners, ownerOf } = await import('../services/ownerSignIn.js')
const { filmIndex, searchFilmsNow } = await import('../services/filmService.js')
const { withSwap } = await import('../services/adminDayService.js')
const { posterAhead } = await import('../services/posterAheadService.js')
const { yearList } = await import('../services/yearListService.js')
const { signToken } = await import('../middleware/auth.js')
const { starterPicks } = await import('../lib/films/starterPicks.js')

const KEY = { 'x-admin-key': process.env.ADMIN_API_KEY }
const id = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
const ASHA = id(1), BEN = id(2), CARA = id(3), DEV = id(4)
const today = new Date().toISOString().slice(0, 10)
const dayAfter = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const LANGUAGES = ['English', 'Korean', 'Hindi', 'French', 'Japanese', 'Tamil', 'Malayalam', 'Spanish', 'Mandarin', 'Italian']
const GENRES = ['Drama', 'Comedy', 'Horror', 'Action', 'Thriller', 'Romance']

let db, server, base
const call = async (method, path, body, headers = KEY) => {
  const res = await realFetch(`${base}/api/v1${path}`, { method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  return { status: res.status, body: await res.json().catch(() => null), res }
}
const fine = async (...args) => {
  const { status, body } = await call(...args)
  assert.ok(status < 300, `${args[0]} ${args[1]}: ${status} ${JSON.stringify(body)}`)
  return body
}
const logged = async () => (await db.sql(`SELECT action, resource_id AS id, metadata FROM audit_logs WHERE action LIKE 'admin.%' ORDER BY id`))

/** As servers that have just started: nothing remembered. */
async function restartServer() {
  forgetFilmEdits(); forgetFilmCatalogue(); forgetCredits(); forgetReleaseDates(); forgetDailySet(); forgetOwners(); yearList.forget(); filmIndex.clear()
}

before(async () => {
  // Twice: a migration has to stand being run again.
  db = await usePgliteDatabase(supabase, ['20270103090000_admin_app', '20270103090000_admin_app'])
  server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})
after(async () => {
  server.close()
  await db.restore()
  globalThis.fetch = realFetch
})
beforeEach(async () => {
  Object.assign(outside, { calls: [], admins: new Set(), tmdb: {}, omdb: null, pictures: new Map(), broken: false, tmdbDown: false })
  for (const table of ['user_ratings', 'diary_entries', 'watchlist', 'daily_sets', 'daily_batches', 'challenges', 'challenge_responses', 'film_friends', 'messages', 'conversations', 'matches', 'blocks', 'reports', 'moderation_queue', 'refresh_tokens', 'push_tokens', 'feedback', 'audit_logs', 'film_posters', 'film_news_runs', 'film_news_skipped', 'users', 'movies']) await db.sql(`DELETE FROM ${table}`)
  const person = (n, name, more = {}) => ({ id: id(n), email: `${name.toLowerCase()}@example.com`, display_name: name, google_sub: `google-${n}`, country: 'India', age: 30, last_active_at: new Date().toISOString(), email_verified_at: new Date().toISOString(), referral_code: `CODE${n}`, ...more })
  for (const row of [person(1, 'Asha', { bio: 'Loves musicals' }), person(2, 'Ben', { interested_in: ['female'], birth_date: '1996-02-03', plus_until: '2031-01-01' }), person(3, 'Cara', { verification_status: 'pending', created_at: '2026-01-01' }), person(4, 'Dev', { deleted_at: '2026-12-01', is_active: false })]) await supabase.from('users').insert(row)
  // Sixty made-up films of every kind, enough for a week of tens, and a few with a story.
  const films = Array.from({ length: 140 }, (_, i) => ({ id: 500_000 + i, title: `Made-up Film ${i}`, year: 1990 + (i % 36), genres: [GENRES[i % 6]], popularity: 40 + (i % 50), in_deck: true, origin_language: LANGUAGES[i % 10], tags: i % 7 ? [] : ['world'] }))
  await supabase.from('movies').insert([...films, { id: 1, title: 'Kireedam', year: 1989, genres: ['Drama'], popularity: 50, in_deck: true, origin_language: 'Malayalam', tags: [] }])
  await supabase.from('movies').insert([
    { id: 1_000_010, title: 'Lokha Two', year: 2027, genres: [], popularity: 12, in_deck: false, origin_language: 'Malayalam', tags: [], wikidata_id: 'Q77', source: 'wikidata', search_terms: 'lokha two' },
    { id: 1_000_011, title: 'Gatto Again', year: 2026, genres: ['Animation'], popularity: 20, in_deck: false, origin_language: 'Italian', tags: [], wikidata_id: 'Q88', imdb_id: 'tt7654321', source: 'wikidata', search_terms: 'gatto again' },
    { id: 1_000_012, title: 'Gatto', year: 2026, genres: [], popularity: 30, in_deck: false, origin_language: 'Italian', tags: [], wikidata_id: 'Q89', source: 'wikidata', search_terms: 'gatto' }
  ])
  await supabase.from('upcoming_films').insert({ movie_id: 1_000_010, out_on: dayAfter(200) })
  await restartServer()
})

// ---- Who gets in ------------------------------------------------------------------------------------------------------------
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const token = (claims = {}) => `${b64({ alg: 'HS256' })}.${b64({ sub: id(9), role: 'authenticated', iss: 'https://signin.example/auth/v1', exp: Math.floor(Date.now() / 1000) + 3600, app_metadata: { provider: 'google', providers: ['google'] }, ...claims })}.signature`
const bearer = (value) => ({ authorization: `Bearer ${value}` })

test('the owner’s sign-in opens the admin routes, and nobody else’s', async () => {
  const mine = token()
  outside.admins.add(mine)
  assert.deepEqual(await fine('GET', '/admin/me', null, bearer(mine)), { ok: true, via: 'sign-in' })
  // Asked once a minute, not for every tap.
  await fine('GET', '/admin/overview', null, bearer(mine))
  assert.equal(outside.calls.filter((one) => one.endsWith('/rpc/is_admin')).length, 1)

  // Signed in there, but no admin; then what can't be a sign-in at all: that is not even asked about.
  assert.equal((await call('GET', '/admin/people', null, bearer(token({ sub: id(8) })))).status, 401)
  const asked = outside.calls.length
  const member = signToken({ id: ASHA, authVersion: 0 })
  // On that list, but with a password instead of Google.
  const demo = token({ app_metadata: { provider: 'email', providers: ['email'] } })
  for (const one of [demo, token({ app_metadata: undefined }), token({ app_metadata: 'google' })]) outside.admins.add(one)
  for (const headers of [{}, bearer('x'), bearer(member), bearer(token({ iss: 'https://elsewhere.example/auth/v1' })), bearer(token({ role: 'anon' })), bearer(token({ exp: 1 })), bearer(demo), bearer(token({ app_metadata: undefined })), bearer(token({ app_metadata: 'google' })), { 'x-admin-key': 'wrong' }, { ...bearer(mine), 'x-admin-key': 'wrong' }]) {
    for (const [method, path] of [['GET', '/admin/me'], ['GET', '/admin/people'], ['GET', `/admin/people/${ASHA}`], ['DELETE', `/admin/people/${ASHA}`], ['PATCH', '/admin/films/1'], ['GET', '/admin/log'], ['POST', `/admin/days/${today}/swap`]]) {
      const { status, body } = await call(method, path, null, headers)
      assert.deepEqual([status, body.code], [401, 'UNAUTHORIZED'], `${method} ${path} ${JSON.stringify(headers)}`)
    }
  }
  assert.equal(outside.calls.length, asked)
  assert.equal((await db.sql('SELECT count(*)::integer AS n FROM users WHERE deleted_at IS NULL'))[0].n, 3)
})

test('when the sign-in can’t be checked nobody gets in, and an answer lasts a minute', async () => {
  outside.broken = true
  assert.deepEqual([(await call('GET', '/admin/me', null, bearer(token()))).status, (await call('GET', '/admin/me', null, bearer(token()))).body.code], [503, 'SIGN_IN_UNCHECKED'])
  const one = token()
  let admin = true
  const ask = (now) => ownerOf(one, { now, fetchImpl: async () => json(admin) })
  assert.deepEqual(await ask(Date.now()), { id: id(9) })
  admin = false // taken off the list
  assert.deepEqual(await ask(Date.now() + 30_000), { id: id(9) })
  assert.equal(await ask(Date.now() + 61_000), null)
})

// ---- Members ----------------------------------------------------------------------------------------------------------------
test('members are found by name, email address or invite code', async () => {
  const found = async (query) => (await fine('GET', `/admin/people?${query}`)).people.map((person) => person.name)
  assert.deepEqual((await found('')).sort(), ['Asha', 'Ben', 'Cara'], 'a deleted account is not there')
  assert.deepEqual(await found('q=ASH'), ['Asha'])
  assert.deepEqual(await found('q=ben%40example.com'), ['Ben'])
  assert.deepEqual(await found('q=code3'), ['Cara'])
  assert.deepEqual(await found(`q=${BEN}`), ['Ben'])
  assert.deepEqual(await found(`q=${encodeURIComponent("%' OR 1=1 --")}`), [])
  assert.deepEqual(await found('filter=waiting'), ['Cara'])
  assert.deepEqual(await found('filter=plus'), ['Ben'])
  assert.deepEqual(await found('filter=suspended'), [])
  assert.deepEqual((await found('filter=new')).sort(), ['Asha', 'Ben'])
})

test('a member’s page: the account and numbers, nothing private, and each look is logged', async () => {
  await supabase.from('user_ratings').insert([{ user_id: BEN, movie_id: 1, rating: 'love' }, { user_id: BEN, movie_id: 500_001, rating: 'skip' }])
  await supabase.from('diary_entries').insert({ user_id: BEN, movie_id: 1, note: 'cried at the end' })
  await supabase.from('users').update({ top_movie_ids: [1] }).eq('id', BEN)
  await supabase.from('reports').insert([{ reporter_id: ASHA, reported_id: BEN, reason: 'spam', details: 'Asked for money' }])
  await supabase.from('refresh_tokens').insert({ user_id: BEN, token_hash: 'x', expires_at: '2031-01-01' })
  const { person } = await fine('GET', `/admin/people/${BEN}`)
  assert.deepEqual([person.name, person.email, person.signsInWith, person.plusUntil?.slice(0, 4)], ['Ben', 'ben@example.com', ['Google'], '2031'])
  assert.deepEqual([person.numbers.films, person.numbers.loved, person.numbers.not_seen, person.numbers.diary, person.numbers.sessions], [1, 1, 1, 1, 1])
  assert.deepEqual(person.loved.map((film) => film.title), ['Kireedam'])
  assert.deepEqual(person.reports.map((report) => [report.reason, report.details]), [['spam', 'Asked for money']])
  const said = JSON.stringify(person)
  for (const secret of ['cried at the end', '1996', 'female', 'google-2', 'password']) assert.ok(!said.includes(secret), secret)
  assert.deepEqual((await logged()).map((row) => [row.action, row.id]), [['admin.person_view', BEN]])
  for (const gone of [DEV, id(77), 'nobody']) assert.equal((await call('GET', `/admin/people/${gone}`)).status, 404)
})

test('a profile is corrected, signed out everywhere, and deleted only by its name', async () => {
  const { person } = await fine('PATCH', `/admin/people/${ASHA}`, { name: 'Asha K', bio: '', city: 'Kochi' })
  assert.deepEqual([person.name, person.bio, person.city], ['Asha K', '', 'Kochi'])
  assert.equal((await call('PATCH', `/admin/people/${ASHA}`, { email: 'new@example.com' })).status, 400, 'an email address is never changed here')
  assert.equal((await call('PATCH', `/admin/people/${ASHA}`, { age: 12 })).status, 400)

  const session = signToken({ id: ASHA, authVersion: 0 })
  assert.equal((await call('GET', '/movies/daily', null, bearer(session))).status, 200)
  await supabase.from('push_tokens').insert({ user_id: ASHA, token: 'phone' })
  await supabase.from('refresh_tokens').insert({ user_id: ASHA, token_hash: 'x', expires_at: '2031-01-01' })
  const after = (await fine('POST', `/admin/people/${ASHA}/sign-out`)).person
  assert.deepEqual([after.numbers.devices, after.numbers.sessions], [0, 0])
  assert.equal((await call('GET', '/movies/daily', null, bearer(session))).status, 401, 'the phone is signed out at once')

  assert.deepEqual([(await call('DELETE', `/admin/people/${ASHA}`, { name: 'Asha' })).body.code], ['NAME_DIFFERS'])
  await fine('DELETE', `/admin/people/${ASHA}`, { name: ' asha  k ', reason: 'asked by email' })
  const [row] = await db.sql('SELECT display_name, email, bio, deleted_at IS NOT NULL AS gone FROM users WHERE id = $1', [ASHA])
  assert.deepEqual([row.display_name, row.gone, row.email.includes('asha@')], ['Deleted user', true, false])
  // The log says what was changed, never to what.
  const log = (await logged()).filter((entry) => entry.action !== 'admin.person_view')
  assert.deepEqual(log.map((entry) => [entry.action, entry.metadata]), [
    ['admin.person_edit', { fields: ['display_name', 'bio', 'city'] }], ['admin.person_sign_out', {}], ['admin.person_delete', { reason: 'asked by email' }]
  ])
  const shown = await fine('GET', '/admin/log')
  assert.deepEqual([shown.entries[0].action, shown.more], ['person_delete', false])
  assert.equal((await fine('GET', `/admin/log?before=${shown.entries[0].id}`)).entries[0].action, 'person_sign_out')
})

// ---- Films ------------------------------------------------------------------------------------------------------------------
const filmNews = (more) => supabase.rpc('store_film_news', { films: [{ wikidata_id: 'Q77', title: 'Lokah Chapter Two', source_title: 'Lokah Chapter Two', year: 2028, out_on: '2028-05-01', coming: true, genres: ['Horror'], origin_language: 'Tamil', search_terms: 'lokah chapter two', directors: ['Somebody Else'], actors: ['An Actor'], music: [], ...more }] })
const searched = async (words) => (await searchFilmsNow(null, words, 20, { lookup: null })).films

test('what the owner sets for a film stays, whatever the automatic updates say', async () => {
  const { film } = await fine('PATCH', '/admin/films/1000010', { title: 'Lokah: Chapter 2', genres: ['Fantasy'], directors: ['Arun'], outOn: '2027-08', names: ['Michael'], daily: true })
  assert.deepEqual([film.title, film.year, film.genres, film.directors, film.outOn, film.names, film.daily], ['Lokah: Chapter 2', 2027, ['Fantasy'], ['Arun'], '2027-08', ['Michael'], true])
  assert.deepEqual(film.edited.sort(), ['daily', 'directors', 'genres', 'names', 'out_on', 'title', 'year'])

  for (const round of [filmNews(), filmNews({ title: 'L2', source_title: 'L2', out_on: '2029-01-01' })]) assert.equal((await round).error, null)
  await restartServer()
  const after = (await fine('GET', '/admin/films/1000010')).film
  assert.deepEqual([after.title, after.year, after.genres, after.directors, after.outOn], ['Lokah: Chapter 2', 2027, ['Fantasy'], ['Arun'], '2027-08'])
  assert.deepEqual([after.actors, after.language], [['An Actor'], 'Malayalam'], 'what wasn’t set goes on being updated')
  // Members see it, by the new name, by the other name and by the one it had.
  for (const words of ['lokah chapter 2', 'michael', 'lokha two']) {
    const [hit] = await searched(words)
    assert.deepEqual([hit?.title, hit?.credits?.directors, hit?.upcoming?.on], ['Lokah: Chapter 2', ['Arun'], '2027-08'], words)
  }

  // Given back: as it was, and the updates go on from there.
  const back = (await fine('PATCH', '/admin/films/1000010', { title: null, year: null, outOn: null, directors: null, names: null })).film
  assert.deepEqual([back.title, back.edited.sort()], ['Lokha Two', ['daily', 'genres']])
  assert.deepEqual(await searched('michael'), [])
  await filmNews({ title: 'Lokah Three', source_title: 'Lokah Three', out_on: '2030-01-01' })
  assert.equal((await fine('GET', '/admin/films/1000010')).film.outOn, '2030-01-01')
  for (const wrong of [{}, { year: 1700 }, { title: '' }, { outOn: '2027-13' }, { popularity: 99 }]) assert.equal((await call('PATCH', '/admin/films/1000010', wrong)).status, 400, JSON.stringify(wrong))
  for (const gone of ['999', 'x', '99999999999999']) assert.equal((await call('PATCH', `/admin/films/${gone}`, { title: 'X' })).status, 404)
})

test('a film of the app’s own list keeps its facts under a new title, also where no database row is read', async () => {
  const [mine] = starterPicks('somebody')
  await supabase.from('movies').insert({ id: mine.id, title: mine.title, year: mine.year, genres: mine.genres, origin_language: mine.origin_language, popularity: 80 })
  const before = (await fine('GET', `/admin/films/${mine.id}`)).film
  assert.ok(before.directors.length, mine.title)
  const after = (await fine('PATCH', `/admin/films/${mine.id}`, { title: 'Quite Another Name' })).film
  assert.deepEqual([after.directors, after.imdbId], [before.directors, before.imdbId])
  const renamed = starterPicks('somebody').find((film) => film.id === mine.id)
  assert.deepEqual([renamed.title, renamed.director], ['Quite Another Name', mine.director])
  await fine('PATCH', `/admin/films/${mine.id}`, { hidden: true })
  assert.ok(!starterPicks('somebody').some((film) => film.id === mine.id))
})

test('a hidden film is in no search, list or coming ten; whoever rated it keeps that', async () => {
  await supabase.from('user_ratings').insert({ user_id: BEN, movie_id: 1, rating: 'love' })
  await supabase.from('users').update({ top_movie_ids: [1] }).eq('id', BEN)
  assert.equal((await searched('kireedam')).length, 1)
  const { film } = await fine('PATCH', '/admin/films/1', { hidden: true })
  assert.deepEqual([film.hidden, film.edited], [true, []])
  assert.deepEqual(await searched('kireedam'), [])
  const chart = (await fine('GET', '/movies/top?limit=200', null, bearer(signToken({ id: BEN, authVersion: 0 })))).films
  assert.ok(chart.length > 50 && !chart.some((one) => one.id === 1))
  assert.ok(!(await fine('GET', '/admin/days')).days.some((day) => day.films.some((one) => one.id === 1)))
  assert.deepEqual((await fine('GET', `/admin/people/${BEN}`)).person.loved.map((one) => one.title), ['Kireedam'])
  assert.deepEqual((await fine('GET', '/admin/films?filter=hidden')).films.map((one) => one.title), ['Kireedam'])
  await fine('PATCH', '/admin/films/1', { hidden: false })
  assert.equal((await searched('kireedam')).length, 1)
})

test('films are found by any name, and the lists of the page', async () => {
  const found = async (query) => (await fine('GET', `/admin/films?${query}`)).films.map((film) => film.title)
  assert.deepEqual((await found('q=gatto')), ['Gatto', 'Gatto Again'])
  assert.deepEqual(await found('q=tt7654321'), ['Gatto Again'])
  assert.ok((await found('q=1000010')).includes('Lokha Two'), 'by our own number')
  assert.deepEqual(await found('filter=upcoming'), ['Lokha Two'])
  assert.deepEqual(await found('filter=new'), ['Gatto', 'Gatto Again', 'Lokha Two'])
  assert.deepEqual(await found('filter=added'), [])
  await db.sql('INSERT INTO year_list_films (year, movie_id, times) VALUES (2026, 1000012, 3)')
  assert.deepEqual(await found('filter=added'), ['Gatto'])
  const first = await fine('GET', '/admin/films?filter=daily'), second = await fine('GET', '/admin/films?filter=daily&page=1')
  assert.deepEqual([first.films.length, first.total, first.more], [30, 141, true])
  assert.ok(!second.films.some((film) => first.films.some((one) => one.id === film.id)))
  // Off the list of the year, and on it again.
  const { film } = await fine('PATCH', '/admin/films/1000012/year-list', { year: 2026, hidden: true })
  assert.deepEqual(film.yearLists, [{ year: 2026, times: 3, hidden: true }])
  assert.equal((await call('PATCH', '/admin/films/1/year-list', { year: 2026, hidden: true })).status, 404)
})

// ---- Posters ----------------------------------------------------------------------------------------------------------------
const TMDB_A = 'https://image.tmdb.org/t/p/w500/posterAAAA.jpg'
const atTmdb = () => {
  outside.tmdb['/find/tt7654321'] = { movie_results: [{ id: 42, poster_path: '/automatic.jpg' }] }
  outside.tmdb['/movie/42/images'] = { posters: [
    { file_path: '/english1.jpg', iso_639_1: 'en', vote_average: 9, width: 2000, height: 3000 }, { file_path: '/posterAAAA.jpg', iso_639_1: 'it', vote_average: 5, width: 1000, height: 1500 },
    { file_path: '/wordless.jpg', iso_639_1: null, vote_average: 2 }, { file_path: '/../../evil', iso_639_1: 'it' }
  ] }
  outside.omdb = 'https://m.media-amazon.com/images/M/abc._V1_SX300.jpg'
}
const addressOf = (film) => new URL(film.poster_url || film.poster)

test('a poster is chosen from TMDB and OMDb, and every phone gets it', async () => {
  atTmdb()
  const before = addressOf((await searched('gatto again'))[0])
  assert.match(before.pathname, /\/posters\/tt7654321\.jpg$/)
  const offer = await fine('GET', '/admin/films/1000011/posters')
  assert.deepEqual(offer.choices.map((one) => [one.from, one.link.split('/').pop(), one.language]), [['OMDb', 'abc._V1_SX600.jpg', null], ['TMDB', 'posterAAAA.jpg', 'Italian'], ['TMDB', 'wordless.jpg', null], ['TMDB', 'english1.jpg', 'English']])
  assert.deepEqual([offer.chosen, offer.failed, offer.tmdbId], [null, [], 42])

  const { film } = await fine('PUT', '/admin/films/1000011/poster', { poster: TMDB_A })
  assert.equal(film.posterKind, 'chosen')
  const chosen = addressOf((await searched('gatto again'))[0])
  assert.match(`${chosen.pathname}${chosen.search}`, /\/posters\/c1000011\.jpg\?s=[\w-]+&v=1&w=500$/)
  outside.pictures.set(TMDB_A, 'the chosen picture')
  outside.pictures.set(TMDB_A.replace('w500', 'w780'), 'the chosen picture, large')
  const picture = async (address) => { const res = await realFetch(`${base}${address.pathname}${address.search}`); return [res.status, await res.text()] }
  assert.deepEqual(await picture(chosen), [200, 'the chosen picture'])
  chosen.searchParams.set('w', '780')
  assert.deepEqual(await picture(chosen), [200, 'the chosen picture, large'])

  // Another choice has another address, so phones don't go on showing the first; the signature doesn't fit another film.
  const second = 'https://image.tmdb.org/t/p/w500/wordless.jpg'
  outside.pictures.set(second, 'the second picture')
  await fine('PUT', '/admin/films/1000011/poster', { poster: second })
  const other = addressOf((await searched('gatto again'))[0])
  assert.equal(other.searchParams.get('v'), '2')
  assert.deepEqual(await picture(other), [200, 'the second picture'])
  other.pathname = other.pathname.replace('1000011', '1000012')
  assert.equal((await picture(other))[0], 404)

  // None at all: the apps draw one. Then the automatic one again.
  assert.equal((await fine('PUT', '/admin/films/1000011/poster', { poster: 'none' })).film.poster, null)
  assert.equal((await searched('gatto again'))[0].poster_url, null)
  const again = (await fine('PUT', '/admin/films/1000011/poster', { poster: null })).film
  assert.deepEqual([again.posterKind, new URL(again.poster).pathname], ['automatic', before.pathname])
  for (const wrong of ['https://evil.example/x.jpg', 'http://image.tmdb.org/t/p/w500/posterAAAA.jpg', 'https://image.tmdb.org/t/p/w500/posterAAAA.jpg?x=1', 'javascript:alert(1)', 7]) assert.equal((await call('PUT', '/admin/films/1000011/poster', { poster: wrong })).status, 400, String(wrong))
})

test('a place that doesn’t answer doesn’t keep the others away', async () => {
  outside.tmdbDown = true
  outside.omdb = 'https://m.media-amazon.com/images/M/abc._V1_SX300.jpg'
  const offer = await fine('GET', '/admin/films/1000011/posters')
  assert.deepEqual([offer.choices.map((one) => one.from), offer.failed], [['OMDb'], ['TMDB']])
})

test('a chosen picture is asked about again before six months are over, and gives way when it is gone', async () => {
  atTmdb()
  await db.sql(`DELETE FROM movies WHERE id NOT IN (1, 1000011)`)
  await fine('PUT', '/admin/films/1000011/poster', { poster: TMDB_A })
  const old = () => db.sql(`UPDATE film_edits SET poster_checked_at = now() - interval '141 days'`)
  const rounds = async () => { await db.sql('DELETE FROM film_news_runs'); return posterAhead.run() }
  const kept = async () => (await db.sql('SELECT poster, poster_version AS version, poster_checked_at > now() - interval \'1 day\' AS fresh FROM film_edits WHERE movie_id = 1000011'))[0]
  outside.pictures.set(TMDB_A.replace('w500', 'w185'), 'small')
  await old()
  assert.equal((await rounds()).status, 'done')
  assert.deepEqual(await kept(), { poster: TMDB_A, version: 1, fresh: true })
  outside.pictures.clear()
  await old()
  await rounds()
  assert.deepEqual(await kept(), { poster: null, version: 2, fresh: null })
})

// ---- Adding and merging -----------------------------------------------------------------------------------------------------
test('a film is added from TMDB with its makers, or by hand, and never twice', async () => {
  outside.tmdb['/search/movie'] = { results: [{ id: 7, title: 'Brand New Film', original_title: 'Puthiya Padam', release_date: '2026-11-05', original_language: 'ml', poster_path: '/newnew.jpg' }, { id: 8, title: 'Kireedam', original_title: 'Kireedam', release_date: '1989-07-07', original_language: 'ml' }] }
  const { films, ready } = await fine('GET', '/admin/films/lookup?q=brand&year=2026')
  assert.equal(ready, true)
  assert.deepEqual(films.map((film) => [film.tmdbId, film.title, film.original, film.year, film.language, film.ours?.id ?? null]), [[7, 'Brand New Film', 'Puthiya Padam', 2026, 'Malayalam', null], [8, 'Kireedam', null, 1989, 'Malayalam', 1]])

  outside.tmdb['/movie/7'] = { id: 7, title: 'Brand New Film', release_date: dayAfter(30), original_language: 'ml', genres: [{ name: 'Drama' }], vote_count: 3, external_ids: { imdb_id: null }, credits: { cast: [{ name: 'Lena' }, { name: 'Tovino' }], crew: [{ job: 'Director', name: 'Blessy' }, { job: 'Producer', name: 'Nobody' }] } }
  const added = await call('POST', '/admin/films', { tmdbId: 7 })
  assert.deepEqual([added.status, added.body.film.title, added.body.film.directors, added.body.film.actors, added.body.film.outOn, added.body.film.source], [201, 'Brand New Film', ['Blessy'], ['Lena', 'Tovino'], dayAfter(30), 'owner'])
  assert.equal((await searched('brand new film')).length, 1)
  const twice = await call('POST', '/admin/films', { tmdbId: 7 })
  assert.deepEqual([twice.status, twice.body.added, twice.body.film.id], [200, false, added.body.film.id])
  // With an IMDb id it is found under it later.
  outside.tmdb['/movie/9'] = { ...outside.tmdb['/movie/7'], id: 9, title: 'The Other One', release_date: '2026-02-01', external_ids: { imdb_id: 'tt9999999' } }
  const other = (await fine('POST', '/admin/films', { tmdbId: 9 })).film
  assert.deepEqual([other.imdbId, other.outOn, other.source], ['tt9999999', null, 'imdb'])
  assert.equal((await supabase.rpc('import_imdb_film', { film: { imdb_id: 'tt9999999', title: 'The Other One', year: 2026 } })).data, other.id)

  const hand = await call('POST', '/admin/films', { title: 'My Own Film', year: 2025, language: 'Tulu', genres: ['Comedy'], directors: ['Me'] })
  assert.deepEqual([hand.status, hand.body.film.language, hand.body.film.directors], [201, 'Tulu', ['Me']])
  const clash = await call('POST', '/admin/films', { title: 'kireedam', year: 1990, language: 'Malayalam' })
  assert.deepEqual([clash.status, clash.body.code, clash.body.details], [409, 'FILM_EXISTS', { film: { id: 1, title: 'Kireedam', year: 1989 } }])
  assert.equal((await call('POST', '/admin/films', { title: 'kireedam', year: 1990, language: 'Malayalam', anyway: true })).status, 201)
  assert.equal((await call('POST', '/admin/films', { title: 'No year' })).status, 400)
  // Wikidata learns of the film made by hand: the same film, not a second one.
  const linked = await supabase.rpc('import_wikidata_films', { films: [{ wikidata_id: 'Q4242', title: 'My Own Film', year: 2025 }] })
  assert.equal(linked.data[0].movie_id, hand.body.film.id)
})

test('two rows of one film become one, and nobody loses anything', async () => {
  const from = 1_000_011, into = 1_000_012
  await supabase.from('user_ratings').insert([{ user_id: ASHA, movie_id: from, rating: 'love' }, { user_id: BEN, movie_id: from, rating: 'hate' }, { user_id: BEN, movie_id: into, rating: 'love' }])
  await supabase.from('diary_entries').insert([{ user_id: ASHA, movie_id: from }, { user_id: ASHA, movie_id: into }])
  await supabase.from('watchlist').insert([{ user_id: CARA, movie_id: from }])
  await db.sql('UPDATE users SET top_movie_ids = $1, favorite_movie_id = $2 WHERE id = $3', [[from, 1], from, ASHA])
  await db.sql('UPDATE users SET top_movie_ids = $1, hated_movie_ids = $2 WHERE id = $3', [[into], [from], BEN])
  await db.sql('INSERT INTO year_list_films (year, movie_id, times) VALUES (2026, $1, 2), (2026, $2, 3)', [from, into])
  await db.sql(`INSERT INTO daily_sets (day, movie_ids, slots) VALUES ('2026-12-01', $1, $2), ('2026-12-02', $3, $4)`, [[1, from], [{ id: 1, slot: 'crowd' }, { id: from, slot: 'gem' }], [from, into], [{ id: from, slot: 'gem' }, { id: into, slot: 'big' }]])
  await db.sql(`INSERT INTO daily_batches (user_id, day, movie_ids) VALUES ($1, '2026-12-01', $2)`, [ASHA, [1, from]])
  await db.sql(`INSERT INTO challenges (code, owner_id, day, movie_ids, answers) VALUES ('AAA', $1, '2026-12-01', $2, $3)`, [ASHA, [1, from], { 1: 'love', [from]: 'hate' }])
  await db.sql(`INSERT INTO challenge_responses (code, responder_name, answers) VALUES ('AAA', 'Zed', $1)`, [{ 1: 'love', [from]: 'meh' }])

  const { film, moved } = await fine('POST', `/admin/films/${from}/merge`, { into })
  assert.deepEqual(moved, { ratings: 1, diary: 1, saved: 1 })
  assert.deepEqual([film.id, film.title, film.imdbId, film.genres, film.numbers.liked, film.numbers.disliked, film.numbers.diary, film.numbers.added], [into, 'Gatto', 'tt7654321', ['Animation'], 2, 0, 2, 5])
  const one = async (text) => (await db.sql(text))[0]
  assert.deepEqual((await one(`SELECT top_movie_ids AS t, favorite_movie_id AS f FROM users WHERE id = '${ASHA}'`)), { t: [into, 1], f: into })
  assert.deepEqual((await one(`SELECT top_movie_ids AS t, hated_movie_ids AS h FROM users WHERE id = '${BEN}'`)), { t: [into], h: [] })
  assert.deepEqual((await db.sql('SELECT movie_ids, slots FROM daily_sets ORDER BY day')), [{ movie_ids: [1, into], slots: [{ id: 1, slot: 'crowd' }, { id: into, slot: 'gem' }] }, { movie_ids: [into], slots: [{ id: into, slot: 'big' }] }])
  assert.deepEqual((await one('SELECT movie_ids, answers FROM challenges')), { movie_ids: [1, into], answers: { 1: 'love', [into]: 'hate' } })
  assert.deepEqual((await one('SELECT answers FROM challenge_responses')).answers, { 1: 'love', [into]: 'meh' })
  assert.deepEqual((await one('SELECT movie_ids FROM daily_batches')).movie_ids, [1, into])

  // It doesn't come back: not by the daily check, not by a search.
  assert.deepEqual((await supabase.rpc('film_news_missing', { qids: ['Q88', 'Q12345'] })).data, [{ result: 'Q12345' }])
  assert.equal((await supabase.rpc('import_wikidata_films', { films: [{ wikidata_id: 'Q88', title: 'Gatto Again', year: 2026 }] })).data[0].movie_id, into)
  assert.equal((await supabase.rpc('import_imdb_film', { film: { imdb_id: 'tt7654321', title: 'Gatto Again', year: 2026 } })).data, into)
  assert.deepEqual((await searched('gatto again')).map((hit) => hit.id), [into])
  // The app's own films stay, and a film isn't merged with itself or with nothing.
  for (const [a, b, status] of [[1, into, 409], [into, into, 409], [into, 999, 404], [999_999_999, into, 404]]) assert.equal((await call('POST', `/admin/films/${a}/merge`, { into: b })).status, status, `${a} → ${b}`)
})

// ---- The day's ten ----------------------------------------------------------------------------------------------------------
test('one of today’s ten is swapped: for everybody who hasn’t answered it', async () => {
  const { days } = await fine('GET', '/admin/days')
  assert.deepEqual([days.length, days[0].day, days[0].today, days[0].films.length], [7, today, true, 10])
  const old = days[0].films[3].id
  const member = (who) => bearer(signToken({ id: who, authVersion: 0 }))
  const ten = async (who) => (await fine('GET', '/movies/daily', null, member(who))).movies.map((film) => film.id)
  assert.ok((await ten(ASHA)).includes(old) && (await ten(BEN)).includes(old))
  await supabase.from('user_ratings').insert({ user_id: BEN, movie_id: old, rating: 'love' })

  const swapped = await fine('POST', `/admin/days/${today}/swap`, { out: old, in: 1, label: 'Out on this day in 1989' })
  assert.equal(swapped.people, 1)
  assert.deepEqual([swapped.days[0].films[3].id, swapped.days[0].films[3].label, swapped.days[0].films[3].byHand, swapped.days[0].changed], [1, 'Out on this day in 1989', true, true])
  const asha = await ten(ASHA), cara = await ten(CARA)
  assert.ok(asha.includes(1) && !asha.includes(old) && asha.length === 10)
  assert.deepEqual(cara, asha)
  const shown = (await fine('GET', '/movies/daily', null, member(CARA))).movies.find((film) => film.id === 1)
  assert.deepEqual(shown.slot, { slot: shown.slot.slot, label: 'Out on this day in 1989' })
  // Ben had answered it: his ten stay, and so does his challenge.
  const [{ movie_ids: bens }] = await db.sql(`SELECT movie_ids FROM daily_batches WHERE user_id = '${BEN}'`)
  assert.ok(bens.includes(old) && !bens.includes(1))
  await supabase.from('user_ratings').upsert(bens.map((film) => ({ user_id: BEN, movie_id: film, rating: 'love' })), { onConflict: 'user_id,movie_id' })
  await fine('POST', '/challenges', {}, member(BEN))
  assert.deepEqual((await db.sql('SELECT movie_ids FROM challenges'))[0].movie_ids, bens)
  assert.deepEqual((await logged()).filter((entry) => entry.action === 'admin.day_swap').map((entry) => entry.metadata), [{ in: 1, out: old, people: 1 }])
})

test('a coming day can be changed before it comes, and go back', async () => {
  const day = dayAfter(2)
  const before = (await fine('GET', '/admin/days')).days
  const old = before[2].films[0].id
  const { days } = await fine('POST', `/admin/days/${day}/swap`, { out: old, in: 1 })
  assert.equal(days[2].films[0].id, 1)
  assert.ok(days[2].films[0].label)
  assert.deepEqual(days.map((one) => one.changed), [false, false, true, false, false, false, false])
  assert.deepEqual(days[1].films, before[1].films, 'the days before it stay')
  assert.deepEqual((await db.sql('SELECT day FROM daily_sets ORDER BY day')).map((row) => row.day), [today, day], 'only what was changed is stored')
  await restartServer()
  assert.ok((await getDailySet(day)).movie_ids.includes(1), 'that day opens with it')
  forgetDailySet()
  assert.equal((await getDailySet()).day, today)

  const refused = async (when, body) => { const { status, body: said } = await call('POST', `/admin/days/${when}/swap`, body); return [status, said.code] }
  assert.deepEqual(await refused(day, { out: old, in: 500_139 }), [409, 'DAY_CHANGED'])
  assert.deepEqual(await refused(day, { out: 1, in: days[2].films[4].id }), [409, 'FILM_THERE'])
  assert.deepEqual(await refused(day, { out: 1, in: 1_000_010 }), [409, 'FILM_NOT_OUT'])
  assert.deepEqual(await refused(day, { out: 1, in: 999 }), [404, 'NOT_FOUND'])
  assert.deepEqual(await refused(dayAfter(-1), { out: 1, in: 2 }), [400, 'NOT_THAT_DAY'])
  assert.deepEqual(await refused(dayAfter(7), { out: 1, in: 2 }), [400, 'NOT_THAT_DAY'])
  assert.deepEqual(await refused('2027-02-31', { out: 1, in: 2 }), [404, 'NOT_FOUND'])
  // Out on that very day: then it can be one of the ten.
  await db.sql('UPDATE upcoming_films SET out_on = $1 WHERE movie_id = 1000010', [day])
  await restartServer()
  await fine('POST', `/admin/days/${day}/swap`, { out: 1, in: 1_000_010 })

  assert.equal((await call('DELETE', `/admin/days/${today}`)).status, 400)
  const reset = (await fine('DELETE', `/admin/days/${day}`)).days
  assert.deepEqual(reset[2].films.map((film) => film.id), before[2].films.map((film) => film.id))
})

test('a face-off with one side gone is none', () => {
  const slots = [{ id: 1, slot: 'faceA', label: 'Face-off: A vs B', faceOff: 'A vs B' }, { id: 2, slot: 'faceB', label: 'Face-off: A vs B', faceOff: 'A vs B' }, { id: 3, slot: 'spotlight', label: 'Spotlight: Korean cinema' }]
  const film = { id: 9, language: 'Tamil', director: 'Somebody' }
  assert.deepEqual(withSwap(slots, 1, film, ''), [{ id: 9, slot: 'faceA', label: 'Our pick today', byHand: true }, { id: 2, slot: 'faceB', label: 'Our pick today' }, slots[2]])
  assert.equal(withSwap(slots, 3, film, '')[2].label, 'Spotlight: Tamil cinema')
  assert.deepEqual(withSwap(slots, 3, film, '')[0], slots[0])
})

test('the first page counts what waits', async () => {
  await supabase.from('reports').insert([{ id: 901, reporter_id: ASHA, reported_id: BEN, reason: 'underage' }])
  await supabase.from('moderation_queue').insert([{ report_id: 901 }])
  await supabase.from('feedback').insert([{ category: 'bug', message: 'It broke' }])
  const { overview } = await fine('GET', '/admin/overview')
  assert.deepEqual([overview.people, overview.reports, overview.underage, overview.badges, overview.feedback, overview.upcoming, overview.by_day.length], [3, 1, 1, 1, 1, 1, 14])
  assert.equal(overview.by_day[13].day, today)
})

test('the database keeps these tables and functions to the server', async () => {
  const open = await db.sql(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'admin\\_%' OR p.proname IN ('save_film_edits', 'save_film_poster', 'add_film_by_hand', 'merge_films', 'swap_daily_film', 'import_imdb_film', 'import_wikidata_films', 'film_news_missing'))
    AND (has_function_privilege('anon', p.oid, 'execute') OR has_function_privilege('authenticated', p.oid, 'execute') OR NOT has_function_privilege('service_role', p.oid, 'execute'))`)
  assert.deepEqual(open, [])
  const tables = await db.sql(`SELECT c.relname FROM pg_class c WHERE c.relname IN ('film_edits', 'film_aliases') AND NOT c.relrowsecurity`)
  assert.deepEqual(tables, [])
})
