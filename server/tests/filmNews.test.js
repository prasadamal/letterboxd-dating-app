// The film list that keeps itself up to date: reading announced films, storing them, and who may look when.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-service-role-key-000000'
process.env.JWT_SECRET ||= 'test-jwt-secret-0000000000'

const { supabase } = await import('../supabaseClient.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')
const { articleFilmTitle, namesIn, readArticle, releaseIn } = await import('../lib/films/filmArticle.js')
const { announcedIds, datedQuery, readFilms } = await import('../lib/films/announcedFilms.js')
const { createFilmNews } = await import('../services/filmNewsService.js')
const { creditsOf, forgetCredits } = await import('../services/creditsService.js')
const { forgetReleaseDates } = await import('../services/comingService.js')
const { asStored, filmIndex, searchFilmsNow } = await import('../services/filmService.js')
const { forgetFilmCatalogue } = await import('../services/filmCatalogueService.js')

const NOW = Date.parse('2027-01-02T12:00:00Z')

// The article --------------------------------------------------------------------------------------------------------------

test('the box of an article: cast in billing order, crew, date and language, without notes and roles', () => {
  const text = `{{Short description|Upcoming film by Somebody}}
{{Use dmy dates|date=January 2027}}
{{Infobox film
| name           = Varanasi
| image          = Varanasi.jpg
| director       = [[S. S. Rajamouli]]
| writer         = [[V. Vijayendra Prasad]]
| starring       = {{ubl|[[Mahesh Babu]]|[[Priyanka Chopra|Priyanka Chopra Jonas]]|[[Prithviraj Sukumaran]]<ref name="x">{{cite web|url=https://a.b/|title=Cast | more}}</ref>}}
| music          = [[M. M. Keeravani]]<!-- songs and score -->
| released       = {{Film date|2027|4|7|df=y|ref1=<ref>{{cite news|title=Out}}</ref>}}
| country        = India
| language       = [[Telugu language|Telugu]]
}}
'''''Varanasi''''' is an upcoming film starring [[Nobody Else]].`
  assert.deepEqual(readArticle(text), {
    directors: ['S. S. Rajamouli'],
    actors: ['Mahesh Babu', 'Priyanka Chopra Jonas', 'Prithviraj Sukumaran'],
    music: ['M. M. Keeravani'],
    language: 'Telugu',
    out_on: '2027-04-07'
  })
  assert.equal(readArticle('An article without a box'), null)
  assert.equal(readArticle('{{Infobox person|name=A}}'), null)
  assert.equal(readArticle('{{Infobox film | name = never closed'), null)
  assert.deepEqual(readArticle('{{infobox film\n|name=X\n}}'), { directors: [], actors: [], music: [], language: null, out_on: null })
})

test('the ways editors write lists of names', () => {
  const same = ['Mammootty', 'Naslen']
  for (const value of ['{{plainlist|\n* [[Mammootty]]\n* [[Naslen K. Gafoor|Naslen]]\n}}', '[[Mammootty]]<br />[[Naslen]]', 'Mammootty, Naslen', '{{Plain list|\n*Mammootty\n*Naslen (cameo)}}', '{{Unbulleted list|1=Mammootty|2=Naslen}}', '{{hlist|Mammootty|{{nowrap|Naslen}}{{efn|As himself}}}}', '<div>Mammootty</div>\n* Naslen', 'Mammootty and Naslen']) {
    assert.deepEqual(namesIn(value), same, value)
  }
  assert.deepEqual(namesIn("'''Songs:'''<br>[[Anirudh Ravichander]]<br>'''Score:'''<br>[[Anirudh Ravichander]]"), ['Anirudh Ravichander'])
  assert.deepEqual(namesIn('Robert Downey, Jr.<br>Chris Evans'), ['Robert Downey Jr.', 'Chris Evans'])
  assert.deepEqual(namesIn('{{ubl|A. R. Rahman|G. V. Prakash Kumar|Vijay–Ajay}}', 2), ['A. R. Rahman', 'G. V. Prakash Kumar'])
  assert.deepEqual(namesIn('{{ubl|[[Ajay–Atul|Ajay{{ndash}}Atul]]|Vishal&ndash;Shekhar|Shankar–Ehsaan–Loy|Madonna{{nbsp}}Sebastian}}'), ['Ajay–Atul', 'Vishal–Shekhar', 'Shankar–Ehsaan–Loy', 'Madonna Sebastian'])
  assert.deepEqual(namesIn('TBA'), [])
  assert.deepEqual(namesIn('see below'), [])
  assert.deepEqual(namesIn('https://spam.example/buy now'), [])
  assert.deepEqual(namesIn(undefined), [])
})

test('the first release, as exactly as it is written', () => {
  const on = (value) => releaseIn(value)
  assert.equal(on('{{Film date|2027|04|14|df=yes}}'), '2027-04-14')
  assert.equal(on('{{Film date|df=y|2027|12|17|United States|2027|12|15|India}}'), '2027-12-15')
  assert.equal(on('{{film date|2027|5}}'), '2027-05')
  assert.equal(on('{{Film date|2027}}'), '2027')
  assert.equal(on('{{start date|2027|3|10|df=y}}'), '2027-03-10')
  assert.equal(on('{{Film date|TBA}}'), null)
  assert.equal(on('To be announced'), null)
  assert.equal(on(''), null)
  assert.equal(articleFilmTitle('Spirit (2027 film)'), 'Spirit')
  assert.equal(articleFilmTitle('Dragon (upcoming Indian film)'), 'Dragon')
  assert.equal(articleFilmTitle('Birdman or (The Unexpected Virtue of Ignorance)'), 'Birdman or (The Unexpected Virtue of Ignorance)')
})

// The two places ----------------------------------------------------------------------------------------------------------

const json = (body, status = 200) => ({ ok: status === 200, status, headers: new Headers(), json: async () => body })
const link = (id) => ({ rank: 'normal', mainsnak: { datavalue: { value: { id } } } })
const date = (time, precision = 11) => ({ rank: 'normal', mainsnak: { datavalue: { value: { time: `+${time}T00:00:00Z`, precision } } } })
const item = (id, label, claims, more = {}) => ({ id, labels: { en: { value: label } }, aliases: {}, sitelinks: {}, claims: { P31: [link('Q11424')], ...claims }, ...more })
const LABELS = { Q5885: 'Tamil', Q36236: 'Malayalam', Q188473: 'action film', Q901: 'A. Director', Q902: 'B. Star', Q903: 'C. Star', Q904: 'D. Composer' }

/** Wikidata and Wikipedia as far as the daily check uses them; `asked` holds every address. */
function places({ items = {}, articles = {}, dated = [], listed = [], down = () => false }) {
  const asked = []
  const fetchImpl = async (url) => {
    asked.push(url)
    if (down(url)) return json({}, 503)
    const at = new URL(url)
    const q = (name) => at.searchParams.get(name)
    if (at.host === 'query.wikidata.org') return json({ results: { bindings: dated.map((id) => ({ f: { value: `http://www.wikidata.org/entity/${id}` } })) } })
    if (at.host === 'en.wikipedia.org' && q('generator')) {
      const from = Number(q('gcmcontinue') || 0)
      const page = listed.slice(from, from + 2)
      return json({ query: { pages: page.map((id) => ({ title: id, pageprops: id ? { wikibase_item: id } : undefined })) }, ...(from + 2 < listed.length ? { continue: { gcmcontinue: String(from + 2), continue: 'gcmcontinue||' } } : {}) })
    }
    if (at.host === 'en.wikipedia.org') return json({ query: { pages: q('titles').split('|').map((title) => ({ title, ...(articles[title] ? { revisions: [{ slots: { main: { content: articles[title] } } }] } : { missing: true }) })) } })
    const ids = q('ids').split('|')
    if (q('props') === 'labels') return json({ entities: Object.fromEntries(ids.map((id) => [id, LABELS[id] ? { labels: { en: { value: LABELS[id] } } } : { missing: '' }])) })
    return json({ entities: Object.fromEntries(ids.map((id) => [id, items[id] || { id, missing: '' }])) })
  }
  return { fetchImpl, asked }
}

test('announced films come from both lists, each once, and one place being down leaves the other', async () => {
  const world = { dated: ['Q1', 'Q2'], listed: ['Q2', 'Q3', null, 'Q4', 'Q5'] }
  const ids = (more) => announcedIds({ now: NOW, pauseMs: 1, fetchImpl: places({ ...world, ...more }).fetchImpl })
  assert.deepEqual(await ids(), ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'])
  assert.deepEqual(await ids({ down: (url) => url.includes('query.wikidata') }), ['Q2', 'Q3', 'Q4', 'Q5'])
  assert.deepEqual(await ids({ down: (url) => url.includes('wikipedia') }), ['Q1', 'Q2'])
  await assert.rejects(ids({ down: () => true }), (error) => error.status === 503)
  assert.match(datedQuery(NOW), /\?d >= "2026-11-03T00:00:00Z".*\?d < "2033-01-01T00:00:00Z"/)
})

test('"too many requests" is waited out, a few times and no longer', async () => {
  const world = places({ items: { Q1: item('Q1', 'Arasan', { P577: [date('2027-04-14')] }) } })
  let refused = 0
  const busy = (times, headers = {}) => async (url) => (refused < times ? ((refused += 1), { ...json({}, 429), headers: new Headers(headers) }) : world.fetchImpl(url))
  assert.equal((await readFilms(['Q1'], { now: NOW, pauseMs: 1, fetchImpl: busy(3) })).length, 1)
  refused = 0
  await assert.rejects(readFilms(['Q1'], { now: NOW, pauseMs: 1, fetchImpl: busy(99) }), (error) => error.status === 429)
  assert.equal(refused, 6)
  refused = 0
  await assert.rejects(readFilms(['Q1'], { now: NOW, pauseMs: 1, until: Date.now() + 2000, fetchImpl: busy(99, { 'retry-after': '3' }) }), (error) => error.status === 429)
  assert.equal(refused, 1, 'no time left to wait: the next round asks again')
  refused = 0
  await assert.rejects(readFilms(['Q1'], { now: NOW, pauseMs: 1, fetchImpl: busy(99, { 'retry-after': '600' }) }), (error) => error.status === 429)
  assert.equal(refused, 1, 'told to stay away for long: it does')
})

test('what is known of a film: its article first, Wikidata where that says nothing', async () => {
  const items = {
    Q1: item('Q1', 'Arasan', { P577: [date('2027-01-01', 9)], P57: [link('Q901')], P161: [link('Q902'), link('Q903')], P86: [link('Q904')], P364: [link('Q5885')], P136: [link('Q188473')] }, { sitelinks: { enwiki: { title: 'Arasan (film)' }, tawiki: {} } }),
    Q2: item('Q2', 'L368', { P57: [link('Q901')] }, { sitelinks: { enwiki: { title: 'L368' } } }),
    Q3: item('Q3', 'Late One', { P577: [date('2026-12-18')] }, { sitelinks: { enwiki: { title: 'Late One' } } }),
    Q4: { ...item('Q400', 'Merged', { P577: [date('2028-02-18')] }), redirects: { from: 'Q4', to: 'Q400' } },
    Q5: { ...item('Q5', 'A Series', { P577: [date('2027-02-01')] }), claims: { P31: [link('Q5398426')] } },
    Q7: item('Q7', 'Nobody Knows When', {})
  }
  const articles = {
    'Arasan (film)': '{{Infobox film|starring=[[Silambarasan]]<br>[[Vijay Sethupathi]]|released={{Film date|2027|4|14}}|language=Tamil}}',
    L368: '{{Infobox film|starring=[[Mohanlal]]|released=|language=Malayalam}}',
    // Put off: the old date is still on Wikidata.
    'Late One': '{{Infobox film|released={{Film date|2028|5}}}}'
  }
  const { fetchImpl, asked } = places({ items, articles })
  const films = await readFilms(['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'], { now: NOW, announced: (id) => id === 'Q2', fetchImpl })
  const short = films.map((f) => [f.wikidata_id, f.title, f.year, f.out_on, f.coming, f.origin_language, f.directors, f.actors, f.music])
  assert.deepEqual(short, [
    ['Q1', 'Arasan', 2027, '2027-04-14', true, 'Tamil', ['A. Director'], ['Silambarasan', 'Vijay Sethupathi'], ['D. Composer']],
    ['Q2', 'L368', 2027, null, true, 'Malayalam', ['A. Director'], ['Mohanlal'], []],
    ['Q3', 'Late One', 2028, '2028-05', true, null, [], [], []],
    ['Q4', 'Merged', 2028, '2028-02-18', true, null, [], [], []],
    ['Q7', 'Nobody Knows When', 2027, null, false, null, [], [], []]
  ])
  assert.deepEqual(films[0].genres, ['Action'])
  assert.match(films[0].search_terms, /^arasan/)
  assert.ok(asked.length <= 3, `${asked.length} requests for a batch`)
  const without = await readFilms(['Q1'], { now: NOW, pauseMs: 1, fetchImpl: places({ items, articles, down: (url) => url.includes('wikipedia') }).fetchImpl })
  assert.deepEqual([without[0].out_on, without[0].actors], ['2027', ['B. Star', 'C. Star']], 'without Wikipedia, Wikidata’s own')
  await assert.rejects(readFilms(['Q1'], { pauseMs: 1, fetchImpl: places({ down: () => true }).fetchImpl }), (error) => error.status === 503)
})

test('announced again and again: an old date is no date, one of the last weeks is', async () => {
  const at = (title) => ({ sitelinks: { enwiki: { title } } })
  const items = {
    Q1: item('Q1', 'Waiting Since 2017', { P577: [date('2017-08-11')] }, at('Waiting Since 2017')),
    Q2: item('Q2', 'Just Out', { P577: [date('2026-12-18')] }, at('Just Out')),
    Q3: item('Q3', 'Shown Again', { P577: [date('1986-08-08'), date('2027-03-05')] }, at('Shown Again')),
    Q4: item('Q4', 'No Article', { P577: [date('2017-08-11')] }),
    Q5: { ...item('Q5', 'untitled Project', {}), claims: { P31: [link('Q18011172')] } }
  }
  const articles = { 'Waiting Since 2017': '{{Infobox film|released=}}', 'Just Out': '{{Infobox film|released=}}', 'Shown Again': '{{Infobox film|released={{Film date|1986|8|8}}}}' }
  const films = await readFilms(Object.keys(items), { now: NOW, announced: () => true, fetchImpl: places({ items, articles }).fetchImpl })
  assert.deepEqual(films.map((f) => [f.title, f.year, f.out_on, f.coming]), [
    ['Waiting Since 2017', 2027, null, true],
    ['Just Out', 2026, '2026-12-18', false],
    ['Shown Again', 1986, '1986-08-08', false],
    ['No Article', 2017, '2017-08-11', false],
    ['Untitled Project', 2027, null, true]
  ])
})

// The daily check ----------------------------------------------------------------------------------------------------------

function bench({ announced = [], known = [], due = [], claimed = true, ...more } = {}) {
  const log = { read: [], saved: [], skipped: [], finished: 0, after: 0, said: [] }
  const have = new Set(known)
  const waiting = new Set(due)
  const news = createFilmNews({
    source: {
      announcedIds: more.announcedIds || (async () => announced),
      readFilms: more.readFilms || (async (ids, { announced: on }) => {
        log.read.push(ids.length)
        return ids.filter((id) => !id.startsWith('QX')).map((id) => ({ wikidata_id: id, coming: on(id), ...(more.films?.[id] || {}) }))
      })
    },
    store: {
      claim: async () => claimed,
      finish: async () => { log.finished += 1 },
      listed: async () => log.list || null,
      keep: async (list) => { log.list = list; log.kept = (log.kept || 0) + 1 },
      missing: async (ids) => ids.filter((id) => !have.has(id)),
      linked: async () => { log.compared = (log.compared || 0) + 1; return more.linked || [] },
      due: async (limit) => ({ ids: [...waiting].slice(0, limit), waiting: waiting.size }),
      save: async (films) => {
        assert.ok(films.length <= 25)
        log.saved.push(...films)
        for (const film of films) { have.add(film.wikidata_id); waiting.delete(film.wikidata_id) }
      },
      skip: async (ids) => { log.skipped.push(...ids); for (const id of ids) { have.add(id); waiting.delete(id) } }
    },
    after: async () => { log.after += 1 },
    log: (words) => log.said.push(words),
    ...(more.options || {})
  })
  return { news, log }
}
const ids = (from, count) => Array.from({ length: count }, (_, i) => `Q${from + i}`)

test('new films first, then those to read again; what is no film is put aside, and it says when it is through', async () => {
  const { news, log } = bench({ announced: ['Q1', 'Q2', 'QX3'], known: ['Q1'], due: ['Q1', 'Q50'] })
  assert.deepEqual(await news.run(), { status: 'done', read: 4, added: 1, left: 0 })
  assert.deepEqual(log.saved, [{ wikidata_id: 'Q2', coming: true }, { wikidata_id: 'Q1', coming: true }, { wikidata_id: 'Q50', coming: false }])
  assert.deepEqual([log.skipped, log.finished, log.after], [['QX3'], 1, 1])
})

test('a thousand new films are taken in small rounds, and none is left behind', async () => {
  const { news, log } = bench({ announced: ids(1, 1000), due: ids(5000, 130) })
  const rounds = []
  while (!log.finished) rounds.push((await news.run()).read)
  assert.deepEqual(rounds, [200, 200, 200, 200, 200, 130])
  assert.ok(log.read.every((n) => n <= 50))
  assert.equal(log.kept, 1, 'the list is read once')
  assert.equal(new Set(log.saved.map((film) => film.wikidata_id)).size, 1130)
  const late = bench({ announced: ids(1, 1000), options: { now: (() => { let t = 0; return () => (t += 20_000) })() } })
  const slow = await late.news.run()
  assert.ok(slow.read > 0 && slow.read < 200 && late.log.finished === 0, 'a slow source: it stops in time and goes on later')
})

test('an old film shown again is no new film, unless we have it already', async () => {
  const years = { Q1: 1986, Q2: 2026, Q3: 1986, Q4: 2028 }
  const { news, log } = bench({ announced: ['Q1', 'Q2', 'Q4'], due: ['Q3'], options: { now: () => NOW }, readFilms: async (some) => some.map((id) => ({ wikidata_id: id, year: years[id], coming: years[id] > 2027 })) })
  assert.deepEqual(await news.run(), { status: 'done', read: 4, added: 2, left: 0 })
  assert.deepEqual([log.saved.map((film) => film.wikidata_id), log.skipped], [['Q2', 'Q4', 'Q3'], ['Q1']])
})

test('a film that stands at the source twice is added once: same name, year and director', async () => {
  const gatto = { title: 'Gatto', year: 2027, origin_language: 'English', directors: ['Enrico Casarosa'] }
  const films = {
    Q1: { ...gatto, popularity: 6 },
    Q2: { ...gatto, popularity: 35, imdb_id: 'tt1' },
    // Not the same: another director, another language, two IMDb ids, much later, nobody named.
    Q3: { ...gatto, directors: ['Somebody Else'] },
    Q4: { ...gatto, origin_language: 'Italian' },
    Q5: { ...gatto, imdb_id: 'tt2' },
    Q6: { ...gatto, year: 2029 },
    Q7: { ...gatto, directors: [] },
    // One we have, written a little differently.
    Q8: { title: 'Leap of Faith: On The Exorcist', year: 2028, directors: ['ALEXANDRE O. PHILIPPE', 'B'] }
  }
  const { news, log } = bench({ announced: Object.keys(films), films, linked: [{ id: 9, title: 'Leap of Faith – on the Exorcist', year: 2027, origin_language: 'English', directors: ['Alexandre O. Philippe'] }] })
  assert.deepEqual(await news.run(), { status: 'done', read: 8, added: 6, left: 0 })
  assert.deepEqual([log.saved.map((film) => film.wikidata_id), log.skipped], [['Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'], ['Q1', 'Q8']])

  // Across the small portions of one round too, and a film that is only read again is never taken for its own double.
  const many = bench({ announced: ids(1, 60), films: { Q1: gatto, Q55: gatto } })
  await many.news.run()
  assert.deepEqual([many.log.saved.length, many.log.skipped], [59, ['Q55']])
  const again = bench({ announced: ['Q1'], known: ['Q1'], due: ['Q1'], films: { Q1: gatto }, linked: [gatto] })
  await again.news.run()
  assert.deepEqual([again.log.saved.length, again.log.skipped, again.log.compared], [1, [], undefined], 'nothing new: the list is not read for it')
})

test('not its turn, nothing new, or the source is down: nothing is changed', async () => {
  const other = bench({ announced: ['Q1'], claimed: false })
  assert.deepEqual([await other.news.run(), other.log.saved], [{ status: 'not-now' }, []])
  const quiet = bench({ announced: ['Q1'], known: ['Q1'] })
  assert.deepEqual([(await quiet.news.run()).read, quiet.log.finished, quiet.log.after], [0, 1, 0])
  const down = bench({ announcedIds: async () => { throw Object.assign(new Error('x'), { status: 503 }) } })
  assert.deepEqual([await down.news.run(), down.log.finished, down.log.said.length], [{ status: 'failed' }, 0, 1])
  const halfway = bench({ announced: ids(1, 60), readFilms: async (some) => { if (some.length < 50) throw new Error('stopped'); return some.map((id) => ({ wikidata_id: id, coming: true })) } })
  const busy = bench({ announced: ids(1, 60), readFilms: async (some) => { if (some.length < 50) throw Object.assign(new Error('x'), { status: 429 }); return some.map((id) => ({ wikidata_id: id, coming: true })) } })
  assert.deepEqual([await busy.news.run(), busy.log.saved.length, busy.log.finished, busy.log.after, busy.log.said.length], [{ status: 'done', read: 50, added: 50, left: 10 }, 50, 0, 1, 0], 'told to slow down: the rest comes next time')
  assert.deepEqual([await halfway.news.run(), halfway.log.saved.length, halfway.log.finished], [{ status: 'failed' }, 50, 0], 'what was read is kept, and it goes on next time')
})

// Searching by who makes a film ----------------------------------------------------------------------------------------------

test('an actor finds the films they made and then the ones they are making, each with its people', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const row = (id, title, year, more = {}) => ({ id, title, year, genres: ['Drama'], origin_language: 'Malayalam', tags: [], popularity: 40, source: 'catalog', wikidata_id: null, search_terms: title.toLowerCase(), ...more })
  const db = useMemoryDatabase(supabase, {
    movies: [row(1, 'Old One', 2020), row(2, 'Kireedam', 1989), row(1000007, 'Next One', 2027, { source: 'wikidata', wikidata_id: 'Q7' }), row(1000008, 'Later One', 2028, { source: 'wikidata', wikidata_id: 'Q8' })],
    movie_rating_stats: [],
    user_ratings: [],
    upcoming_films: [{ movie_id: 1000007, out_on: '2027-05-20', moved: false }, { movie_id: 1000008, out_on: null, moved: false }],
    film_credits: [
      { movie_id: 1, directors: ['Lijo Jose Pellissery'], actors: ['Mohanlal', 'B', 'C', 'D', 'Lena'], music: [] },
      { movie_id: 1000007, directors: ['Tharun Moorthy'], actors: ['Mohanlal'], music: ['Jakes Bejoy'] },
      { movie_id: 1000008, directors: [], actors: ['Lena'], music: [] }
    ]
  })
  const forget = () => { forgetFilmCatalogue(); forgetReleaseDates(); forgetCredits() }
  forget()
  await filmIndex.refresh()
  try {
    const search = async (q) => (await searchFilmsNow(null, q, 20, { lookup: null })).films.map((f) => [f.title, f.matchNote, f.upcoming?.on, f.credits])
    const found = await search('mohanlal')
    assert.deepEqual(found.map(([title]) => title).slice(-1), ['Next One'])
    assert.deepEqual(found.find(([title]) => title === 'Next One'), ['Next One', 'With Mohanlal', '2027-05-20', { directors: ['Tharun Moorthy'], cast: ['Mohanlal'], music: ['Jakes Bejoy'] }])
    assert.deepEqual((await search('jakes')).map((f) => f[1]), ['Music by Jakes Bejoy'])
    assert.deepEqual((await search('lena')).map(([title, note, on]) => [title, note, on]), [['Old One', 'With Lena', undefined], ['Later One', 'With Lena', null]])
  } finally {
    db.restore()
    forget()
    filmIndex.clear()
  }
})

test('whose word counts: a director written down by hand, then the newest reading, then the import', () => {
  const rows = new Map([[1, { directors: ['Someone'], actors: ['New Star'], music: [] }], [2, { directors: [], actors: [], music: [] }]])
  const shawshank = { title: 'The Shawshank Redemption', year: 1994 }
  assert.deepEqual(creditsOf({ id: 1, ...shawshank }, rows), { directors: ['Frank Darabont'], actors: ['New Star'], music: [] })
  assert.ok(creditsOf({ id: 2, ...shawshank }, rows).actors.includes('Morgan Freeman'), 'nobody named there: what we have stays')
  assert.deepEqual(creditsOf({ id: 9, title: 'Nobody Made This', year: 2027 }, rows), { directors: [], actors: [], music: [] })
})

// The database -------------------------------------------------------------------------------------------------------------

test('the database: new films, new dates, real names and credits; ours keep our words until the source changes its own', async () => {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE movies(id integer PRIMARY KEY, title text NOT NULL, year integer, genres text[] NOT NULL DEFAULT '{}',
        franchise text, popularity integer NOT NULL DEFAULT 1, in_deck boolean NOT NULL DEFAULT false,
        origin_language text NOT NULL DEFAULT 'English', tags text[] NOT NULL DEFAULT '{}');
      INSERT INTO movies(id, title, year, origin_language, popularity) VALUES (1, 'Kireedam', 1989, 'Malayalam', 50), (3027, 'Frozen 3', 2027, 'English', 60);
    `)
    for (const name of ['20261203120000_wikidata_film_lookup', '20270101120000_year_list_films', '20270101180000_upcoming_films', '20270101180000_upcoming_films']) {
      await db.exec(await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8'))
    }
    const film = (more) => ({ wikidata_id: 'Q1', title: 'L368', source_title: 'L368', year: 2027, out_on: null, coming: true, genres: [], origin_language: null, imdb_id: null, popularity: 6, search_terms: 'l368', directors: [], actors: ['Mohanlal'], music: [], ...more })
    const store = async (...films) => (await rows('SELECT * FROM store_film_news($1::jsonb)', [JSON.stringify(asStored(films))])).map((row) => row.movie_id)
    const now = async (id) => (await rows(`SELECT m.title, m.year, m.genres, m.origin_language AS lang, m.search_terms AS names, u.out_on, u.moved, c.directors, c.actors, c.music
      FROM movies m LEFT JOIN upcoming_films u ON u.movie_id = m.id LEFT JOIN film_credits c ON c.movie_id = m.id WHERE m.id = $1`, [id]))[0]

    const [id] = await store(film())
    assert.ok(id >= 1_000_000)
    assert.deepEqual(await now(id), { title: 'L368', year: 2027, genres: [], lang: '', names: 'l368', out_on: null, moved: false, directors: [], actors: ['Mohanlal'], music: [] })
    // It gets its name, a date in another year, a language, a director.
    assert.deepEqual(await store(film({ title: 'The Real Name', source_title: 'The Real Name', search_terms: 'the real name | working title', year: 2028, out_on: '2028-04-14', genres: ['Drama'], origin_language: 'Malayalam', directors: ['Somebody'], actors: ['Mohanlal', 'Lena'] })), [id])
    assert.deepEqual(await now(id), { title: 'The Real Name', year: 2028, genres: ['Drama'], lang: 'Malayalam', names: 'the real name | working title | l368', out_on: '2028-04-14', moved: true, directors: ['Somebody'], actors: ['Mohanlal', 'Lena'], music: [] })
    // A slip at the source (nobody named any more) takes nobody away.
    await store(film({ title: 'The Real Name', source_title: 'The Real Name', search_terms: 'the real name | l368', year: 2028, out_on: '2028-04-14', actors: [] }))
    assert.deepEqual((await now(id)).actors, ['Mohanlal', 'Lena'])
    // Out: from then on only the credits change.
    await store(film({ title: 'The Real Name', source_title: 'The Real Name', search_terms: 'x', year: 2028, out_on: '2028-04-14', coming: false }))
    assert.equal((await now(id)).out_on, '2028-04-14')

    // One of ours, called differently there: linked, and it keeps our name and year …
    const frozen = { wikidata_id: 'Q2', title: 'Frozen III', source_title: 'Frozen III', search_terms: 'frozen iii | frozen 3', year: 2027, origin_language: 'English' }
    assert.deepEqual(await store(film({ ...frozen, out_on: '2027-11-24' })), [3027])
    assert.deepEqual([(await now(3027)).title, (await now(3027)).year, (await now(3027)).moved], ['Frozen 3', 2027, false])
    // … until the source itself changes.
    await store(film({ ...frozen, year: 2028, out_on: '2028-11-22' }))
    assert.deepEqual([(await now(3027)).title, (await now(3027)).year, (await now(3027)).moved], ['Frozen 3', 2028, true])

    // An old film: only its credits.
    await store(film({ wikidata_id: 'Q3', title: 'Kireedam', source_title: 'Kireedam', search_terms: 'kireedam', year: 1989, out_on: '1989-07-07', coming: false, origin_language: 'Malayalam', actors: ['Mohanlal', 'Thilakan'] }))
    assert.deepEqual([(await now(1)).out_on, (await now(1)).actors, (await now(1)).year], [null, ['Mohanlal', 'Thilakan'], 1989])
    assert.equal(Number((await rows('SELECT count(*) AS n FROM movies'))[0].n), 3, 'no film twice')
    // Films without their people read (a search) leave the credits alone.
    const { actors: _a, directors: _d, music: _m, ...found } = film({ wikidata_id: 'Q3', title: 'Kireedam', source_title: 'Kireedam', year: 1989, coming: false })
    await store(found)
    assert.deepEqual((await now(1)).actors, ['Mohanlal', 'Thilakan'])
    for (const bad of [{ wikidata_id: 'nonsense' }, { title: '' }, { year: null }]) assert.deepEqual(await store(film({ wikidata_id: 'Q9', search_terms: '', ...bad })), [])
    await assert.rejects(rows('SELECT * FROM store_film_news($1::jsonb)', [JSON.stringify(Array(26).fill(film()))]), /at most 25/)

    // Which ones to read again.
    const due = async (limit = 10) => (await rows('SELECT * FROM film_news_due($1)', [limit])).map((row) => [row.qid, Number(row.waiting)])
    assert.deepEqual(await due(), [])
    await db.exec(`UPDATE film_credits SET checked_at = now() - interval '3 days'; UPDATE upcoming_films SET out_on = to_char(now() - interval '100 days', 'YYYY-MM-DD') WHERE movie_id = ${id}`)
    assert.deepEqual(await due(), [['Q2', 1]], 'not the old film, and not the one out for 100 days')
    await db.exec(`UPDATE film_credits SET checked_at = now() - interval '91 days'`)
    assert.deepEqual(await due(2), [['Q2', 3], ['Q1', 3]], 'the better known first')
    await rows(`SELECT skip_film_news(ARRAY['Q1','Q2','Q3','Q77','oops'])`)
    assert.deepEqual(await due(), [])
    assert.deepEqual((await rows(`SELECT film_news_missing(ARRAY['Q88','Q77','Q1','Q66']) AS qid`)).map((row) => row.qid), ['Q88', 'Q66'])
    await db.exec(`UPDATE film_news_skipped SET skipped_at = now() - interval '31 days'`)
    assert.deepEqual((await rows(`SELECT film_news_missing(ARRAY['Q77']) AS qid`)).length, 1)

    // Who may look.
    const claim = async () => (await rows(`SELECT claim_film_news('announced', 720, 5) AS mine`))[0].mine
    const ago = (minutes) => db.exec(`UPDATE film_news_runs SET started_at = now() - interval '${minutes} minutes'`)
    assert.deepEqual([await claim(), await claim()], [true, false])
    await ago(6)
    assert.deepEqual([await claim(), await claim()], [true, false], 'it never said it was through: again after five minutes')
    await db.exec('UPDATE film_news_runs SET finished = true')
    await ago(600)
    assert.equal(await claim(), false)
    await ago(721)
    assert.deepEqual([await claim(), await claim()], [true, false])

    for (const role of ['anon', 'authenticated']) {
      for (const table of ['upcoming_films', 'film_credits', 'film_news_runs', 'film_news_skipped']) assert.equal((await rows(`SELECT has_table_privilege('${role}', 'public.${table}', 'SELECT, INSERT, UPDATE, DELETE') AS ok`))[0].ok, false, table)
      for (const fn of ['claim_film_news(text, integer, integer)', 'film_news_due(integer)', 'store_film_news(jsonb)', 'skip_film_news(text[])', 'film_news_missing(text[])']) assert.equal((await rows(`SELECT has_function_privilege('${role}', 'public.${fn}', 'EXECUTE') AS ok`))[0].ok, false, fn)
    }
    assert.ok((await rows(`SELECT relrowsecurity AS on FROM pg_class WHERE relname IN ('upcoming_films','film_credits','film_news_runs','film_news_skipped')`)).every((row) => row.on))
  } finally {
    await db.close()
  }
})
