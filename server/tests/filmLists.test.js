// Lists of films that members make: who sees them, what is refused, and the message when a film on one comes out. On a real
// Postgres, so that the routes, the services and the database functions are tried together. Everybody here is made up.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
process.env.NODE_ENV = 'test'
process.env.FILM_LISTS = 'on'

const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { env } = await import('../config/env.js')
const { usePgliteDatabase } = await import('./pgliteDatabase.js')
const { signToken } = await import('../middleware/auth.js')
const { forgetReleaseDates } = await import('../services/comingService.js')
const { LISTS_LIMIT, listUrl } = await import('../services/filmListsService.js')
const { createListNews, isDaytime, listNews } = await import('../services/listNewsService.js')
const { mergeFilm } = await import('../services/adminFilmsService.js')

const id = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
const NILA = id(1), RAVI = id(2), MEI = id(3)
const SOON = 1000001, SAME = 1000002
const nextYear = new Date().getUTCFullYear() + 1

let db, server, base
const call = async (method, path, who, body) => {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: { ...(who ? { authorization: `Bearer ${signToken({ id: who, authVersion: 0 })}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}
const make = async (who, title, movieIds) => {
  const { status, body } = await call('POST', '/lists', who, { title, movieIds })
  assert.equal(status, 201, JSON.stringify(body))
  return body.list
}

/** What the app is told when it asks whether Meet people is open; that question's own tables aren't needed for this. */
const appKnows = async () => {
  const { from } = supabase
  supabase.from = (table) => (table === 'platform_settings' ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 1, dating_closed_by_admin: true }, error: null }) }) }) } : from(table))
  try {
    return (await call('GET', '/platform/status/me', NILA)).body
  } finally {
    supabase.from = from
  }
}

before(async () => {
  // Twice: a migration has to stand being run again.
  db = await usePgliteDatabase(supabase, ['20270103090000_admin_app', '20270104090000_film_lists', '20270104090000_film_lists'])
  server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})
after(async () => {
  server.close()
  await db.restore()
})
beforeEach(async () => {
  env.FILM_LISTS = 'on'
  await db.sql('TRUNCATE film_lists, film_list_waits, film_friends, blocks, upcoming_films, film_news_runs, push_tokens, users, movies CASCADE')
  await db.sql(`INSERT INTO users (id, email, display_name) VALUES ($1, 'nila@example.com', 'Nila Made Up'), ($2, 'ravi@example.com', 'Ravi'), ($3, 'mei@example.com', 'Mei')`, [NILA, RAVI, MEI])
  await db.sql(`INSERT INTO film_friends (user_id, friend_id) VALUES ($1, $2), ($2, $1)`, [NILA, RAVI])
  await db.sql(`INSERT INTO movies (id, title, year, genres) VALUES (1, 'Leo', 2023, '{Action}'), (2, 'Parasite', 2019, '{Drama}'), (3, 'Amelie', 2001, '{Romance}'), (4, 'Jaws', 1975, '{Thriller}'), ($1, 'Kathanar', $3, '{Horror}'), ($2, 'Kathanaar', $3, '{Horror}')`, [SOON, SAME, nextYear])
  await db.sql(`INSERT INTO upcoming_films (movie_id, out_on, title) VALUES ($1, $3, 'Kathanar'), ($2, $3, 'Kathanaar')`, [SOON, SAME, `${nextYear}-04-14`])
  forgetReleaseDates()
})

test('switched off there is nothing: no lists, no word of them to the app, no message', async () => {
  const list = await make(NILA, 'Most awaited', [SOON])
  assert.equal((await appKnows()).filmLists, true)
  env.FILM_LISTS = 'off'
  for (const [method, path] of [['GET', '/lists'], ['POST', '/lists'], ['GET', `/lists/${list.code}`], ['DELETE', `/lists/${list.code}`]]) {
    assert.equal((await call(method, path, NILA, method === 'POST' ? { title: 'x', movieIds: [1] } : undefined)).status, 404, `${method} ${path}`)
  }
  const status = await appKnows()
  assert.ok('datingLaunched' in status && !('filmLists' in status))
})

test('a list keeps its own title and order, and a film that is not out says when it comes', async () => {
  const list = await make(NILA, '  Most   awaited of next year ', [SOON, 2, 1])
  assert.equal(list.title, 'Most awaited of next year')
  assert.match(list.code, /^[A-HJ-NP-Z2-9]{8}$/)
  assert.equal(list.url, listUrl(list.code))
  assert.match(list.url, /\/list\/\?code=/)
  assert.equal(list.by, 'Nila', 'a first name, no more')
  assert.equal(list.mine, true)
  assert.deepEqual(list.films.map((film) => film.id), [SOON, 2, 1])
  assert.deepEqual(list.films[0].upcoming, { on: `${nextYear}-04-14` })
  assert.ok(!('upcoming' in list.films[1]))

  const changed = (await call('PUT', `/lists/${list.code.toLowerCase()}`, NILA, { title: 'Coming soon', movieIds: [1, SOON] })).body.list
  assert.deepEqual([changed.title, ...changed.films.map((film) => film.id)], ['Coming soon', 1, SOON])
})

test('refused with words that say why, and nothing is saved', async () => {
  const refused = async (title, movieIds, code) => {
    const { status, body } = await call('POST', '/lists', NILA, { title, movieIds })
    assert.ok(status >= 400 && status < 500, `${title}: ${status}`)
    assert.equal(body.code, code, `${title}: ${body.message}`)
  }
  await refused('   ', [1], 'TITLE_REQUIRED')
  await refused('a'.repeat(61), [1], 'TITLE_TOO_LONG')
  await refused('kill yourself', [1], 'TITLE_BLOCKED')
  await refused('None', [], 'NO_FILMS')
  await refused('Twice', [1, 1], 'FILM_TWICE')
  await refused('Gone', [1, 999], 'FILM_GONE')
  await refused('Many', Array.from({ length: 21 }, (_, i) => i + 1), 'LIST_FULL')
  await refused('Odd', ['1; DROP TABLE movies'], 'VALIDATION_ERROR')
  assert.equal((await call('POST', '/lists', null, { title: 'No account', movieIds: [1] })).status, 401)
  assert.equal((await db.sql('SELECT count(*) AS n FROM film_lists'))[0].n, 0)
})

test('the row on People: my own, then my film friends’, and nobody else’s', async () => {
  await make(NILA, 'Mine', [1, 2, 3, 4])
  await make(RAVI, 'Ravi’s', [2])
  await make(MEI, 'A stranger’s', [3])
  const { mine, friends } = (await call('GET', '/lists', NILA)).body
  assert.deepEqual(mine.map((list) => [list.title, list.by, list.count, list.films.length]), [['Mine', null, 4, 3]])
  assert.deepEqual(friends.map((list) => [list.title, list.by, list.count]), [['Ravi’s', 'Ravi', 1]])
  assert.ok(!JSON.stringify(friends).includes(RAVI), 'an id of somebody else isn’t needed here')

  await db.sql('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [RAVI, NILA])
  assert.deepEqual((await call('GET', '/lists', NILA)).body.friends, [], 'gone for somebody who was blocked')
})

test('who has the link may look, but not change; nothing of a closed account or of somebody who blocked you', async () => {
  const list = await make(NILA, 'Mine', [1, 2])
  const open = (await call('GET', `/lists/${list.code}`)).body.list
  assert.equal(open.mine, false)
  assert.ok(!('ownerId' in open) && !JSON.stringify(open).includes(NILA), 'no id for somebody without an account')
  assert.equal((await call('GET', `/lists/${list.code}`, MEI)).body.list.ownerId, NILA, 'for a report')

  assert.equal((await call('PUT', `/lists/${list.code}`, RAVI, { title: 'Taken over', movieIds: [3] })).status, 404)
  assert.equal((await call('DELETE', `/lists/${list.code}`, RAVI)).status, 200, 'and says nothing')
  assert.equal((await call('GET', `/lists/${list.code}`)).body.list.title, 'Mine')

  await db.sql('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [NILA, MEI])
  assert.equal((await call('GET', `/lists/${list.code}`, MEI)).status, 404)
  await db.sql('UPDATE users SET is_active = false WHERE id = $1', [NILA])
  assert.equal((await call('GET', `/lists/${list.code}`)).status, 404)
  for (const code of ['AAAA2222', 'x', 'AAAA0000', '%27%20OR%201']) assert.equal((await call('GET', `/lists/${code}`)).status, 404, code)
})

test('deleted by its owner it is gone; no more than the most there can be', async () => {
  const list = await make(NILA, 'Mine', [1])
  for (let i = 1; i < LISTS_LIMIT; i += 1) await make(NILA, `Number ${i}`, [1])
  const full = await call('POST', '/lists', NILA, { title: 'One more', movieIds: [1] })
  assert.deepEqual([full.status, full.body.code], [409, 'TOO_MANY_LISTS'])
  await call('DELETE', `/lists/${list.code}`, NILA)
  assert.equal((await call('GET', `/lists/${list.code}`)).status, 404)
  await make(NILA, 'One more', [1])
})

test('joining two films in Control puts the one that stays on every list, once', async () => {
  const both = await make(NILA, 'Both', [SAME, 1, SOON])
  const one = await make(RAVI, 'One', [1, SAME])
  await mergeFilm(SAME, SOON)
  const films = async (code) => (await call('GET', `/lists/${code}`)).body.list.films.map((film) => film.id)
  assert.deepEqual(await films(both.code), [1, SOON])
  assert.deepEqual(await films(one.code), [1, SOON])
})

test('a film that comes out: the owner is told once, by day, and the list says so', async () => {
  const day = Date.UTC(2027, 0, 5, 8)
  const list = await make(NILA, 'Most awaited', [1, SOON])
  await make(NILA, 'Also here', [SOON])
  await make(RAVI, 'Ravi’s', [2, 3, SOON])
  const told = []
  const { comingFilms } = await import('../services/comingService.js')
  const run = (now = day) => createListNews({ store, coming: comingFilms, now: () => now, tell: async (who, event, words) => told.push({ who, event, ...words }) }).run()
  // The real store, with the clock of this test.
  const store = { ...listNews.store, claim: async () => true }

  await run()
  assert.deepEqual(told, [], 'not out yet')
  await db.sql(`UPDATE upcoming_films SET out_on = '2026-12-31' WHERE movie_id = $1`, [SOON])
  await db.sql('UPDATE movies SET year = 2026 WHERE id = $1', [SOON])
  forgetReleaseDates()
  await run(Date.UTC(2027, 0, 5, 20))
  assert.deepEqual(told, [], 'nobody is woken at half past one in the night')
  await run()
  await run()
  assert.equal(told.length, 2, 'once each, although one of them has it on two lists')
  assert.deepEqual(told.map((one) => one.who).sort(), [NILA, RAVI])
  assert.match(told.find((one) => one.who === RAVI).body, /number 3 on your list “Ravi’s”/)
  assert.equal(told[0].title, 'Kathanar is out')
  assert.equal(told[0].event, 'list_film_out')

  const seen = (await call('GET', `/lists/${list.code}`, NILA)).body.list.films
  assert.deepEqual(seen.map((film) => Boolean(film.justOut)), [false, true])
  assert.ok(!(await call('GET', `/lists/${list.code}`, RAVI)).body.list.films.some((film) => film.justOut), 'only on one’s own')
})

test('the database gives the look to one server at a time, and a failure is only noted', async () => {
  const noon = () => Date.UTC(2027, 0, 5, 8)
  assert.equal(await listNews.store.claim(), true)
  assert.equal(await listNews.store.claim(), false)
  await listNews.store.finish()
  assert.equal(await listNews.store.claim(), false, 'done for the next hours')
  const notes = []
  const broken = createListNews({ store: { ...listNews.store, claim: async () => { throw new Error('away') } }, coming: null, tell: null, now: noon, log: (note) => notes.push(note) })
  assert.equal((await broken.run()).status, 'failed')
  assert.equal(notes.length, 1)
  assert.deepEqual([3, 4, 14, 15].map((hour) => isDaytime(Date.UTC(2027, 0, 5, hour))), [false, true, true, false])
})
