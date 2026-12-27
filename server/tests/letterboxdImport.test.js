import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET ||= 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-only-service-key-not-real'

const { buildCatalogIndex, findFilm, importedFilms, parseImport, planImport, titleKey, IMPORT_LIMITS } = await import('../services/letterboxdImportService.js')
const { chartPage } = await import('../services/filmService.js')

const catalog = [
  { id: 1, title: 'Drishyam', year: 2013, search_terms: 'drishyam | ദൃശ്യം' },
  { id: 2, title: 'Drishyam', year: 2015, search_terms: 'drishyam' },
  { id: 3, title: 'Amélie', year: 2001, search_terms: 'amélie | amelie | le fabuleux destin d’amélie poulain' },
  { id: 4, title: 'Premam', year: 2015, search_terms: null },
  { id: 5, title: 'Kantara', year: 2022, search_terms: null },
  { id: 6, title: 'Crouching Tiger, Hidden Dragon', year: 2000, search_terms: null }
]
const index = buildCatalogIndex(catalog)
const find = (item) => findFilm(index, item)

test('matching: title and year, other names, accents and punctuation; the Malayalam and Hindi Drishyam stay apart', () => {
  assert.equal(titleKey('Crouching Tiger, Hidden Dragon'), 'crouching tiger hidden dragon')
  assert.equal(find({ name: 'Drishyam', year: 2013 }), 1)
  assert.equal(find({ name: 'Drishyam', year: 2015 }), 2)
  assert.equal(find({ name: 'Amelie', year: 2001 }), 3)
  assert.equal(find({ name: 'Le Fabuleux Destin d’Amélie Poulain', year: 2001 }), 3)
  assert.equal(find({ name: 'Crouching Tiger Hidden Dragon', year: 2000 }), 6)
  assert.equal(find({ name: 'Kantara', year: 2023 }), 5, 'a year either side, when only one film fits')
  assert.equal(find({ name: 'Drishyam', year: 2014 }), null, 'two films a year either side: too unsure to pick')
  assert.equal(find({ name: 'Not A Film', year: 2001 }), null)
})

test('stars become answers; a heart is a like; existing ratings, diary days and watchlist films are never changed', () => {
  const data = parseImport({
    ratings: [
      { name: 'Drishyam', year: 2013, rating: 4.5, date: '2023-05-01' },
      { name: 'Premam', year: 2015, rating: 3, date: '2023-05-02' },
      { name: 'Kantara', year: 2022, rating: 1.5, date: '2023-05-03' },
      { name: 'Amelie', year: 2001, rating: 5, date: '2023-05-04' },
      { name: 'Unknown Film', year: 1999, rating: 4 }
    ],
    likes: [{ name: 'Premam', year: 2015, date: '2023-05-05' }],
    diary: [
      { name: 'Drishyam', year: 2013, watchedOn: '2023-05-01', rating: 4.5, rewatch: true },
      { name: 'Kantara', year: 2022, watchedOn: '2023-01-01', rating: null, rewatch: false }
    ],
    watchlist: [{ name: 'Drishyam', year: 2015 }, { name: 'Kantara', year: 2022 }, { name: 'Crouching Tiger, Hidden Dragon', year: 2000 }]
  })
  const plan = planImport(data, {
    findId: find,
    now: new Date('2026-12-04T10:00:00Z'),
    existing: { rated: new Set([3]), seen: new Set([3]), diary: ['5|2023-01-01'], watchlist: new Set([6]) }
  })
  assert.deepEqual(plan.ratingRows.map((r) => [r.movie_id, r.rating]), [[1, 'love'], [4, 'love'], [5, 'hate']], '3 stars + a heart is a like; Amélie was already rated')

  // 2½–3 stars without a heart: seen it, so-so (not "haven't seen"), so it isn't put on the watchlist.
  const soSo = planImport(parseImport({ ratings: [{ name: 'Premam', year: 2015, rating: 2.5 }], watchlist: [{ name: 'Premam', year: 2015 }] }), {
    findId: find,
    existing: { rated: new Set(), seen: new Set(), diary: [], watchlist: new Set() }
  })
  assert.deepEqual(soSo.ratingRows.map((r) => r.rating), ['meh'])
  assert.deepEqual(soSo.watchRows, [], 'a film seen so-so is not something to watch later')
  assert.equal(plan.ratingRows[0].rated_at, '2023-05-01T12:00:00.000Z', 'kept on the day it was rated, so today\'s ten is untouched')
  assert.deepEqual(plan.diaryRows, [{ movie_id: 1, watched_on: '2023-05-01', stars: 9, rewatch: true, note: null }], 'the Kantara day was already logged')
  assert.deepEqual(plan.watchRows, [{ movie_id: 2 }], 'seen films and films already saved are not added')
  assert.deepEqual(plan.notFound, ['Unknown Film (1999)'])
})

test('the imported-films list: every matched film once, newest first, with its answer now and what was added', () => {
  const data = parseImport({
    ratings: [
      { name: 'Drishyam', year: 2013, rating: 4.5, date: '2023-05-01' },
      { name: 'Amelie', year: 2001, rating: 1, date: '2023-06-01' },
      { name: 'Premam', year: 2015, rating: 3, date: '2022-01-01' },
      { name: 'Unknown Film', year: 1999, rating: 4 }
    ],
    likes: [{ name: 'Premam', year: 2015, date: '2022-01-02' }],
    diary: [
      { name: 'Drishyam', year: 2013, watchedOn: '2023-07-01', rating: null, rewatch: false },
      { name: 'Kantara', year: 2022, watchedOn: '2021-01-01', rating: 2, rewatch: false }
    ],
    watchlist: [{ name: 'Crouching Tiger, Hidden Dragon', year: 2000 }]
  })
  const existing = { rated: new Set([3]), seen: new Set([3]), diary: [], watchlist: new Set() }
  const plan = planImport(data, { findId: find, existing, now: new Date('2026-12-04T10:00:00Z') })
  const films = importedFilms(data, {
    findId: find,
    movies: new Map(catalog.map((m) => [m.id, m])),
    before: { answers: new Map([[3, 'love']]), watchlist: new Set() },
    added: { ratingRows: plan.ratingRows, diaryRows: plan.diaryRows, watchRows: [] }
  })
  assert.deepEqual(films.map((f) => f.title), ['Drishyam', 'Amélie', 'Premam', 'Kantara', 'Crouching Tiger, Hidden Dragon'], 'newest first; undated last; not-found films left out')
  const [drishyam, amelie, premam, kantara, tiger] = films
  assert.equal(drishyam.watchedOn, '2023-07-01')
  assert.deepEqual([drishyam.answer, drishyam.stars, drishyam.added], ['love', 9, { answer: true, diary: 1, watchlist: false }])
  assert.deepEqual([amelie.answer, amelie.stars, amelie.added.answer], ['love', 2, false], 'the answer already in TwoTickets wins over 1 star')
  assert.deepEqual([premam.answer, premam.liked], ['love', true])
  assert.deepEqual([kantara.answer, kantara.stars, kantara.added.diary], [null, 4, 1], 'a diary-only film has no answer')
  assert.deepEqual([tiger.onWatchlist, tiger.added.watchlist], [false, false], 'the watchlist was full: nothing claimed')
})

test('a second import of the same file adds nothing', () => {
  const data = parseImport({ ratings: [{ name: 'Drishyam', year: 2013, rating: 4 }], diary: [{ name: 'Drishyam', year: 2013, watchedOn: '2023-05-01', rating: 4 }] })
  const first = planImport(data, { findId: find, existing: { rated: new Set(), seen: new Set(), diary: [], watchlist: new Set() } })
  const second = planImport(data, {
    findId: find,
    existing: { rated: new Set(first.ratingRows.map((r) => r.movie_id)), seen: new Set([1]), diary: first.diaryRows.map((r) => `${r.movie_id}|${r.watched_on}`), watchlist: new Set() }
  })
  assert.equal(second.ratingRows.length + second.diaryRows.length + second.watchRows.length, 0)
})

test('the request is checked: bad rows dropped, empty or oversized imports refused', () => {
  assert.throws(() => parseImport({}), /No films/)
  assert.throws(() => parseImport({ ratings: 'x' }), /could not be read/)
  assert.throws(() => parseImport({ ratings: Array.from({ length: IMPORT_LIMITS.ratings + 1 }, () => ({ name: 'A', year: 2000, rating: 3 })) }), /Up to/)
  const data = parseImport({ ratings: [{ name: '', rating: 4 }, { name: 'A', year: 2000, rating: 9 }, { name: 'B', year: 1800, rating: 2 }], diary: [{ name: 'C', watchedOn: '2023-02-30' }], watchlist: [{ name: 'D', year: 2001 }] })
  assert.deepEqual(data.ratings, [{ name: 'B', year: null, stars: 4, date: null }])
  assert.deepEqual(data.diary, [])
})

test('a diary day that has not happened yet is left out, as when a film is logged by hand', () => {
  // 01:00 on the 27th in India is still the 26th for the server: the member's today must go in.
  const now = new Date('2026-12-26T19:30:00Z')
  const on = (watchedOn) => ({ name: 'Premam', year: 2015, watchedOn })
  const data = parseImport({ diary: [on('2026-12-26'), on('2026-12-27'), on('2026-12-28'), on('2099-01-01')] }, now)
  assert.deepEqual(data.diary.map((d) => d.watchedOn), ['2026-12-26', '2026-12-27'])
})

test('Explore pages: fresh pages skip answered films and keep their place in the chart', () => {
  const ranked = Array.from({ length: 10 }, (_, i) => ({ id: i + 1 }))
  const skip = new Set([1, 2, 5])
  const first = chartPage(ranked, { limit: 3, skip })
  assert.deepEqual(first.films.map((f) => f.id), [3, 4, 6])
  assert.equal(first.nextOffset, 6)
  const second = chartPage(ranked, { offset: first.nextOffset, limit: 3, skip })
  assert.deepEqual(second.films.map((f) => f.id), [7, 8, 9])
  const last = chartPage(ranked, { offset: second.nextOffset, limit: 3, skip })
  assert.deepEqual(last.films.map((f) => f.id), [10])
  assert.equal(last.nextOffset, null)
  assert.deepEqual(chartPage(ranked, { limit: 2 }).films.map((f) => f.id), [1, 2], 'without fresh, the chart is unchanged')
})
