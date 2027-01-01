const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

// "My top 10 of 2026": the films people add by hand (lib/topTen/find.ts, shared.ts, adding.ts and &also= in link.ts).
const plain = (value) => JSON.parse(JSON.stringify(value))
/** The modules, with a made-up server: `answer(path, options)` → [status, body], or throws. */
function app(answer = () => { throw new Error('no connection') }) {
  const asked = []
  const api = {
    API_BASE: 'https://server.test/api/v1',
    API_CONFIGURED: true,
    timedFetch: async (url, options, patience) => {
      asked.push({ url, ...options, patience })
      const [status, body] = await answer(url.replace('https://server.test/api/v1/public/top10/2026', ''), options)
      return { status, ok: status < 400, json: async () => body }
    }
  }
  const loaded = { '../api': api }
  const load = (name) => {
    if (loaded[name]) return loaded[name]
    const exports_ = (loaded[name] = {})
    const code = ts.transpileModule(fs.readFileSync(`lib/topTen/${name}.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    vm.runInNewContext(code, { exports: exports_, require: (p) => (loaded[p] ? loaded[p] : load(p === './box' ? 'box.web' : p.replace('./', ''))), globalThis: {} })
    return exports_
  }
  return { asked, films: load('films2026').FILMS_2026, ...load('find'), ...load('shared'), ...load('adding'), ...load('link'), ...load('game'), ...load('keep') }
}
const { films, findFilms, fit, sameTitle, gameId, isShared, outcome, encodeList, encodeAlso, decodeList, listQuery, linkable, start, play, hasMore, settled, addedIn, PAGE } = app()
const first = (typed) => findFilms(films, typed)[0]?.title

test('a film is found however people spell it', () => {
  for (const typed of ['Modha Rathiri', 'modha rathri', 'MODHA RATIRI', 'moda rathiri', 'Moderaatri', 'modharathiri', 'mudha raathiri']) assert.equal(first(typed), 'Modha Rathiri', typed)
  for (const [typed, title] of [['irandu vanam', 'Irandu Vaanam'], ['drishyam3', 'Drishyam 3'], ['spiderman', 'Spider-Man: Brand New Day'], ['the oddysey', 'The Odyssey'], ['batha', 'Baththa'], ['makkal kavalan', 'Makkal Kaavalan'], ['cliff', 'The Further Mis-Adventures of Cliff Booth']]) assert.equal(first(typed), title, typed)
  assert.ok(findFilms(films, 'nolan').some((film) => film.title === 'The Odyssey'), 'by its director')
  for (const typed of ['', 'x', '!!', 'Aaaah!', 'qwertyuiop', 'zzzz zzzz']) assert.equal(findFilms(films, typed).length, 0, typed)
  assert.ok(sameTitle('D.C.', 'dc') && sameTitle('Amélie', 'amelie') && !sameTitle('Kara', 'Kaara'))
})

test('the same rules as the server’s search', async () => {
  const { matchTier, indexNames, prepareQuery } = await import('../../server/lib/films/titleMatch.js')
  const typedWays = (title) => [title, title.toLowerCase().replace(/[aeiou]/, ''), title.slice(0, 7), title.replace(/th/gi, 't').replace(/aa/gi, 'a'), title.slice(0, 3) + title.slice(4), `${title.slice(1)}x`, 'Moderaatri', 'the odissey', 'saiyaar']
  let apart = []
  for (const { title } of films) {
    const names = indexNames({ title })
    for (const typed of typedWays(title)) {
      const theirs = matchTier(names, prepareQuery(typed))
      const ours = fit(title, typed)
      // Words in another order, and titles that differ in their spaces alone, are the two places where they differ on purpose.
      if ((theirs === null) !== (ours === null) && theirs !== 4) apart.push(`${typed} → ${title}: ${theirs} there, ${ours} here`)
    }
  }
  apart = apart.filter((line) => !/: (null|4) there, [0-2] here/.test(line))
  // The same sound in other letters: a guess here, nothing there.
  assert.deepEqual(apart.filter((line) => !line.endsWith(': null there, 5 here')), [])
  assert.ok(apart.length < films.length / 20, apart.join('\n'))
  assert.equal(first('ashan'), 'Aashaan')
})

const row = (id, title, more = {}) => ({ id, title, language: 'Tamil', cinema: 'tamil', fame: 30, added: true, ...more })

test('the films others added: numbered apart from ours, ours left out, and nothing that isn’t a film', async () => {
  const { sharedFilms, asked } = app(() => [200, { year: 2026, films: [row(1_000_007, 'Night Ferry'), row(2743, 'MODHA RATHIRI'), row(1_000_008, 'Paper Monsoon', { added: false, fame: 99, cinema: 'festival' }), row(3, '  '), row(4, 'X', { cinema: 'made up' }), row('5', 'Y'), null, { id: 6 }] }])
  const shared = await sharedFilms()
  assert.deepEqual(plain(shared), [
    { id: gameId(1_000_007), title: 'Night Ferry', cinema: 'tamil', language: 'Tamil', fame: 30, added: true },
    { id: gameId(1_000_008), title: 'Paper Monsoon', cinema: 'festival', language: 'Tamil', fame: 50, added: false }
  ])
  assert.ok(shared.every((film) => isShared(film.id)) && films.every((film) => !isShared(film.id)) && !isShared(-1))
  // No account goes with it, and nobody waits a minute for a game that works without it.
  assert.deepEqual(Object.keys(asked[0].headers), ['Content-Type'])
  assert.ok(asked[0].patience <= 15_000)
  assert.deepEqual(plain(await app().sharedFilms()), [], 'no connection')
  for (const answer of [[500, { message: 'Failed' }], [404, {}], [200, {}], [200, { films: 'none' }]]) assert.deepEqual(plain(await app(() => answer).sharedFilms()), [], JSON.stringify(answer))
})

test('the first twenty stay the app’s own; "20 more" brings the added films too', () => {
  const added = Array.from({ length: 30 }, (_, i) => ({ id: gameId(1_000_000 + i), title: `Added ${i}`, cinema: i % 2 ? 'festival' : 'kannada', language: 'Kannada', fame: 50, added: true }))
  const all = [...films, ...added]
  for (const abroad of [false, true]) assert.deepEqual([...start(all, [], 7, abroad).shown].sort(), [...start(films, [], 7, abroad).shown].sort())
  let game = start(all, [], 7)
  assert.equal(game.shown.length, PAGE)
  while (hasMore(game, all)) game = play(game, { type: 'twenty' }, all)
  assert.ok(added.every((film) => game.shown.includes(film.id)))
  // A game begun before the others' films arrived goes on with them.
  assert.ok(hasMore({ ...start(films), shown: films.map((film) => film.id) }, all))
})

/** A finished game of these films, best first. */
function finished(ids, added = []) {
  let game = { ...start(films, ids.filter((id) => id > 0), 3), picked: [] }
  for (const id of ids) game = play(game, added.includes(id) ? { type: 'add', id } : { type: game.shown.includes(id) ? 'choose' : 'add', id }, films)
  game = play(game, { type: 'go' }, films)
  while (game.phase === 'rank') game = play(game, { type: 'pick', id: ids.find((id) => game.pair.includes(id)) }, films)
  return game
}

test('a film they added can be corrected, and keeps its place and every answer', () => {
  const ids = [57, -1, 48, 1, 96]
  const done = finished(ids, [-1])
  assert.deepEqual(plain(done.top), ids)
  const right = play(done, { type: 'swap', from: -1, to: gameId(7) }, films)
  assert.deepEqual([right.phase, plain(right.top)], ['done', [57, gameId(7), 48, 1, 96]])
  assert.ok(!JSON.stringify(right).includes('-1') && right.shown.includes(gameId(7)))
  // And on: another film in, without asking again about the ones in order.
  const more = play(right, { type: 'add', id: 140 }, films)
  assert.ok(more.phase === 'rank' && more.pair.includes(140))

  // While choosing too, whether or not the right one lies on the table already.
  const open = play(play(start(films, [], 3), { type: 'add', id: -1 }, films), { type: 'add', id: 140 }, films)
  const other = open.shown.find((id) => !open.picked.includes(id))
  const swapped = play(open, { type: 'swap', from: -1, to: other }, films)
  assert.deepEqual([plain(swapped.picked), swapped.shown.length, new Set(swapped.shown).size], [[other, 140], open.shown.length - 1, open.shown.length - 1])
  // The right one is chosen already: the wrong one goes, and the right one is there once.
  const merged = play(open, { type: 'swap', from: -1, to: 140 }, films)
  assert.deepEqual([plain(merged.picked), merged.shown.includes(-1)], [[140], false])
  assert.deepEqual(plain(play(done, { type: 'swap', from: -1, to: 48 }, films).top), [57, 48, 1, 96])
  for (const no of [{ type: 'swap', from: -1, to: -1 }, { type: 'swap', from: 999, to: 1 }, { type: 'drop', id: 999 }]) assert.equal(play(open, no, films), open)
})

test('a film they added can be taken out again, and the others close up', () => {
  const done = finished([57, -1, 48, 1], [-1])
  const without = play(done, { type: 'drop', id: -1 }, films)
  assert.deepEqual([without.phase, plain(without.top), without.picked.includes(-1), without.shown.includes(-1)], ['done', [57, 48, 1], false, false])
  // One film is no list.
  const pair = play(finished([57, -1], [-1]), { type: 'drop', id: -1 }, films)
  assert.deepEqual([pair.phase, plain(pair.picked), pair.pair, plain(pair.top)], ['choose', [57], null, []])
  // Twelve chosen: who is tenth now is a question for the player, and nine places stand.
  const twelve = [57, 48, -1, 1, 96, 140, 2, 3, 4, 5, 6, 7]
  let open = play(finished(twelve, [-1]), { type: 'drop', id: -1 }, films)
  assert.deepEqual([open.phase, settled(open).size], ['rank', 9])
  let taps = 0
  for (; open.phase === 'rank'; taps++) open = play(open, { type: 'pick', id: twelve.find((id) => open.pair.includes(id)) }, films)
  assert.deepEqual([plain(open.top), taps], [twelve.filter((id) => id !== -1).slice(0, 10), 1])
  // Nothing changes in the middle of a question.
  assert.equal(play({ ...done, phase: 'rank', pair: [57, -1] }, { type: 'drop', id: -1 }, films).phase, 'rank')
})

test('which films are theirs to change: the ones kept as added, in older games the ones typed just for themselves', () => {
  const own = [{ id: -1, title: 'Mine' }, { id: gameId(7), title: 'Night Ferry' }]
  assert.deepEqual([plain(addedIn(null)), plain(addedIn({ own })), plain(addedIn({ own, added: [gameId(7), 140] })), plain(addedIn({ own, added: 'x' }))], [[], [-1], [gameId(7), 140], [-1]])
})

test('after the check: the film, a question, or the title as typed', () => {
  const found = (more) => ({ films: [], exact: false, elsewhere: null, checked: true, ...more })
  const ferry = { id: gameId(7), title: 'Night Ferry', cinema: 'tamil', language: 'Tamil', fame: 30, added: false }
  assert.deepEqual(plain(outcome('night ferry', found({ films: [ferry], exact: true }), films)), { add: ferry })
  // A film we have keeps our number, so it fits into every link.
  assert.equal(outcome('baththa', found({ films: [{ ...ferry, title: 'BATHTHA' }], exact: true }), films).add.id, 140)
  const ask = outcome('Nite Fery', found({ films: [ferry] }), films).ask
  assert.deepEqual(plain(ask), { at: 'asking', title: 'Nite Fery', films: [ferry], elsewhere: null })
  const old = outcome('Premalu', found({ elsewhere: { title: 'Premalu', year: 2024 } }), films).ask
  assert.deepEqual([old.films.length, old.elsewhere.year], [0, 2024])
  // The server can't be reached: our own films are still offered, and a typed one of the player's is not.
  const offline = outcome('Moderaatri', found({ checked: false }), [...films, { id: -1, title: 'Moderaatri 2' }])
  assert.deepEqual(plain(offline.ask.films.map((film) => film.title)), ['Modha Rathiri'])
  assert.deepEqual(plain(outcome('Asdf Qwer', found(), films)), { keep: 'Asdf Qwer', checked: true })
  assert.deepEqual(plain(outcome('Asdf Qwer', found({ checked: false }), films)), { keep: 'Asdf Qwer', checked: false })
})

test('looking up and sharing: what is sent, and what an odd answer comes to', async () => {
  const good = app((path) => (path === '/films' ? [201, { added: true }] : [200, { films: [row(9, 'Night Ferry')], exact: true, elsewhere: null, checked: true }]))
  assert.deepEqual([(await good.lookUp('Night & Ferry')).exact, good.asked[0].url.split('2026')[1]], [true, '/find?q=Night%20%26%20Ferry'])
  assert.equal(await good.shareFilm(gameId(9)), true)
  assert.deepEqual([good.asked[1].method, good.asked[1].body], ['POST', '{"id":9}'])
  assert.equal(await good.shareFilm(140), false, 'one of ours is there for everybody anyway')
  assert.equal(await good.shareFilm(-1), false)
  assert.equal(good.asked.length, 2)
  const nothing = { films: [], exact: false, elsewhere: null, checked: false }
  assert.deepEqual(plain(await app().lookUp('x')), nothing)
  assert.equal(await app().shareFilm(gameId(9)), false)
  for (const answer of [[500, {}], [429, { code: 'RATE_LIMITED' }], [200, {}], [200, { films: [], exact: true, elsewhere: { title: 4 } }]]) assert.deepEqual(plain(await app(() => answer).lookUp('x')), nothing, JSON.stringify(answer))
})

test('a link carries the added films in a part of their own, which older apps leave out', () => {
  const [a, b] = [gameId(1_000_007), gameId(1_000_123)]
  const added = [...films, { id: a }, { id: b }]
  const top = [57, a, 48, 1, -1, 96, b]
  assert.equal(encodeList(top, 'Asha'), encodeList([57, 48, 1, 96], 'Asha'), 'what older apps read')
  assert.equal(encodeAlso(top), `2-${(1_000_007).toString(36)}.6-${(1_000_123).toString(36)}`)
  const { searchParams } = new URL(`https://ariyoo.app/twotickets/top10/${listQuery(top, 'Asha')}`)
  const read = (list) => plain(decodeList(searchParams.get('with'), list, searchParams.get('also')))
  assert.deepEqual(read(added), { top: [57, a, 48, 1, 96, b], name: 'Asha' })
  assert.deepEqual(read(films), { top: [57, 48, 1, 96], name: 'Asha' }, 'without the server')
  assert.ok(!listQuery([1, 2, 3], '').includes('also'), 'a list of ours looks as before')
  assert.equal(linkable(top), 6)
  // Only added films, and made-up parts.
  assert.deepEqual(plain(decodeList(encodeList([a, b], ''), added, encodeAlso([a, b]))).top, [a, b])
  const withTwo = (also) => decodeList('a0102', added, also)
  for (const also of ['', 'x', '1-', '-1', '1-zzzzzzz', '1-!!', '999-1', `1-${(5).toString(36)}`, '<script>']) assert.deepEqual(plain(withTwo(also).top), [1, 2], also)
  assert.equal(withTwo(`1-${(1_000_007).toString(36)}.2-${(1_000_007).toString(36)}`), null, 'one film twice')
  assert.equal(decodeList('a', added, ''), null)
})
