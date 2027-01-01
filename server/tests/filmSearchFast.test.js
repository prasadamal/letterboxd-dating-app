import test from 'node:test'
import assert from 'node:assert/strict'

process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-service-role-key-000000'
process.env.JWT_SECRET ||= 'test-jwt-secret-0000000000'

const { fetchWikidataFilms, parseItems } = await import('../lib/films/wikidataSearch.js')
const { createFilmLookup } = await import('../services/filmLookupService.js')
const { asStored, filmIndex, filmsNotStoredYet, linkFilm, sameFilm, searchFilmsNow } = await import('../services/filmService.js')
const { linkFilms, needsLink } = await import('../jobs/linkFilmsJob.js')
const { seedMoviesIfEmpty, IMPORTED_FILM_ID_START } = await import('../db.js')
const { everyFilm, movieCatalog } = await import('../movieCatalog.js')
const { supabase } = await import('../supabaseClient.js')
const { forgetFilmCatalogue } = await import('../services/filmCatalogueService.js')

const quiet = () => {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const store = () => {
  const lookups = new Map()
  return { lookups, getLookup: async (term) => lookups.get(term) || null, saveLookup: async (term, found) => lookups.set(term, { found, looked_up_at: new Date().toISOString() }) }
}

// ── Wikidata's own search and item API ──────────────────────────────────────────────────────────────────────

const claim = (value, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value } } })
const thugs = {
  id: 'Q28870388',
  labels: { en: { value: 'Thugs of Hindostan' }, hi: { value: 'ठग्स ऑफ़ हिंदोस्तान' } },
  aliases: { en: [{ value: 'Thugs of Hindustan' }] },
  sitelinks: { enwiki: {}, hiwiki: {} },
  claims: {
    P31: [claim({ id: 'Q11424' })],
    P577: [claim({ time: '+2018-11-08T00:00:00Z', precision: 11 }), claim({ time: '+2017-01-01T00:00:00Z' }, 'deprecated')],
    P136: [claim({ id: 'Q1' })],
    P364: [claim({ id: 'Q2' })],
    P345: [claim('tt5970844')]
  }
}
const answer = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body })
/** Wikidata as the server sees it: each kind of request answered by its own function. */
function wikidata({ search, items, labels, sparql = () => assert.fail('the query service is only the spare') }) {
  const asked = []
  const fetchImpl = async (url) => {
    const u = new URL(url)
    const kind = u.hostname === 'query.wikidata.org' ? 'sparql' : u.searchParams.get('action') === 'query' ? 'search' : u.searchParams.get('props') === 'labels' ? 'labels' : 'items'
    asked.push(kind)
    return { search, items, labels, sparql }[kind](u)
  }
  return { asked, fetchImpl }
}
const found = (...ids) => () => answer({ query: { search: ids.map((title) => ({ title })) } })

test('the quick way: search, read the films found, name their genres and languages', async () => {
  const { asked, fetchImpl } = wikidata({
    search: (u) => {
      assert.match(u.searchParams.get('srsearch'), /^thugs of hind[uo]stan haswbstatement:P31=Q11424\|/)
      return found('Q28870388')()
    },
    items: () => answer({ entities: { Q28870388: thugs } }),
    labels: () => answer({ entities: { Q1: { labels: { en: { value: 'action film' } } }, Q2: { labels: { en: { value: 'Hindi' } } } } })
  })
  const [film] = await fetchWikidataFilms('thugs of hindustan', { fetchImpl })
  assert.deepEqual(asked, ['search', 'items', 'labels'])
  assert.deepEqual(
    { ...film, search_terms: undefined },
    { wikidata_id: 'Q28870388', title: 'Thugs of Hindostan', year: 2018, years: [2018], out_on: '2018-11-08', origin_language: 'Hindi', genres: ['Action'], imdb_id: 'tt5970844', popularity: 7, search_terms: undefined }
  )
  assert.ok(film.search_terms.includes('thugs of hindustan') && film.search_terms.includes('ठग्स'))

  // The names of genres and languages are remembered: the next film needs two requests, not three.
  await fetchWikidataFilms('thugs of hindostan', { fetchImpl })
  assert.deepEqual(asked.slice(3), ['search', 'items'])
})

test('nothing found is one request; an answer it cannot use goes the other way; "slow down" stops', async () => {
  const none = wikidata({ search: found() })
  assert.deepEqual(await fetchWikidataFilms('zzzqqq', none), [])
  assert.deepEqual(none.asked, ['search'])

  const refused = wikidata({ search: () => answer({ error: { code: 'internal' } }), sparql: () => answer({ results: { bindings: [] } }) })
  assert.deepEqual(await fetchWikidataFilms('drishyam', refused), [])
  assert.deepEqual(refused.asked, ['search', 'sparql'])

  const limited = wikidata({ search: () => answer({}, 429) })
  await assert.rejects(fetchWikidataFilms('drishyam', limited), (e) => e.status === 429)
  assert.deepEqual(limited.asked, ['search'], 'told to slow down, it asks nothing more')
})

test('items that are not films, have no year or are pornographic are never stored', () => {
  const labels = { G: 'pornographic film' }
  const item = (id, claims) => ({ id, labels: { en: { value: 'A film' } }, claims: { P31: [claim({ id: 'Q11424' })], P577: [claim({ time: '+2001-01-01T00:00:00Z' })], ...claims } })
  const kept = parseItems([item('Q11', { P136: [claim({ id: 'G' })] }), item('Q12', { P577: [] }), item('Q13', { P31: [claim({ id: 'Q5' })] }), item('Q14', {}), {}], (id) => labels[id])
  assert.deepEqual(kept.map((f) => f.wikidata_id), ['Q14'])
})

// ── When Wikidata is asked ──────────────────────────────────────────────────────────────────────────────────

test('typing a title sends one lookup, for what the member stopped on', async () => {
  const asked = []
  const lookup = createFilmLookup({ ...store(), log: quiet, settleMs: 30, fetchFilms: async (key) => (asked.push(key), []), importFilms: async () => [] })
  const all = []
  for (const text of ['Thug', 'Thugs', 'Thugs of', 'Thugs of Hin', 'Thugs of Hindustan']) {
    lookup.typed('u1', text)
    all.push(lookup.lookup(text, 'u1'))
    await sleep(5)
  }
  // The app asking again for the same search joins the wait; another member's search is their own.
  all.push(lookup.lookup('thugs of hindustan', 'u1'), lookup.lookup('Sholay', 'u2'))
  const results = await Promise.all(all)
  assert.deepEqual(results.map((r) => r.status), ['superseded', 'superseded', 'superseded', 'superseded', 'imported', 'imported', 'imported'])
  assert.deepEqual(asked.sort(), ['sholay', 'thugs of hindustan'])
  assert.equal(lookup.knows('Thugs of  Hindustan'), true)
  assert.equal(lookup.knows('Thugs of'), false)
})

test('one slow answer pauses lookups for seconds, not a minute, and longer while it goes on', async () => {
  let now = 1_000_000
  let fail = true
  const lookup = createFilmLookup({ ...store(), now: () => now, log: quiet, fetchFilms: async () => { if (fail) throw new Error('timeout'); return [] }, importFilms: async () => [] })
  const status = async (q) => (await lookup.lookup(q, `user of ${q}`)).status
  assert.equal(await status('first'), 'unavailable')
  assert.equal(await status('second'), 'paused')
  now += 5001
  assert.equal(await status('second'), 'unavailable')
  now += 5001
  assert.equal(await status('third'), 'paused', 'a second failure in a row waits ten seconds')
  now += 5001
  fail = false
  assert.equal(await status('third'), 'imported')
})

test('a search that found nothing is tried again after three days, one that found films after a month', async () => {
  const day = 24 * 60 * 60_000
  let now = Date.now()
  let fetches = 0
  const lookup = createFilmLookup({ ...store(), now: () => now, log: quiet, fetchFilms: async (key) => (fetches++, key === 'found' ? [{}] : []), importFilms: async () => [1] })
  await lookup.lookup('nothing', 'u')
  await lookup.lookup('found', 'u')
  now += 4 * day
  assert.equal(lookup.knows('nothing'), false)
  assert.equal((await lookup.lookup('nothing', 'u')).status, 'imported')
  assert.equal((await lookup.lookup('found', 'u')).status, 'cached')
  // A film of ours it doesn't know is not news every three days.
  now += 4 * day
  assert.equal((await lookup.lookup('nothing', 'catalog', { film: {} })).status, 'cached')
  assert.equal(fetches, 3)
})

// ── The search itself ───────────────────────────────────────────────────────────────────────────────────────

/** The two tables a search and a top-up touch. */
function fakeDatabase(movies) {
  const calls = []
  const from = (table) => {
    const tests = []
    let write = null
    let head = false
    let range = [0, Infinity]
    const b = {
      select(_, options) { head = !!options?.head; return b },
      eq: () => b,
      in(key, values) { if (key === 'id') tests.push((row) => values.includes(row.id)); return b },
      not(key) { tests.push((row) => row[key] != null); return b },
      order: () => b,
      lt(key, value) { tests.push((row) => row[key] < value); return b },
      gt(key, value) { tests.push((row) => row[key] > value); return b },
      limit(n) { range = [0, n - 1]; return b },
      range(from, to) { range = [from, to]; return b },
      upsert(rows, options) { write = { rows, options }; return b },
      then(resolve) {
        calls.push(write ? `${table} write` : table)
        if (write) {
          for (const row of write.rows) {
            const at = movies.findIndex((m) => m.id === row.id)
            if (at === -1) movies.push(row)
            else if (!write.options?.ignoreDuplicates) movies[at] = row
          }
          return resolve({ data: null, error: null })
        }
        const rows = (table === 'movies' ? movies : []).filter((row) => tests.every((t) => t(row)))
        resolve({ data: head ? null : rows.slice(range[0], range[1] + 1), count: rows.length, error: null })
      }
    }
    return b
  }
  return { calls, from }
}
async function withMovies(movies, run) {
  const original = supabase.from
  const db = fakeDatabase(movies)
  supabase.from = db.from
  filmIndex.clear()
  forgetFilmCatalogue()
  try {
    return await run(db)
  } finally {
    supabase.from = original
    filmIndex.clear()
    forgetFilmCatalogue()
  }
}
const row = (id, title, year, more = {}) => ({ id, title, year, genres: ['Drama'], origin_language: 'Hindi', tags: [], popularity: 50, source: 'catalog', search_terms: title.toLowerCase(), ...more })
const never = () => new Promise(() => {})

test('a stored film answers without waiting for Wikidata, and says more may come', async () => {
  await withMovies([row(1, 'Munna Bhai M.B.B.S.', 2003, { popularity: 70 }), row(2, 'Lage Raho Munna Bhai', 2006), row(3, 'Sholay', 1975)], async (db) => {
    const asked = []
    const lookup = { typed: quiet, knows: () => false, lookup: (term) => (asked.push(term), never()) }
    const { films, more } = await searchFilmsNow('u1', 'Munnabhai', 20, { lookup })
    assert.deepEqual(films.map((f) => f.title), ['Munna Bhai M.B.B.S.', 'Lage Raho Munna Bhai'])
    assert.equal(more, true)
    assert.deepEqual(asked, ['Munnabhai'])

    // Already looked up: nothing more to come. The films were read once; each search reads only the ratings.
    db.calls.length = 0
    assert.equal((await searchFilmsNow('u1', 'Munnabhai', 20, { lookup: { ...lookup, knows: () => true } })).more, false)
    assert.deepEqual(db.calls, ['user_ratings'])
  })
})

test('with nothing stored it waits a moment, then answers and leaves the lookup running', async () => {
  const movies = [row(3, 'Sholay', 1975)]
  await withMovies(movies, async () => {
    const wait = { guess: 10, nothing: 20 }
    const slow = { knows: () => false, lookup: never }
    assert.deepEqual(await searchFilmsNow('u1', 'Tumbbad', 20, { lookup: slow, wait }), { films: [], more: true })

    const failing = { knows: () => false, lookup: async () => { throw new Error('down') } }
    assert.deepEqual(await searchFilmsNow('u1', 'Tumbbad', 20, { lookup: failing, wait }), { films: [], more: false })

    const quick = {
      knows: () => false,
      lookup: async () => {
        movies.push(row(1_000_001, 'Tumbbad', 2018, { source: 'wikidata', wikidata_id: 'Q1' }))
        await filmIndex.refresh()
        return { status: 'imported', imported: 1 }
      }
    }
    const { films, more } = await searchFilmsNow('u1', 'Tumbbad', 20, { lookup: quick, wait: { guess: 1000, nothing: 1000 } })
    assert.deepEqual([films.map((f) => f.title), more], [['Tumbbad'], false])
  })
})

test('films another copy of the server added are read as soon as their search is known', async () => {
  const movies = [row(3, 'Sholay', 1975)]
  await withMovies(movies, async () => {
    assert.deepEqual((await searchFilmsNow('u1', 'Tumbbad', 20, { lookup: null })).films, [])
    // The other copy stores it; here the search is found in the database's list of lookups.
    movies.push(row(1_000_001, 'Tumbbad', 2018, { source: 'wikidata', wikidata_id: 'Q1', search_terms: 'tumbbad | तुम्बाड' }))
    const lookup = { knows: () => false, lookup: async () => ({ status: 'cached', imported: 0, found: 1, lookedUpAt: Date.now() }) }
    const { films, more } = await searchFilmsNow('u1', 'Tumbbad', 20, { lookup })
    assert.deepEqual([films.map((f) => f.title), more], [['Tumbbad'], false])
    assert.equal((await searchFilmsNow('u1', 'तुम्बाड', 20, { lookup: null })).films[0].id, 1_000_001)

    // A lookup from long before the list was read has nothing new.
    const before = filmIndex.readAt()
    await sleep(2)
    await searchFilmsNow('u1', 'Tumbbad', 20, { lookup: { ...lookup, lookup: async () => ({ status: 'cached', imported: 0, found: 1, lookedUpAt: before - 60_000 }) } })
    await sleep(2)
    assert.equal(filmIndex.readAt(), before)
  })
})

test('a Supabase worker is told to wait for a lookup that goes on after the answer', async (t) => {
  const waitedFor = []
  globalThis.EdgeRuntime = { waitUntil: (work) => waitedFor.push(work) }
  t.after(() => delete globalThis.EdgeRuntime)
  await withMovies([row(1, 'Munna Bhai M.B.B.S.', 2003)], async () => {
    let finish
    const lookup = { knows: () => false, lookup: () => new Promise((resolve) => (finish = resolve)) }
    assert.equal((await searchFilmsNow('u1', 'Munna', 20, { lookup })).more, true)
    assert.equal(waitedFor.length, 1)
    let done = false
    waitedFor[0].then(() => (done = true))
    await sleep(5)
    assert.equal(done, false)
    finish({ status: 'imported', imported: 0 })
    await waitedFor[0]
  })
})

test('a language or a genre is never sent to Wikidata; a person’s name that is also a film is, without waiting', async () => {
  await withMovies([row(1, 'Interstellar', 2014, { genres: ['Sci-Fi'], origin_language: 'English' })], async () => {
    const asked = []
    const lookup = { knows: () => false, lookup: (term) => (asked.push(term), never()) }
    for (const term of ['Malayalam', 'horror']) assert.equal((await searchFilmsNow('u1', term, 20, { lookup })).more, false, term)
    const { films, more } = await searchFilmsNow('u1', 'Nolan', 20, { lookup })
    assert.deepEqual([films[0].matchNote, more, asked], ['Directed by Christopher Nolan', true, ['Nolan']])
  })
})

test('one film under two rows shows once, also when the years are one apart', async () => {
  await withMovies([row(9, 'Kantara', 2022), row(1_000_001, 'Kantara', 2023, { source: 'wikidata', wikidata_id: 'Q1' }), row(1_000_002, 'Kantara', 2022, { source: 'wikidata', wikidata_id: 'Q2', origin_language: 'Tamil' })], async () => {
    assert.deepEqual((await searchFilmsNow('u1', 'kantara', 20, { lookup: null })).films.map((f) => f.id), [9, 1_000_002])
  })
})

// ── New films in the catalog ────────────────────────────────────────────────────────────────────────────────

test('a top-up adds only the films that are missing and touches no other row', async () => {
  const kept = { ...movieCatalog[0], imdb_id: 'tt-filled-in-by-hand' }
  const imported = { id: IMPORTED_FILM_ID_START + 5, title: 'Imported' }
  const movies = [kept, ...movieCatalog.slice(1, 887), imported]
  await withMovies(movies, async (db) => {
    const { seeded, total } = await seedMoviesIfEmpty()
    assert.equal(seeded, everyFilm.length - 887)
    assert.equal(total, everyFilm.length)
    assert.equal(movies.length, everyFilm.length + 1)
    assert.equal(movies[0], kept)
    assert.equal(movies.find((film) => film.title === 'Ramayana: Part 1').imdb_id, 'tt27988879', 'its poster is found through this id')
    db.calls.length = 0
    assert.equal((await seedMoviesIfEmpty()).seeded, 0)
    assert.deepEqual(db.calls, ['movies'], 'nothing is written the next time')
  })
})

test('a new film waits until the database has it, and all of them wait while it does not answer', async () => {
  const { films2026 } = await import('../data/catalog2026.js')
  const ids = films2026.map((film) => film.id)
  await withMovies([row(ids[0], 'Baththa', 2026)], async () => assert.deepEqual(await filmsNotStoredYet(), ids.slice(1)))
  await withMovies(films2026.map((film) => ({ ...film })), async () => assert.deepEqual(await filmsNotStoredYet(), []))
  await withMovies([], async () => {
    supabase.from = () => { throw new Error('down') }
    assert.deepEqual(await filmsNotStoredYet(), ids)
  })
})

test('a film Wikidata calls something else is stored as ours when the IMDb id is the same', () => {
  const hit = { wikidata_id: 'Q1', title: 'Ramayana: Rise of a Legend', year: 2027, imdb_id: 'tt27988879', search_terms: 'ramayana: rise of a legend' }
  const others = [{ ...hit, imdb_id: 'tt0000001' }, { ...hit, imdb_id: null }]
  assert.deepEqual(asStored([hit, ...others]), [{ ...hit, title: 'Ramayana: Part 1', year: 2026 }, ...others])
})

test('a catalog film is linked to the same film on Wikidata, never to a remake or a namesake', async () => {
  const film = { id: 900, title: 'Zero', year: 2018, origin_language: 'Hindi' }
  const hit = (more) => ({ wikidata_id: 'Q1', title: 'Zero', year: 2018, origin_language: 'Hindi', popularity: 20, search_terms: 'zero | ज़ीरो', ...more })
  assert.deepEqual(sameFilm([hit({ year: 2016, wikidata_id: 'Q2' }), hit({ origin_language: 'Tamil', wikidata_id: 'Q3' }), hit({ title: 'Zero (film)', year: 2019 })], film), [
    hit({ title: 'Zero', year: 2018 })
  ])
  assert.deepEqual(sameFilm([hit({ search_terms: 'zero dark thirty' })], film), [])
  const calls = []
  await linkFilm(film, { lookup: { lookup: async (...args) => (calls.push(args), { status: 'imported', imported: 1 }) } })
  assert.deepEqual(calls, [['Zero 2018', 'catalog', { immediately: true, film }]])
})

test('films without a poster id are asked about one at a time, best known first, and an outage ends it', async () => {
  const todo = [{ title: 'B', year: 1, popularity: 10 }, { title: 'A', year: 1, popularity: 20 }]
  const others = [{ title: 'Has one', year: 1, imdb_id: 'tt1' }, { title: 'Imported', year: 1, source: 'wikidata' }]
  assert.deepEqual([...todo, ...others].map(needsLink), [true, true, false, false])
  const asked = []
  const waits = []
  const run = (statuses, films = [...todo, ...others]) =>
    linkFilms({ films, wait: async (ms) => waits.push(ms), link: async (film) => (asked.push(film.title), statuses.shift()) })
  assert.deepEqual(await run([{ status: 'imported', imported: 1 }, { status: 'imported', imported: 0 }]), { linked: 1, asked: 2 })
  assert.deepEqual(asked, ['A', 'B'])
  assert.deepEqual(waits, [15_000, 15_000])

  asked.length = 0
  const many = Array.from({ length: 10 }, (_, i) => ({ title: `F${i}`, year: 1 }))
  await run(Array.from({ length: 10 }, () => ({ status: 'unavailable', imported: 0 })), many)
  assert.equal(asked.length, 3)
  asked.length = 0
  await run([{ status: 'skipped', imported: 0 }], many)
  assert.equal(asked.length, 1, 'lookups switched off: nothing is asked')
})
