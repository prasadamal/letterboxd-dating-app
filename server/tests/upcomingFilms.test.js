import test from 'node:test'
import assert from 'node:assert/strict'

process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-service-role-key-000000'
process.env.JWT_SECRET ||= 'test-jwt-secret-0000000000'

const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')
const { supabase } = await import('../supabaseClient.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')
const { everyFilm, movieCatalog } = await import('../movieCatalog.js')
const { upcomingFilms, LOOKED_ON } = await import('../data/upcomingFilms.js')
const { films2026 } = await import('../data/catalog2026.js')
const { isOut, lastDayOf, laterDate, latestDay } = await import('../lib/films/releaseDate.js')
const { parseItems } = await import('../lib/films/wikidataSearch.js')
const { matchComing } = await import('../lib/filmSearch.js')
const { tastePicks } = await import('../lib/films/starterPicks.js')
const { comingFilms, forgetReleaseDates, rememberReleaseDates } = await import('../services/comingService.js')
const { asStored, filmIndex, getCollections, getTopFilmsPage, searchFilmsNow } = await import('../services/filmService.js')
const { forgetFilmCatalogue } = await import('../services/filmCatalogueService.js')

const ME = '00000000-0000-4000-8000-000000000001'
const at = (day, time = '12:00') => Date.parse(`${day}T${time}:00Z`)
const mine = (title) => upcomingFilms.find((film) => film.title === title)

/** Runs `check` on this day with these films in the database. */
async function onDay(t, day, films, check, more = {}) {
  t.mock.timers.enable({ apis: ['Date'], now: at(day) })
  const rows = films.map(({ out_on: _, ...film }) => ({ wikidata_id: null, source: 'catalog', search_terms: film.title.toLowerCase(), ...film }))
  const db = useMemoryDatabase(supabase, {
    users: [{ id: ME, auth_version: 0, is_active: true, top_movie_ids: [], hated_movie_ids: [], favorite_movie_id: null }],
    movies: rows,
    movie_rating_stats: [],
    ...more
  })
  forgetFilmCatalogue()
  forgetReleaseDates()
  await filmIndex.refresh()
  try {
    await check({ rows: (table) => db.db[table] || [] })
  } finally {
    db.restore()
    forgetFilmCatalogue()
    forgetReleaseDates()
    t.mock.timers.reset()
  }
}
const old = [
  { id: 1, title: 'The Shawshank Redemption', year: 1994, genres: ['Drama'], origin_language: 'English', tags: ['canon'], popularity: 85 },
  { id: 2218, title: 'Dragon', year: 2025, genres: ['Comedy'], origin_language: 'Tamil', tags: [], popularity: 45 },
  { id: 1792, title: 'Lokah Chapter 1: Chandra', year: 2025, genres: ['Fantasy'], origin_language: 'Malayalam', tags: [], popularity: 44 }
]

test('the list: real dates, one film each, and ids no other film has', () => {
  assert.equal(new Set(everyFilm.map((film) => film.id)).size, everyFilm.length)
  assert.equal(new Set(upcomingFilms.map((film) => `${film.title}|${film.origin_language}`)).size, upcomingFilms.length)
  for (const film of upcomingFilms) {
    assert.match(film.out_on ?? '2027', /^20\d\d(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/, film.title)
    if (film.out_on?.length === 10) assert.equal(new Date(`${film.out_on}T00:00:00Z`).toISOString().slice(0, 10), film.out_on, film.title)
    assert.ok(film.out_on === null || film.out_on >= LOOKED_ON.slice(0, film.out_on.length), `${film.title} was out already`)
    assert.ok(film.title && film.popularity >= 5 && film.popularity <= 60 && film.in_deck === false)
    assert.equal(film.year, Number((film.out_on || '2027').slice(0, 4)))
  }
  const room = Math.min(...upcomingFilms.map((film) => film.id)) - Math.max(...films2026.map((film) => film.id))
  assert.ok(room > 100, 'films of 2026 can still be added to their own list')
  for (const film of upcomingFilms) assert.ok(!movieCatalog.some((other) => other.title === film.title && other.year === film.year), film.title)
})

test('out from its day on, wherever it is that day first; a month or a year only once it is over', () => {
  assert.equal(isOut('2027-04-14', at('2027-04-13', '09:59')), false)
  assert.equal(isOut('2027-04-14', at('2027-04-13', '10:00')), true, 'the 14th has begun in the Pacific')
  assert.equal(isOut('2027-04', at('2027-04-30', '09:59')), false)
  assert.equal(isOut('2027-04', at('2027-05-01')), true)
  assert.equal(isOut('2027', at('2027-12-30')), false)
  assert.equal(isOut('2027', at('2028-01-01')), true)
  assert.equal(isOut(null, at('2099-01-01')), false)
  assert.equal(latestDay(at('2026-12-31', '10:00')), '2027-01-01')
  assert.deepEqual(['2028', null, '2027-05', '2027-05-31', '2027', '2027-06-01'].sort((a, b) => (lastDayOf(a) < lastDayOf(b) ? -1 : 1)), ['2027-05-31', '2027-05', '2027-06-01', '2027', '2028', null])
})

test('a date from Wikidata: a film put off is later than we say, and an old date that stayed there changes nothing', () => {
  assert.equal(laterDate('2027-04-14', '2027-07-09', LOOKED_ON), '2027-07-09')
  assert.equal(laterDate('2027-04-14', '2026-12-18', LOOKED_ON), '2027-04-14')
  assert.equal(laterDate('2027', '2027-08-12', LOOKED_ON), '2027-08-12')
  assert.equal(laterDate('2027', '2026-05-27', LOOKED_ON), '2027')
  assert.equal(laterDate('2027-04-14', '2027', LOOKED_ON), '2027-04-14')
  assert.equal(laterDate(null, '2026-05-27', LOOKED_ON), null)
  assert.equal(laterDate(null, '2027-09-17', LOOKED_ON), '2027-09-17')
  assert.equal(laterDate(null, null, LOOKED_ON), null)
})

test('the date of a film on Wikidata, as exactly as it stands there', () => {
  const claim = (value, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value } } })
  const date = (time, precision, rank) => claim({ time: `+${time}T00:00:00Z`, precision }, rank)
  const out = (...dates) => parseItems([{ id: 'Q1', labels: { en: { value: 'A film' } }, claims: { P31: [claim({ id: 'Q11424' })], P577: dates } }], () => '')[0].out_on
  assert.equal(out(date('2027-04-14', 11)), '2027-04-14')
  assert.equal(out(date('2027-05-01', 10)), '2027-05')
  assert.equal(out(date('2027-05-00', 10)), '2027-05')
  assert.equal(out(date('2027-01-01', 9)), '2027')
  assert.equal(out(date('2027-12-17', 11), date('2027-12-15', 11), date('2027-01-01', 9)), '2027-12-15', 'the first country')
  assert.equal(out(date('2027-04-07', 11), date('2027-08-12', 11, 'preferred')), '2027-08-12', 'the one its editors prefer')
  assert.equal(out(date('2026-12-18', 11, 'deprecated'), date('2027-04-14', 11)), '2027-04-14')
})

test('words that ask for what is still to come, and titles that only sound like it', () => {
  const languages = new Set(['Malayalam', 'Hindi', 'Tamil'])
  const asked = (term) => matchComing(term, languages, 2027)
  assert.deepEqual(asked('Upcoming'), { language: null, year: null })
  assert.deepEqual(asked('coming soon'), { language: null, year: null })
  assert.deepEqual(asked('upcoming malayalam movies'), { language: 'Malayalam', year: null })
  assert.deepEqual(asked('Hindi upcoming'), { language: 'Hindi', year: null })
  assert.deepEqual(asked('2027'), { language: null, year: 2027 })
  assert.deepEqual(asked('upcoming films 2028'), { language: null, year: 2028 })
  for (const title of ['2012', '2046', 'Coming Soon to Darkness', 'Malayalam', 'Homecoming', 'Spider-Man']) {
    assert.equal(asked(title) === null || title === '2046', true, title)
  }
})

test('found and saved like any film, with its date, and never asked about: search, charts, collections, suggestions', async (t) => {
  await onDay(t, '2027-01-02', [...old, ...upcomingFilms], async () => {
    const search = async (q) => (await searchFilmsNow(ME, q, 20, { lookup: null })).films
    const [varanasi] = await search('varanasi')
    assert.equal(varanasi.title, 'Varanasi')
    assert.deepEqual(varanasi.upcoming, { on: '2027' })
    assert.deepEqual((await search('mattancherry'))[0].upcoming, { on: null })
    assert.deepEqual((await search('love and war'))[0].upcoming, { on: '2027-01-21' })
    assert.deepEqual((await search('kathanar'))[0].title, 'Kathanar: The Wild Sorcerer')
    assert.ok((await search('shawshank')).every((film) => !('upcoming' in film)), 'nothing new on a film that is out')
    assert.ok(!('upcoming' in (await search('mysaa'))[0]), 'in cinemas since yesterday')

    const all = await search('upcoming')
    assert.equal(all.length, upcomingFilms.filter((film) => !isOut(film.out_on, at('2027-01-02'))).length, 'all of them at once')
    assert.deepEqual(all.slice(0, 2).map((film) => film.title), ['Golmaal 5', 'Padayaatra'], 'the next ones first, the better known one on top')
    assert.ok(all.every((film) => film.upcoming) && all.at(-1).upcoming.on === null)
    const malayalam = await search('upcoming malayalam')
    assert.ok(malayalam.length >= 10 && malayalam.every((film) => film.origin_language === 'Malayalam' && film.upcoming))
    assert.deepEqual((await search('2028')).map((film) => film.title), ['The Batman: Part II', 'Ramayana: Part 2'])
    assert.deepEqual((await search('malayalam')).map((film) => film.title), ['Lokah Chapter 1: Chandra'], 'a language is for films to rate')

    for (const fresh of [false, true]) {
      const { films } = await getTopFilmsPage(ME, { limit: 100, fresh })
      assert.deepEqual(films.map((film) => film.id).sort((a, b) => a - b), [1, 1792, 2218, mine('Mysaa').id])
    }
    const cinema = (await getCollections()).find((c) => c.key === 'malayalam')
    if (cinema) assert.equal(cinema.count, 0)
  })
  const offered = [0, 1, 2, 3, 4, 5].flatMap((page) => tastePicks({ languages: ['Malayalam', 'Tamil'], genres: ['Fantasy', 'Action'], page }))
  assert.ok(offered.length && offered.every((film) => !mine(film.title) || film.year < 2027))
})

/** The app as a phone sees it. */
async function withApp(run) {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const headers = { Authorization: `Bearer ${signToken({ id: ME, authVersion: 0 })}`, 'Content-Type': 'application/json' }
  try {
    await run(async (method, path, body) => {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) })
      return { status: res.status, body: await res.json() }
    })
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('before its day no answer, diary entry or favourite is taken, and nothing is stored; saving works', async (t) => {
  const film = mine('Love & War')
  await onDay(t, '2027-01-19', [...old, ...upcomingFilms], async (db) => {
    await withApp(async (ask) => {
      for (const reaction of ['love', 'hate', 'meh', 'skip']) {
        const { status, body } = await ask('POST', `/movies/${film.id}/rate`, { reaction })
        assert.equal(status, 409)
        assert.equal(body.code, 'FILM_NOT_OUT')
        assert.match(body.message, /^Love & War isn’t out yet\. Save it/)
      }
      assert.equal((await ask('POST', `/movies/${film.id}/diary`, { watchedOn: '2027-01-18', stars: 10 })).body.code, 'FILM_NOT_OUT')
      assert.equal((await ask('PUT', '/users/film-picks', { loved: [1, film.id], hated: [] })).body.code, 'FILM_NOT_OUT')
      assert.deepEqual([db.rows('user_ratings'), db.rows('diary_entries')], [[], []])
      assert.deepEqual(db.rows('users')[0].top_movie_ids, [])

      assert.deepEqual((await ask('PUT', `/movies/${film.id}/watchlist`)).body, { id: film.id, saved: true })
      // The database joins the film; the stand-in does not.
      Object.assign(db.rows('watchlist')[0], { movies: film })
      const [saved] = (await ask('GET', '/movies/watchlist')).body.films
      assert.deepEqual([saved.title, saved.upcoming], ['Love & War', { on: '2027-01-21' }])
      // Films that are out are rated as ever.
      assert.equal((await ask('POST', '/movies/1/rate', { reaction: 'love' })).status, 200)
    })
  })
})

test('on its day it is a film like any other', async (t) => {
  const film = mine('Love & War')
  await onDay(t, '2027-01-21', [...old, ...upcomingFilms], async (db) => {
    await withApp(async (ask) => {
      assert.ok(!('upcoming' in (await ask('GET', '/movies/search?q=love%20%26%20war')).body.films[0]))
      assert.equal((await ask('POST', `/movies/${film.id}/rate`, { reaction: 'love' })).status, 200)
      assert.equal(db.rows('user_ratings')[0].movie_id, film.id)
      assert.ok((await getTopFilmsPage(ME, { limit: 100 })).films.some((f) => f.id === film.id))
    })
  })
})

test('a film found on Wikidata before it is out keeps its date, and follows it when it moves', async (t) => {
  const found = { id: 1000001, title: 'A Film of Next Winter', year: 2027, genres: [], origin_language: 'French', tags: [], popularity: 10, source: 'wikidata', wikidata_id: 'Q77' }
  const fauzi = mine('Fauzi')
  await onDay(t, '2027-01-02', [...old, ...upcomingFilms, found], async (db) => {
    const when = async (film) => (await comingFilms())(film)
    assert.equal(await when(found), null, 'nothing known: a film of this year is out')
    await rememberReleaseDates([{ ...found, out_on: '2027-12-01' }, { ...old[1], out_on: '2025-02-21' }, { ...fauzi, out_on: '2026-12-18' }])
    assert.deepEqual(await when(found), { on: '2027-12-01' })
    assert.deepEqual(await when(fauzi), { on: '2027-04-14' }, 'the date from before it was put off is not believed')
    assert.ok(!db.rows('upcoming_films').some((row) => row.movie_id === 2218), 'films that are out are not kept there')
    await rememberReleaseDates([{ ...found, out_on: '2027-01-01' }, { ...fauzi, out_on: '2027-08-06' }])
    assert.equal(await when(found), null, 'out after all')
    assert.deepEqual(await when(fauzi), { on: '2027-08-06' })
    assert.deepEqual(await when({ id: 1000002, year: 2028 }), { on: '2028' }, 'a film of a year to come is never out')
  })
})

test('without the table (before its migration) our own dates still hold, and searching goes on', async (t) => {
  await onDay(t, '2027-01-02', [...old, ...upcomingFilms], async (db) => {
    const from = supabase.from
    supabase.from = (table) => {
      if (table === 'upcoming_films') throw new Error('relation "upcoming_films" does not exist')
      return from(table)
    }
    try {
      forgetReleaseDates()
      const { films } = await searchFilmsNow(ME, 'spirit', 20, { lookup: null })
      assert.deepEqual(films[0].upcoming, { on: '2027-10-29' })
      await assert.rejects(rememberReleaseDates([{ id: 1000001, year: 2027, out_on: '2027-12-01' }]))
    } finally {
      supabase.from = from
    }
    assert.deepEqual(db.rows('upcoming_films'), [])
  })
})

test('Wikidata’s own row for one of these films is stored as ours, whatever it is called or dated there', () => {
  const hit = (more) => ({ wikidata_id: 'Q1', title: 'Frozen III', year: 2027, origin_language: 'English', imdb_id: null, search_terms: 'frozen iii | frozen 3', ...more })
  const named = (film) => asStored([film]).map(({ title, year }) => [title, year])[0]
  assert.deepEqual(named(hit()), ['Frozen 3', 2027])
  assert.deepEqual(named(hit({ title: 'Kathanar – The Wild Sorcerer', year: 2026, origin_language: 'Malayalam', search_terms: 'kathanar – the wild sorcerer' })), ['Kathanar: The Wild Sorcerer', 2027])
  assert.deepEqual(named(hit({ title: 'How to Train Your Dragon 2', year: 2014, search_terms: 'how to train your dragon 2' })), ['How to Train Your Dragon 2', 2014], 'the film of 2014 is another one')
  assert.deepEqual(named(hit({ title: 'Spirit', year: 2027, origin_language: 'French', search_terms: 'spirit' })), ['Spirit', 2027])
})

test('the migration: one date per film, written as we write them, gone with the film, and only the API reads it', async () => {
  const { readFile } = await import('node:fs/promises')
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.movies (id integer PRIMARY KEY, title text NOT NULL DEFAULT '', year integer, genres text[] NOT NULL DEFAULT '{}', popularity integer NOT NULL DEFAULT 1, wikidata_id text);
      INSERT INTO public.movies VALUES (1), (2), (3);`)
    const migration = await readFile(new URL('../../supabase/migrations/20270101180000_upcoming_films.sql', import.meta.url), 'utf8')
    await db.exec(migration)
    await db.exec(migration) // Safe to reapply.
    const add = (id, on) => db.query('INSERT INTO upcoming_films VALUES ($1, $2)', [id, on])
    await add(1, '2027-04-14')
    await add(2, '2027-05')
    await add(3, '2028')
    await assert.rejects(add(1, '2028'), (error) => error.code === '23505')
    await assert.rejects(add(99, '2028'), (error) => error.code === '23503')
    await db.query('DELETE FROM movies WHERE id = 1')
    await db.exec('INSERT INTO movies VALUES (4)')
    for (const wrong of ['14 April 2027', '2027-4-14', '2027-', '']) await assert.rejects(add(4, wrong), /check constraint/)
    assert.deepEqual((await db.query('SELECT movie_id FROM upcoming_films ORDER BY movie_id')).rows, [{ movie_id: 2 }, { movie_id: 3 }])
    for (const role of ['anon', 'authenticated']) {
      const { rows } = await db.query(`SELECT has_table_privilege('${role}', 'public.upcoming_films', 'SELECT, INSERT, UPDATE, DELETE') AS result`)
      assert.equal(rows[0].result, false, role)
    }
    assert.equal((await db.query("SELECT relrowsecurity AS result FROM pg_class WHERE relname = 'upcoming_films'")).rows[0].result, true)
  } finally {
    await db.close()
  }
})
