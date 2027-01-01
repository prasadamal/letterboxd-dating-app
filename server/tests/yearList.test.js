import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
process.env.JWT_SECRET = 'isolated-year-list-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { createYearList, cinemaOf, listed, yearList } = await import('../services/yearListService.js')
const { createFilmIndex } = await import('../services/filmIndexService.js')
const { filmIndex, inTurn, premieredEarly } = await import('../services/filmService.js')
const { forgetFilmCatalogue } = await import('../services/filmCatalogueService.js')
const { createOmdbSearch, parseOmdbFilm, popularityFromVotes } = await import('../lib/films/omdbFilms.js')
const { parseItems } = await import('../lib/films/wikidataSearch.js')
const { editorialPicks, newFilmsWith, NEW_PLACES } = await import('../lib/films/starterPicks.js')
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

// The films people add to "My top 10 of 2026": checked, then there for the next person (services/yearListService.js).
const row = (id, title, year, more = {}) => ({ id, title, year, genres: ['Drama'], origin_language: 'Tamil', tags: [], popularity: 30, ...more })

/** A list over made-up films; `outside` are the places asked, each a function (title) → films to store, or a status. */
function makeList(films, { marks = [], outside = [], clock = { now: 1_000_000 }, waitMs = 200 } = {}) {
  const asked = outside.map(() => [])
  const index = createFilmIndex({ loadFilms: async () => films.map((film) => ({ ...film })), now: () => clock.now })
  const list = createYearList({
    year: 2026,
    index,
    waitMs,
    now: () => clock.now,
    lookups: outside.map((answer, i) => ({
      lookup: async (title, who) => {
        asked[i].push([title, who])
        const found = await answer(title)
        if (!Array.isArray(found)) return found
        films.push(...found.filter((film) => !films.some((known) => known.id === film.id)))
        await index.refresh()
        return { status: 'imported', imported: found.length }
      }
    })),
    readMarks: async () => marks.map((mark) => ({ ...mark })),
    readFilms: async (year) => films.filter((film) => film.year === year),
    rowsById: async (ids) => new Map(films.filter((film) => ids.includes(film.id)).map((film) => [film.id, film])),
    count: async (year, id) => {
      const mark = marks.find((m) => m.movie_id === id)
      if (!mark && films.find((film) => film.id === id)?.year !== year) return null
      if (mark) mark.times += 1
      else marks.push({ movie_id: id, times: 1, hidden: false })
      return marks.find((m) => m.movie_id === id).times
    }
  })
  return { list, asked, clock }
}
const titles = (found) => found.films.map((film) => film.title)

test('a film one person adds is there for the next, under its proper title', async () => {
  const films = [row(1, 'Premalu', 2024)]
  const { list, asked } = makeList(films, { outside: [async () => [row(1_000_001, 'Modha Rathiri', 2026)]] })
  assert.deepEqual(await list.list(), [])

  const found = await list.find('  modha   rathiri ', 'asha')
  assert.deepEqual([titles(found), found.exact, found.checked], [['Modha Rathiri'], true, true])
  assert.deepEqual(asked, [[['modha rathiri', 'asha']]])
  assert.equal((await list.list())[0].added, false, 'looking it up is not adding it')

  await list.add(found.films[0].id)
  const [next] = await list.list()
  assert.deepEqual([next.title, next.cinema, next.language, next.added], ['Modha Rathiri', 'tamil', 'Tamil', true])
  assert.deepEqual((await list.mostAdded(5)).map((film) => film.title), ['Modha Rathiri'], 'Explore shows it too')

  // The next person who types it costs nobody a question, however they spell it.
  assert.deepEqual(titles(await list.find('Modha Rathiri', 'ben')), ['Modha Rathiri'])
  assert.equal(asked[0].length, 1)
  for (const spelled of ['modha rathri', 'Modha Ratiri', 'Moda Rathiri', 'Moderaatri']) {
    const guess = await list.find(spelled, 'ben')
    assert.deepEqual([titles(guess), guess.exact], [['Modha Rathiri'], false], `${spelled}: offered, for the person to confirm`)
  }
})

test('a film of another year is named, not shared; one nobody knows is neither', async () => {
  const films = [row(1, 'Premalu', 2024, { origin_language: 'Malayalam' }), row(2, 'Michael', 1996, { popularity: 50 }), row(3, 'Michael', 2011, { popularity: 9 }), row(4, 'The King', 2019, { search_terms: 'the king | michael' })]
  const { list, asked } = makeList(films, { outside: [async () => [], async () => []] })
  assert.deepEqual(await list.find('premalu', 'a'), { films: [], exact: false, elsewhere: { title: 'Premalu', year: 2024 }, checked: true })
  assert.deepEqual((await list.find('Michael', 'a')).elsewhere, { title: 'Michael', year: 2011 }, 'the newest one of that name, and not one that only once had it')
  assert.deepEqual(await list.find('Asdf qwer', 'a'), { films: [], exact: false, elsewhere: null, checked: true })
  assert.deepEqual(asked.map((questions) => questions.length), [3, 3], 'both places were asked')
  await assert.rejects(list.add(1), (error) => error.status === 404 && error.code === 'NOT_THIS_YEAR')
  for (const id of [0, -1, 1.5, '7', null, undefined, 2 ** 40]) await assert.rejects(list.add(id), (error) => error.status === 400)
  assert.deepEqual(await list.list(), [])
  assert.deepEqual(await list.find('x', 'a'), { films: [], exact: false, elsewhere: null, checked: true }, 'one letter asks nobody')
})

test('both places are asked at once, and the first to have the very film is enough', async () => {
  const later = (ms, films) => () => new Promise((resolve) => setTimeout(() => resolve(films), ms))
  const began = Date.now()
  for (const outside of [[async () => [row(10, 'Kara', 2026)], () => new Promise(() => {})], [() => new Promise(() => {}), async () => [row(10, 'Kara', 2026)]]]) {
    const { list, asked } = makeList([], { outside, waitMs: 3000 })
    const found = await list.find('Kara', 'a')
    assert.deepEqual([titles(found), found.exact, found.checked, asked.map((questions) => questions.length)], [['Kara'], true, true, [1, 1]])
  }
  // Something like it from one is no reason not to wait for the other, and the wait is for both together.
  const both = await makeList([], { outside: [later(150, [row(12, 'Kara Nights', 2026)]), later(300, [row(13, 'Kara', 2026)])], waitMs: 3000 }).list.find('Kara', 'a')
  assert.deepEqual([titles(both), both.exact], [['Kara', 'Kara Nights'], true])
  const late = await makeList([], { outside: [later(40, [row(12, 'Kara Nights', 2026)]), later(1500, [])], waitMs: 200 }).list.find('Kara', 'a')
  assert.deepEqual([titles(late), late.exact], [['Kara Nights'], false])
  assert.ok(Date.now() - began < 1200, 'nobody waited for the slow ones')
  // Nothing is asked for a film that is here.
  const here = makeList([row(10, 'Kara', 2026)], { outside: [async () => assert.fail('not needed')] })
  assert.deepEqual(titles(await here.list.find('Kara', 'a')), ['Kara'])
  // A longer title that begins with the same word may not be the one meant: the second place may know it.
  const second = makeList([row(5, 'Modha Rathiri', 2026)], { outside: [async () => [], async () => [row(11, 'Modha', 2026, { origin_language: 'Malayalam' })]] })
  const found = await second.list.find('Modha', 'a')
  assert.deepEqual([titles(found), found.exact], [['Modha', 'Modha Rathiri'], true])
})

test('two films of one name are both offered, and one film under two rows only once', async () => {
  const two = makeList([row(5, 'Kara', 2026), row(6, 'Kara', 2026, { origin_language: 'Turkish' })])
  const found = await two.list.find('kara', 'a')
  assert.deepEqual([found.films.map((film) => film.language), found.exact], [['Tamil', 'Turkish'], false])
  const copies = [row(2743, 'Modha Rathiri', 2026), row(1_000_001, 'Modha Rathiri', 2026), row(1_000_002, 'Modha Rathiri', 2026, { source: 'wikidata' })]
  assert.deepEqual((await makeList(copies).list.find('modha rathiri', 'a')).films.map((film) => film.id), [2743])
  assert.deepEqual((await makeList(copies).list.list()).map((film) => film.id), [2743])
  assert.deepEqual((await makeList(copies.slice(1)).list.list()).map((film) => film.id), [1_000_001])
})

test('a place that does not answer, or takes too long, is not taken for "no such film"', async () => {
  for (const outside of [async () => ({ status: 'limited', imported: 0 }), async () => { throw new Error('down') }, () => new Promise(() => {})]) {
    const found = await makeList([], { outside: [outside], waitMs: 20 }).list.find('Kara', 'a')
    assert.deepEqual([found.films, found.checked], [[], false])
  }
})

test('films another copy of the server stored are found once their search is known', async () => {
  const films = []
  const clock = { now: 1_000_000 }
  const { list } = makeList(films, { clock, outside: [async () => (films.push(row(9, 'Kara', 2026)), { status: 'cached', imported: 0, found: 1, lookedUpAt: clock.now })] })
  await list.list()
  assert.deepEqual(titles(await list.find('Kara', 'a')), ['Kara'])
})

test('a film taken off the list by hand is gone for everybody', async () => {
  const { list } = makeList([row(7, 'Kara', 2026), row(8, 'Blast', 2026)], { marks: [{ movie_id: 7, times: 3, hidden: true }, { movie_id: 8, times: 1, hidden: false }] })
  assert.deepEqual((await list.list()).map((film) => film.title), ['Blast'])
  assert.deepEqual((await list.find('Kara', 'a')).films, [])
  assert.deepEqual((await list.mostAdded(5)).map((film) => film.title), ['Blast'])
})

test('a festival film of the year before counts once it was in cinemas this year; an old film shown again does not', async () => {
  const item = (id, ...dates) => ({ id, labels: { en: { value: id } }, claims: { P31: [{ mainsnak: { datavalue: { value: { id: 'Q11424' } } } }], P577: dates.map((date) => ({ mainsnak: { datavalue: { value: { time: `+${date}T00:00:00Z` } } } })) } })
  const films = parseItems([item('Q1', '2026-02-06', '2025-09-05'), item('Q2', '1975-08-15', '2026-01-10'), item('Q3', '2025-03-01'), item('Q4', '2026-03-01')], () => '')
  assert.deepEqual(films.map((film) => [film.year, film.years]), [[2025, [2025, 2026]], [1975, [1975, 2026]], [2025, [2025]], [2026, [2026]]])
  assert.deepEqual(premieredEarly(films).map((film) => film.wikidata_id), ['Q1'])

  const { list } = makeList([row(21, 'Tuner', 2025), row(22, 'Other', 2025)], { marks: [{ movie_id: 21, times: 0, hidden: false }] })
  assert.deepEqual([titles(await list.find('tuner', 'a')), (await list.find('other', 'a')).elsewhere], [['Tuner'], { title: 'Other', year: 2025 }])
  await list.add(21)
  assert.deepEqual((await list.list()).map((film) => [film.title, film.added]), [['Tuner', true]])
})

test('the list is read at most once a minute, and an older one is used while the database is down', async () => {
  let reads = 0
  let down = false
  const clock = { now: 0 }
  const list = createYearList({
    year: 2026, index: null, lookups: [], now: () => clock.now, rowsById: async () => new Map(), count: null,
    readMarks: async () => { reads += 1; if (down) throw new Error('down'); return [] },
    readFilms: async () => [row(1, 'Kara', 2026)]
  })
  await Promise.all([list.list(), list.list()])
  await list.list()
  assert.equal(reads, 1)
  clock.now = 61_000
  down = true
  assert.equal((await list.list()).length, 1)
  list.forget()
  await assert.rejects(list.list(), /down/)
})

test('each film lands in one of the game’s cinemas, and never outshines the best known', () => {
  const at = (origin_language, genres = ['Drama']) => cinemaOf({ origin_language, genres })
  assert.deepEqual([at('Kannada'), at('Marathi'), at('Korean'), at('French'), at(''), at('English'), at('English', ['Horror']), at('Japanese', ['Animation'])], ['kannada', 'hindi', 'east-asia', 'festival', 'festival', 'hollywood', 'horror', 'family'])
  assert.equal(listed(row(1, 'X', 2026, { popularity: 60 }), 1_000_000).fame, 50)
  assert.equal(listed(row(1, 'X', 2026, { popularity: 5 })).fame, 13)
})

test('Explore keeps its places for the year’s films and has the added ones among them', () => {
  const added = [row(1_000_001, 'Modha Rathiri', 2026), row(1_000_002, 'Kara', 2026)]
  const fresh = newFilmsWith(added)
  const shown = new Set()
  for (let shuffle = 0; shuffle < Math.ceil(fresh.length / NEW_PLACES); shuffle += 1) {
    const picks = editorialPicks('member', new Set(), { shuffle, fresh })
    assert.equal(picks.length, 15)
    for (const film of picks) if (added.some((one) => one.id === film.id)) shown.add(film.title)
  }
  assert.deepEqual([...shown].sort(), ['Kara', 'Modha Rathiri'])
})

// IMDb's data ---------------------------------------------------------------------------------------------------------

const omdb = (more = {}) => ({ Response: 'True', Type: 'movie', Title: 'Modha Rathiri', Year: '2026', imdbID: 'tt42262473', Genre: 'Comedy, Drama', Language: 'Tamil, Telugu', imdbVotes: '1,204', ...more })

test('IMDb’s data about a film of the year, and what is never listed', () => {
  assert.deepEqual(parseOmdbFilm(omdb()), { imdb_id: 'tt42262473', title: 'Modha Rathiri', year: 2026, years: [2026], origin_language: 'Tamil', genres: ['Comedy', 'Drama'], popularity: 33 })
  for (const more of [{ Year: 'N/A' }, { Year: '2026–' }, { Type: 'series' }, { Genre: 'Adult, Drama' }, { Genre: 'Short, Comedy' }, { imdbID: 'x' }, { Title: 'N/A' }]) assert.equal(parseOmdbFilm(omdb(more)), null, JSON.stringify(more))
  assert.deepEqual([parseOmdbFilm(omdb({ Language: 'N/A', Genre: 'N/A' })).origin_language, parseOmdbFilm(omdb({ Genre: undefined })).genres], [null, []])
  // Made in 2025, in cinemas in January 2026: a film of this year. One from long ago, shown again, isn't.
  const years = (more) => parseOmdbFilm(omdb(more))
  assert.deepEqual(premieredEarly([years({ Year: '2025', Released: '14 Jan 2026' }), years({ Year: '2025', Released: '05 Dec 2025' }), years({ Year: '1975', Released: '10 Jan 2026' }), years({ Year: '2025', Released: 'N/A' })]).map((film) => film.years), [[2025, 2026]])
  assert.deepEqual([popularityFromVotes('N/A'), popularityFromVotes('950,000'), popularityFromVotes('99,000,000')], [5, 59, 60])
})

test('one question for a title typed in full; the list only when that brings nothing, and only matching titles', async () => {
  const asked = []
  const answers = (pick) => async (url) => {
    const params = Object.fromEntries(new URL(url).searchParams)
    asked.push(params)
    return new Response(JSON.stringify(pick(params)))
  }
  const whole = createOmdbSearch({ apiKey: 'k', fetchImpl: answers(() => omdb()) })
  assert.deepEqual((await whole('modha rathiri', 2026)).map((film) => film.title), ['Modha Rathiri'])
  assert.deepEqual(asked, [{ t: 'modha rathiri', y: '2026', type: 'movie', apikey: 'k' }])

  asked.length = 0
  const hit = (Title, imdbID, Year = '2026') => ({ Title, imdbID, Year, Type: 'movie' })
  const part = createOmdbSearch({ apiKey: 'k', fetchImpl: answers((p) => (p.t ? { Response: 'False', Error: 'Movie not found!' } : p.s ? { Response: 'True', Search: [hit('Modha Rathiri', 'tt42262473'), hit('Night Out', 'tt1234567'), hit('Modha', 'tt7654321', '2025')] } : omdb())) })
  assert.deepEqual((await part('modha', 2026)).map((film) => film.title), ['Modha Rathiri'])
  assert.deepEqual(asked.map((p) => p.i || Object.keys(p)[0]), ['t', 's', 't', 'tt42262473'])

  // No film of this year: the very title from another one, never something like it.
  const old = (Title) => createOmdbSearch({ apiKey: 'k', fetchImpl: answers((p) => (p.t && !p.y ? omdb({ Title, Year: '2025', imdbID: 'tt7777777' }) : { Response: 'False', Error: 'Movie not found!' })) })
  assert.deepEqual((await old('Kaantha')('kaantha', 2026)).map((film) => [film.title, film.year]), [['Kaantha', 2025]])
  assert.deepEqual(await old('Kaantha Returns')('kaantha', 2026), [])

  const none = createOmdbSearch({ apiKey: 'k', fetchImpl: answers(() => ({ Response: 'False', Error: 'Movie not found!' })) })
  assert.deepEqual(await none('asdf', 2026), [])
})

test('a used-up allowance or an outage is an error, not "no such film", and a copy of the server asks only so often a day', async () => {
  const says = (body, status = 401) => createOmdbSearch({ apiKey: 'k', fetchImpl: async () => new Response(JSON.stringify(body), { status }) })
  await assert.rejects(says({ Response: 'False', Error: 'Request limit reached!' })('x', 2026), (error) => error.status === 401)
  await assert.rejects(createOmdbSearch({ apiKey: 'k', fetchImpl: async () => { throw new Error('reset') } })('x', 2026), /unreachable/)
  let calls = 0
  let time = 0
  const few = createOmdbSearch({ apiKey: 'k', perDay: 2, now: () => time, fetchImpl: async () => { calls += 1; return new Response(JSON.stringify(omdb())) } })
  await few('modha rathiri', 2026)
  await few('modha rathiri', 2026)
  await assert.rejects(few('modha rathiri', 2026), (error) => error.status === 429)
  time = 24 * 60 * 60 * 1000
  await few('modha rathiri', 2026)
  assert.equal(calls, 3)
})

// The database ----------------------------------------------------------------------------------------------------------

test('the database: one row per film whichever place knew it first, and only films of the year are counted', async () => {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE movies(id integer PRIMARY KEY, title text NOT NULL, year integer, genres text[] NOT NULL DEFAULT '{}',
        franchise text, popularity integer NOT NULL DEFAULT 1, in_deck boolean NOT NULL DEFAULT false,
        origin_language text NOT NULL DEFAULT 'English', tags text[] NOT NULL DEFAULT '{}');
      INSERT INTO movies(id, title, year, origin_language) VALUES (1, 'Kara', 2026, 'Tamil'), (2, 'Premalu', 2024, 'Malayalam'), (3, 'Tuner', 2025, 'English');
    `)
    const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')
    await db.exec(await migration('20261203120000_wikidata_film_lookup'))
    const change = await migration('20270101120000_year_list_films')
    await db.exec(change)
    await db.exec(change) // Safe to reapply.
    const rows = async (sql, args = []) => (await db.query(sql, args)).rows
    const imdb = async (film) => (await rows('SELECT import_imdb_film($1::jsonb) AS id', [JSON.stringify(film)]))[0].id
    const wikidata = async (film) => (await rows('SELECT * FROM import_wikidata_films($1::jsonb)', [JSON.stringify([film])]))[0].movie_id
    const add = async (id) => (await rows('SELECT add_year_list_film(2026, $1) AS times', [id]))[0]?.times ?? null

    const film = { imdb_id: 'tt42262473', title: 'Modha Rathiri', year: 2026, origin_language: 'Tamil', genres: ['Comedy'], popularity: 33 }
    const id = await imdb(film)
    assert.ok(id >= 1_000_000)
    assert.equal(await imdb({ ...film, title: 'Modha Rathri' }), id, 'the same IMDb id is the same film')
    assert.deepEqual(await rows('SELECT title, source, in_deck, search_terms, genres FROM movies WHERE id = $1', [id]), [{ title: 'Modha Rathiri', source: 'imdb', in_deck: false, search_terms: 'modha rathiri', genres: ['Comedy'] }])
    assert.equal(await wikidata({ wikidata_id: 'Q77', title: 'First Night', year: 2026, imdb_id: 'tt42262473', search_terms: 'first night | மொத ராத்திரி' }), id, 'Wikidata’s other name for it joins the row')
    assert.match((await rows('SELECT search_terms FROM movies WHERE id = $1', [id]))[0].search_terms, /^modha rathiri \| first night \| மொத/)

    assert.equal(await imdb({ imdb_id: 'tt1111111', title: 'kara', year: 2026, origin_language: 'Tamil' }), 1, 'our own film gets its IMDb id')
    assert.notEqual(await imdb({ imdb_id: 'tt2222222', title: 'Kara', year: 2026, origin_language: 'Turkish' }), 1, 'its namesake does not take its place')
    for (const bad of [{}, { ...film, imdb_id: 'nm1' }, { ...film, imdb_id: 'tt3333333', title: '' }, { ...film, imdb_id: 'tt3333333', year: null }]) assert.equal(await imdb(bad), null)
    // A catalog film with an IMDb id of its own is found by it, whatever its year there; without one nothing changes.
    assert.equal(await wikidata({ wikidata_id: 'Q78', title: 'Premalu', year: 2024, imdb_id: null, search_terms: 'premalu' }), 2)

    assert.deepEqual([await add(id), await add(id), await add(1)], [1, 2, 1])
    assert.deepEqual([await add(2), await add(3), await add(999)], [null, null, null])
    await db.exec('INSERT INTO year_list_films(year, movie_id) VALUES (2026, 3)')
    assert.equal(await add(3), 1, 'a festival film of the year before, once marked')

    for (const role of ['anon', 'authenticated']) {
      for (const fn of ['add_year_list_film(integer, integer)', 'import_imdb_film(jsonb)', 'import_wikidata_films(jsonb)']) assert.equal((await rows(`SELECT has_function_privilege('${role}', 'public.${fn}', 'EXECUTE') AS ok`))[0].ok, false, `${role} ${fn}`)
      assert.equal((await rows(`SELECT has_table_privilege('${role}', 'public.year_list_films', 'SELECT') AS ok`))[0].ok, false)
    }
    assert.equal((await rows(`SELECT relrowsecurity AS on FROM pg_class WHERE relname = 'year_list_films'`))[0].on, true)
  } finally {
    await db.close()
  }
})

test('a film found in IMDb’s data is in the same answer, though the shared list was read before', async () => {
  const stand = useMemoryDatabase(supabase, { movies: [row(5, 'Premalu', 2024)], year_list_films: [], movie_rating_stats: [] })
  filmIndex.clear()
  forgetFilmCatalogue()
  try {
    assert.equal((await filmIndex.all()).length, 1)
    stand.db.movies.push(row(1_000_001, 'With Love', 2026, { source: 'imdb', wikidata_id: null, search_terms: 'with love' }), row(1_000_002, 'Primate', 2025, { source: 'wikidata', wikidata_id: 'Q5', search_terms: 'primate' }))
    await filmIndex.refresh()
    assert.deepEqual((await filmIndex.match('with love')).map(({ film }) => film.id), [1_000_001])
    assert.deepEqual((await filmIndex.match('primate')).map(({ film }) => film.id), [1_000_002])
  } finally {
    stand.restore()
    filmIndex.clear()
    forgetFilmCatalogue()
  }
})

test('films from both places are stored one after the other, also after one failed', async () => {
  const said = []
  const store = (name, ms, fails) => inTurn(async () => {
    said.push(`${name} begins`)
    await new Promise((resolve) => setTimeout(resolve, ms))
    said.push(`${name} ends`)
    if (fails) throw new Error(name)
    return name
  })
  const all = await Promise.allSettled([store('a', 20, true), store('b', 1), store('c', 1)])
  assert.deepEqual(all.map((one) => one.value || one.reason.message), ['a', 'b', 'c'])
  assert.deepEqual(said, ['a begins', 'a ends', 'b begins', 'b ends', 'c begins', 'c ends'])
})

// Over HTTP -------------------------------------------------------------------------------------------------------------

test('without an account: the list, the check and adding a film, which the next caller sees', async () => {
  const stand = useMemoryDatabase(supabase, { movies: [row(2743, 'Modha Rathiri', 2026), row(5, 'Premalu', 2024)], year_list_films: [], movie_rating_stats: [] }, {
    rpc: async (name, { p_year, p_movie_id }) => {
      assert.equal(name, 'add_year_list_film')
      const film = stand.db.movies.find((movie) => movie.id === p_movie_id && movie.year === p_year)
      if (film) stand.db.year_list_films.push({ year: p_year, movie_id: film.id, times: 1, hidden: false })
      return { data: film ? 1 : null, error: null }
    }
  })
  filmIndex.clear()
  forgetFilmCatalogue()
  yearList.forget()
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/public/top10/2026`
  const read = async (path) => (await fetch(base + path)).json()
  const add = (body) => fetch(`${base}/films`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    assert.deepEqual((await read('')).films.map((film) => [film.title, film.added]), [['Modha Rathiri', false]])
    const found = await read('/find?q=modha%20rathri')
    assert.deepEqual([found.films.map((film) => film.id), found.exact], [[2743], false])
    assert.deepEqual((await read('/find?q=Premalu')).elsewhere, { title: 'Premalu', year: 2024 })
    assert.deepEqual((await read('/find')).films, [])
    assert.deepEqual((await read('/find?q=a&q=b')).films, [])
    assert.equal((await add({ id: 2743 })).status, 201)
    assert.deepEqual((await read('')).films.map((film) => [film.title, film.added]), [['Modha Rathiri', true]])
    assert.equal((await add({ id: 5 })).status, 404)
    assert.equal((await add({ id: 'x' })).status, 400)
    assert.equal((await add({})).status, 400)
    assert.equal((await fetch(base.replace('2026', '2031'))).status, 404)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    stand.restore()
    filmIndex.clear()
    forgetFilmCatalogue()
    yearList.forget()
  }
})
