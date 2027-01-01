import test from 'node:test'
import assert from 'node:assert/strict'
import { indexNames, matchTier, prepareQuery, prefixDistance, TIER } from '../lib/films/titleMatch.js'
import { createFilmIndex } from '../services/filmIndexService.js'
import { coreCatalog, movieCatalog } from '../movieCatalog.js'
import { filmDetails } from '../lib/films/filmFeatures.js'
import { films2026 } from '../data/catalog2026.js'
import { indianFilms } from '../data/catalogIndian2026Dec.js'

const film = (title, year, popularity = 50, more = {}) => ({ id: `${title}|${year}`, title, year, popularity, ...more })
const tier = (title, query) => matchTier(indexNames({ title }), prepareQuery(query))
const catalog = createFilmIndex({ loadFilms: async () => movieCatalog })
const titles = async (query) => (await catalog.match(query)).map((hit) => hit.film.title)

test('a title matches in the spellings people type, best kind of match first', () => {
  assert.equal(tier('Sholay', 'sholay'), TIER.EXACT)
  assert.equal(tier('Munna Bhai M.B.B.S.', 'munna bhai mbbs'), TIER.EXACT, 'dots never matter')
  assert.equal(tier('Spider-Man', 'spider man'), TIER.EXACT)
  assert.equal(tier('Amélie', 'amelie'), TIER.EXACT)
  assert.equal(tier('Thugs of Hindostan', 'thug'), TIER.STARTS)
  assert.equal(tier('The Dark Knight', 'knight'), TIER.CONTAINS)
  assert.equal(tier('Thugs of Hindostan', 'thugs of hindustan'), TIER.SOUND)
  assert.equal(tier('Baahubali: The Beginning', 'bahubali'), TIER.SOUND)
  assert.equal(tier('Munna Bhai M.B.B.S.', 'munnabhai'), TIER.SOUND, 'the space never matters')
  assert.equal(tier('The Searchers', 'saiyaar'), null, 'sounding alike is not enough')
  assert.equal(tier('Manichitrathazhu', 'manichithrathazhu'), TIER.SOUND)
  assert.equal(tier('Lage Raho Munna Bhai', 'bhai munna'), TIER.WORDS)
  assert.equal(tier('Dilwale Dulhania Le Jayenge', 'ddlj'), TIER.WORDS)
  assert.ok(tier('Inception', 'incepton') > TIER.TYPO)
  assert.equal(tier('Inception', 'sholay'), null)
  assert.equal(tier('Heat', 'hera'), null, 'a short word is never guessed at')
  assert.equal(tier('Heat', ''), null)
})

test('other scripts match as written, and vowel signs count', () => {
  const names = indexNames({ title: 'Drishyam', search_terms: 'drishyam | ദൃശ്യം | दृश्यम्' })
  assert.equal(matchTier(names, prepareQuery('ദൃശ്യം')), TIER.EXACT)
  assert.equal(matchTier(names, prepareQuery('ദൃ')), TIER.STARTS)
  assert.equal(matchTier(names, prepareQuery('ദാ')), null)
})

test('the letters off are counted against the start of a name, and never past the limit', () => {
  assert.equal(prefixDistance('incepton', 'inception', 2), 1)
  assert.equal(prefixDistance('incpetion', 'inception', 2), 1, 'two letters swapped is one slip')
  assert.equal(prefixDistance('incep', 'inception', 1), 0)
  assert.equal(prefixDistance('abcdef', 'uvwxyz', 2), Infinity)
})

test('the films that did not come up, and others like them, now do', async () => {
  for (const query of ['Thugs of Hindostan', 'thugs of hindustan', 'Thugs of', 'Thug']) assert.equal((await titles(query))[0], 'Thugs of Hindostan', query)
  for (const query of ['munna bhai', 'Munnabhai', 'munna bhai mbbs']) assert.equal((await titles(query))[0], 'Munna Bhai M.B.B.S.', query)
  assert.equal((await titles('sholey'))[0], 'Sholay')
  assert.equal((await titles('kgf 2'))[0], 'K.G.F: Chapter 2')
  assert.deepEqual(await titles('zzzz qqqq'), [])
})

test('guesses at a typo show only when nothing else matches', async () => {
  const index = createFilmIndex({ loadFilms: async () => [film('Premam', 2015), film('Premalu', 2024, 90)] })
  assert.deepEqual((await index.match('premam')).map((h) => h.film.title), ['Premam'])
  assert.deepEqual((await index.match('premalo')).map((h) => h.film.title), ['Premalu'])
})

test('the film list is read once, refreshed in the background, and an older read never wins', async () => {
  let now = 0
  let reads = 0
  const waiting = []
  const index = createFilmIndex({ now: () => now, ttlMs: 1000, log: () => {}, loadFilms: () => new Promise((resolve, reject) => waiting.push({ resolve, reject, read: ++reads })) })
  const first = Promise.all([index.match('one'), index.match('one')])
  assert.equal(reads, 1, 'searches at the same moment share one read')
  waiting[0].resolve([film('One', 2001)])
  assert.deepEqual((await first).map((hits) => hits.length), [1, 1])
  await index.match('one')
  assert.equal(reads, 1)

  // Old: answered from the old list at once, while a new one is read. A failed read changes nothing.
  now = 2000
  assert.equal((await index.match('one')).length, 1)
  assert.equal(reads, 2)
  waiting[1].reject(new Error('down'))
  await new Promise((r) => setImmediate(r))
  assert.equal((await index.match('one')).length, 1)
  assert.equal(reads, 3)

  // Films were added while that read was under way: the new read wins even when the old one comes in last.
  const added = index.refresh()
  waiting[3].resolve([film('One', 2001), film('One More', 2002)])
  await added
  waiting[2].resolve([film('One', 2001)])
  await new Promise((r) => setImmediate(r))
  assert.equal((await index.match('one')).length, 2)
})

test('the added films: every id once, each film once, none in the daily ten', () => {
  assert.equal(movieCatalog.length, coreCatalog.length + indianFilms.length + films2026.length)
  assert.deepEqual(movieCatalog.map((f) => f.id), movieCatalog.map((_, i) => i + 1), 'ids run on without a gap, so a stored film never changes id')
  // The first and last id of each language, as stored: a film added in the middle would move the ones after it.
  const ends = {}
  for (const f of indianFilms) (ends[f.origin_language] ||= [f.id, f.id])[1] = f.id
  assert.equal(films2026[0].id, 2730)
  assert.equal(films2026.find((f) => f.title === 'Main Vaapas Aaunga').id, 2742)
  assert.deepEqual(ends, { Hindi: [888, 1427], Malayalam: [1428, 1806], Tamil: [1807, 2234], Telugu: [2235, 2597], Kannada: [2598, 2729] })

  const seen = new Map()
  for (const f of movieCatalog) {
    const key = `${f.title.toLowerCase()}|${f.origin_language}`
    const twin = (seen.get(key) || []).find((year) => Math.abs(year - f.year) <= 1)
    if (f.id > coreCatalog.length) assert.equal(twin, undefined, `${f.title} (${f.year}) is there twice`)
    seen.set(key, [...(seen.get(key) || []), f.year])
  }
  for (const f of [...indianFilms, ...films2026]) {
    assert.ok(f.title && f.title === f.title.trim(), f.id)
    assert.ok(f.year >= 1950 && f.year <= 2026, `${f.title} ${f.year}`)
    assert.ok(f.genres.length && f.genres.every(Boolean), f.title)
    assert.equal(f.in_deck, false)
    assert.ok(f.popularity >= 5 && f.popularity <= 60)
  }
})

test('the films of 2026 are found by name, with a poster id and a director', async () => {
  assert.equal(new Set(films2026.map((f) => f.imdb_id)).size, films2026.length)
  for (const f of films2026) {
    assert.match(f.imdb_id, /^tt\d{7,9}$/, f.title)
    assert.ok(filmDetails(f).director, `${f.title}: no director`)
  }
  assert.ok((await titles('dc')).includes('DC'), 'dc')
  assert.ok((await titles('bathha')).includes('Baththa'), 'bathha')
  assert.ok((await titles('makkal kavalan')).includes('Makkal Kaavalan'), 'makkal kavalan')
  assert.ok((await titles('main vaapas aunga')).includes('Main Vaapas Aaunga'), 'main vaapas aunga')
  assert.ok((await titles('mohiniyattam')).includes('Bharathanatyam 2 Mohiniyattam'), 'mohiniyattam')
  assert.ok((await titles('dhurandhar revenge')).includes('Dhurandhar: The Revenge'), 'dhurandhar revenge')
  assert.ok((await titles('ramayana part 1')).includes('Ramayana: Part 1'), 'ramayana part 1')
  for (const typed of ['modha rathri', 'moderaatri']) assert.ok((await titles(typed)).includes('Modha Rathiri'), typed)
})
