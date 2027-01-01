import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-service-role-key-000000'
process.env.JWT_SECRET ||= 'test-jwt-secret-0000000000'

const { lookupKey, foldName, parseBindings, catalogGenres, catalogLanguage, fetchWikidataFilms, buildQuery } = await import(
  '../lib/films/wikidataSearch.js'
)
const { createFilmLookup } = await import('../services/filmLookupService.js')
const { rankSearchResults } = await import('../services/filmService.js')

const binding = (fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { value: String(v) }]))
const drishyam = binding({
  f: 'http://www.wikidata.org/entity/Q15401703',
  enLabel: 'Drishyam',
  year: 2013,
  language: 'Malayalam',
  genres: 'thriller film|drama film',
  imdbId: 'tt3417422',
  links: 13,
  names: 'Drishyam|ദൃശ്യം',
  types: 'http://www.wikidata.org/entity/Q11424'
})

test('search keys are lowercase, plain and keep every script', () => {
  assert.equal(lookupKey('  The  Dark KNIGHT!! '), 'the dark knight')
  assert.equal(lookupKey('ദൃശ്യം'), 'ദൃശ്യം')
  assert.equal(lookupKey('x OR haswbstatement:P31=Q5'), 'x or haswbstatement p31 q5')
  assert.equal(lookupKey('ab'), '')
  assert.equal(foldName('Amélie'), 'amelie')
  assert.equal(foldName('ദൃശ്യം'), 'ദൃശ്യം', 'vowel signs of Indian scripts are kept')
  // The member's words go into the query only as one quoted string.
  assert.match(buildQuery('say "hi"'), /mwapi:srsearch "say \\"hi\\" haswbstatement:/)
})

test('Wikidata answers become catalog-shaped films; unusable ones are dropped', () => {
  const films = parseBindings([
    drishyam,
    binding({ f: 'http://www.wikidata.org/entity/Q1', enLabel: 'No year' }),
    binding({ f: 'not-a-qid', enLabel: 'Bad', year: 2000 })
  ])
  assert.equal(films.length, 1)
  const [film] = films
  assert.equal(film.wikidata_id, 'Q15401703')
  assert.equal(film.title, 'Drishyam')
  assert.equal(film.year, 2013)
  assert.equal(film.origin_language, 'Malayalam')
  assert.deepEqual(film.genres, ['Thriller', 'Drama'])
  assert.equal(film.imdb_id, 'tt3417422')
  assert.ok(film.popularity >= 5 && film.popularity <= 60)
  assert.ok(film.search_terms.includes('ദൃശ്യം') && film.search_terms.includes('drishyam'))
  assert.deepEqual(catalogGenres(['romantic comedy film', 'crime thriller film'], ['Q202866']), ['Animation', 'Romance', 'Thriller'])
  assert.equal(catalogLanguage('Mandarin Chinese'), 'Mandarin')
  assert.equal(catalogLanguage(undefined), null)
  const said = ['Brazilian Portuguese', 'Quebec French', 'British English', 'Swiss German', 'Egyptian Arabic', 'Bangla', 'Old English', 'Low German', 'Multiple languages', 'Tamil language']
  assert.deepEqual(said.map(catalogLanguage), ['Portuguese', 'French', 'English', 'German', 'Arabic', 'Bengali', 'Old English', 'Low German', null, 'Tamil'])
})

test('pornographic films are never stored; erotic thrillers are ordinary films', () => {
  const film = (id, genres) => binding({ f: `http://www.wikidata.org/entity/${id}`, enLabel: 'A film', year: 2001, genres })
  const kept = parseBindings([film('Q11', 'pornographic film'), film('Q12', 'drama film|gay pornographic film'), film('Q13', 'hentai'), film('Q14', 'erotic thriller|drama film')])
  assert.deepEqual(kept.map((f) => f.wikidata_id), ['Q14'])
})

test('only films the stored search can find are kept; rate limits and outages are errors', async () => {
  const unrelated = binding({ f: 'http://www.wikidata.org/entity/Q2', enLabel: 'Siya', year: 2022, names: 'Siya', types: 'x' })
  const ok = async () => ({ ok: true, json: async () => ({ results: { bindings: [drishyam, unrelated] } }) })
  assert.deepEqual((await fetchWikidataFilms('drishyam', { fetchImpl: ok })).map((f) => f.title), ['Drishyam'])

  const limited = async () => ({ ok: false, status: 429, headers: { get: () => '120' } })
  await assert.rejects(fetchWikidataFilms('drishyam', { fetchImpl: limited }), (e) => e.status === 429 && e.retryAfterMs === 120000)
  const down = async () => {
    throw new TypeError('fetch failed')
  }
  await assert.rejects(fetchWikidataFilms('drishyam', { fetchImpl: down }), (e) => e.name === 'WikidataError' && e.status === 0)
  const garbled = async () => ({ ok: true, status: 200, json: async () => JSON.parse('<html>') })
  await assert.rejects(fetchWikidataFilms('drishyam', { fetchImpl: garbled }), /unreadable/)
})

function fakeStore() {
  const lookups = new Map()
  return {
    lookups,
    getLookup: async (term) => lookups.get(term) || null,
    saveLookup: async (term, found) => lookups.set(term, { found, looked_up_at: new Date(clock.now).toISOString() })
  }
}
const clock = { now: Date.parse('2026-12-03T00:00:00Z') }
const quiet = () => {}

test('identical searches at the same moment share one Wikidata request, and the result is remembered', async () => {
  const store = fakeStore()
  let fetches = 0
  let imports = 0
  const lookup = createFilmLookup({
    ...store,
    now: () => clock.now,
    log: quiet,
    fetchFilms: async () => {
      fetches++
      await new Promise((r) => setTimeout(r, 10))
      return [{ wikidata_id: 'Q1' }]
    },
    importFilms: async (films) => {
      imports++
      return films.map((_, i) => i + 1)
    }
  })
  const [a, b] = await Promise.all([lookup.lookup('Drishyam', 'u1'), lookup.lookup('drishyam ', 'u2')])
  assert.equal(fetches, 1)
  assert.equal(imports, 1)
  assert.equal(a, b)
  assert.deepEqual(a, { status: 'imported', imported: 1 })
  assert.equal(store.lookups.get('drishyam').found, 1)

  // Remembered: the same search does not go out again within the refresh period...
  assert.equal((await lookup.lookup('DRISHYAM', 'u3')).status, 'cached')
  assert.equal(fetches, 1)
  // ...but does once it has passed.
  clock.now += 31 * 24 * 60 * 60_000
  assert.equal((await lookup.lookup('drishyam', 'u3')).status, 'imported')
  assert.equal(fetches, 2)
})

test('a search with no films on Wikidata is remembered too, so it is not asked again', async () => {
  const store = fakeStore()
  let fetches = 0
  const lookup = createFilmLookup({ ...store, now: () => clock.now, log: quiet, fetchFilms: async () => (fetches++, []), importFilms: async () => assert.fail('nothing to store') })
  assert.deepEqual(await lookup.lookup('zzzqqq', 'u1'), { status: 'imported', imported: 0 })
  assert.equal((await lookup.lookup('zzzqqq', 'u1')).status, 'cached')
  assert.equal(fetches, 1)
})

test('per-member and per-server caps stop a burst of different searches', async () => {
  let fetches = 0
  const lookup = createFilmLookup({
    ...fakeStore(),
    now: () => clock.now,
    log: quiet,
    perMinute: 3,
    perUserPerMinute: 2,
    fetchFilms: async () => (fetches++, []),
    importFilms: async () => []
  })
  assert.equal((await lookup.lookup('first film', 'u1')).status, 'imported')
  assert.equal((await lookup.lookup('second film', 'u1')).status, 'imported')
  assert.equal((await lookup.lookup('third film', 'u1')).status, 'limited')
  assert.equal((await lookup.lookup('third film', 'u2')).status, 'imported')
  assert.equal((await lookup.lookup('fourth film', 'u3')).status, 'limited', 'server-wide cap')
  clock.now += 61_000
  assert.equal((await lookup.lookup('fourth film', 'u3')).status, 'imported')
  assert.equal(fetches, 4)
})

test('a rate limit pauses lookups, and failures are not remembered so they can be tried again', async () => {
  const store = fakeStore()
  let fail = { status: 429, retryAfterMs: 30_000 }
  let fetches = 0
  const lookup = createFilmLookup({
    ...store,
    now: () => clock.now,
    log: quiet,
    fetchFilms: async () => {
      fetches++
      if (fail) throw fail
      return [{ wikidata_id: 'Q9' }]
    },
    importFilms: async () => [42]
  })
  assert.equal((await lookup.lookup('kumbalangi', 'u1')).status, 'unavailable')
  assert.equal(store.lookups.size, 0)
  assert.equal((await lookup.lookup('other film', 'u1')).status, 'paused')
  assert.equal(fetches, 1)
  clock.now += 31_000
  fail = null
  assert.deepEqual(await lookup.lookup('kumbalangi', 'u1'), { status: 'imported', imported: 1 })
})

test('storing or reading failures fall back to stored films without remembering the search', async () => {
  const store = fakeStore()
  const lookup = createFilmLookup({
    ...store,
    now: () => clock.now,
    log: quiet,
    fetchFilms: async () => [{ wikidata_id: 'Q9' }],
    importFilms: async () => {
      throw Object.assign(new Error('db down'), { code: '57P01' })
    }
  })
  assert.equal((await lookup.lookup('premam', 'u1')).status, 'unavailable')
  assert.equal(store.lookups.size, 0)
  const unreadable = createFilmLookup({ ...store, getLookup: async () => assert.fail('x'), fetchFilms: async () => assert.fail('not asked'), importFilms: async () => [] })
  assert.equal((await unreadable.lookup('premam', 'u1')).status, 'unavailable')
  const off = createFilmLookup({ ...store, enabled: false, fetchFilms: async () => assert.fail('off'), importFilms: async () => [] })
  assert.equal((await off.lookup('premam', 'u1')).status, 'skipped')
  assert.equal((await lookup.lookup('ab', 'u1')).status, 'skipped')
})

test('search results: exact names first, then names that start with the search, then popularity', () => {
  const films = [
    { id: 1, title: 'Drishyam 2', year: 2021, popularity: 50, search_terms: 'drishyam 2' },
    { id: 2, title: 'Drishyam', year: 2015, popularity: 28, search_terms: 'drishyam | दृश्यम्' },
    { id: 3, title: 'Drishyam', year: 2013, popularity: 40, search_terms: 'drishyam | ദൃശ്യം' },
    { id: 4, title: 'Not Drishyam', year: 2020, popularity: 60, search_terms: 'not drishyam' }
  ]
  assert.deepEqual(rankSearchResults(films, 'Drishyam').map((f) => f.id), [3, 2, 1, 4])
  assert.equal(rankSearchResults(films, 'ദൃശ്യം')[0].id, 3, 'the Malayalam name finds the Malayalam film first')

  // Imported before the catalog gained it: only the catalog copy is shown.
  const twice = [
    { id: 1_000_004, title: 'Kantara', year: 2022, popularity: 30, source: 'wikidata', search_terms: 'kantara' },
    { id: 700, title: 'Kantara', year: 2022, popularity: 58, source: 'catalog', search_terms: 'kantara' },
    { id: 1_000_005, title: 'Kantara: Chapter 1', year: 2025, popularity: 20, source: 'wikidata', search_terms: 'kantara: chapter 1' }
  ]
  assert.deepEqual(rankSearchResults(twice, 'kantara').map((f) => f.id), [700, 1_000_005])
})

test('migration: imported films get one row each, catalog films are linked not duplicated, members cannot call it', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      -- Same columns and constraints as production.
      CREATE TABLE movies(id integer PRIMARY KEY, title text NOT NULL, year integer, genres text[] NOT NULL DEFAULT '{}',
        franchise text, popularity integer NOT NULL DEFAULT 1, in_deck boolean NOT NULL DEFAULT false,
        origin_language text NOT NULL DEFAULT 'English', tags text[] NOT NULL DEFAULT '{}');
      INSERT INTO movies(id, title, year, genres, popularity, origin_language) VALUES
        (1, 'Drishyam', 2013, '{Thriller}', 70, 'Malayalam'), (2, 'Premam', 2015, '{Romance}', 65, 'Malayalam');
    `)
    const migration = await readFile(new URL('../../supabase/migrations/20261203120000_wikidata_film_lookup.sql', import.meta.url), 'utf8')
    await db.exec(migration)
    await db.exec(migration) // Safe to reapply.
    const rows = async (sql, args = []) => (await db.query(sql, args)).rows
    const importFilms = (films) => rows('SELECT * FROM import_wikidata_films($1::jsonb)', [JSON.stringify(films)])

    assert.equal((await rows('SELECT search_terms FROM movies WHERE id = 1'))[0].search_terms, 'drishyam')

    const hindi = { wikidata_id: 'Q19824636', title: 'Drishyam', year: 2015, genres: ['Drama'], origin_language: 'Hindi', imdb_id: 'tt4430212', popularity: 28, search_terms: 'drishyam | दृश्यम्' }
    const malayalam = { wikidata_id: 'Q15401703', title: 'Drishyam', year: 2013, genres: ['Thriller'], origin_language: 'Malayalam', imdb_id: 'tt3417422', popularity: 21, search_terms: 'drishyam | ദൃശ്യം' }
    const first = await importFilms([malayalam, hindi, hindi])
    assert.equal(first[0].movie_id, 1, 'the catalog film is linked, not duplicated')
    assert.ok(first[1].movie_id >= 1_000_000, 'imported films get ids from one million')
    assert.equal(first[2].movie_id, first[1].movie_id, 'the same film twice in one batch is one row')

    const catalog = (await rows('SELECT * FROM movies WHERE id = 1'))[0]
    assert.equal(catalog.wikidata_id, 'Q15401703')
    assert.equal(catalog.source, 'catalog')
    assert.equal(catalog.popularity, 70, 'catalog facts are kept')
    assert.ok(catalog.search_terms.includes('ദൃശ്യം'))
    const imported = (await rows('SELECT * FROM movies WHERE wikidata_id = $1', ['Q19824636']))[0]
    assert.equal(imported.in_deck, false, 'imported films never join the daily deck')
    assert.equal(imported.source, 'wikidata')
    assert.deepEqual(imported.genres, ['Drama'])

    // Wikidata often has no language or genre; the film is still stored (no language shown).
    const [bare] = await importFilms([{ wikidata_id: 'Q112665700', title: 'Drishyam 2', year: 2022, origin_language: null, genres: [], imdb_id: null }])
    const bareRow = (await rows('SELECT origin_language, genres, search_terms FROM movies WHERE id = $1', [bare.movie_id]))[0]
    assert.equal(bareRow.origin_language, '')
    assert.deepEqual(bareRow.genres, [])
    assert.equal(bareRow.search_terms, 'drishyam 2')

    // Importing again (a later search) reuses the rows.
    const again = await importFilms([hindi, malayalam])
    assert.deepEqual(again.map((r) => r.movie_id), [first[1].movie_id, 1])
    assert.equal((await rows('SELECT count(*)::int AS n FROM movies'))[0].n, 4)

    // Bad entries are skipped; oversized batches are refused.
    assert.equal((await importFilms([{ wikidata_id: 'bad', title: 'x', year: 2000 }, { wikidata_id: 'Q5', title: '', year: 2000 }])).length, 0)
    await assert.rejects(importFilms(Array.from({ length: 26 }, (_, i) => ({ ...hindi, wikidata_id: `Q${i + 1}` }))), /at most 25/)

    // Seeding without names still leaves the film searchable by its title.
    await db.exec(`INSERT INTO movies(id, title, year) VALUES (3, 'Kumbalangi Nights', 2019)`)
    assert.equal((await rows('SELECT search_terms FROM movies WHERE id = 3'))[0].search_terms, 'kumbalangi nights')

    const can = async (role) => (await rows(`SELECT has_function_privilege('${role}', 'public.import_wikidata_films(jsonb)', 'EXECUTE') AS ok`))[0].ok
    assert.equal(await can('anon'), false)
    assert.equal(await can('authenticated'), false)
    assert.equal(await can('service_role'), true)
  } finally {
    await db.close()
  }
})
