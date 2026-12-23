const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

// "My top 10 of 2026" (lib/topTen): the ranking played by made-up fans, the link and the comparison.
const loaded = {}
const load = (name) => {
  if (loaded[name]) return loaded[name]
  const exports_ = (loaded[name] = {})
  const code = ts.transpileModule(fs.readFileSync(`lib/topTen/${name}.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { exports: exports_, require: (p) => load(p.replace('./', '')), globalThis: { localStorage: storage } })
  return exports_
}
const box = new Map()
const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) }
const plain = (value) => JSON.parse(JSON.stringify(value))
const { FILMS_2026: films } = load('films2026')
const { start, play, settled, hasMore } = load('game')
const { encodeList, decodeList, compareLists, cleanName } = load('link')
const { keepGame, keptGame } = load('keep')

// The same numbers every run.
function dice(seed) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
}
const pick = (id) => ({ type: 'pick', id })

/** Plays to the end: `has(id)` says whether this fan has seen a film, `worth(id)` how much they liked it. */
function playOut(game, has, worth, check = () => {}) {
  let taps = 0
  while (game.phase !== 'done') {
    const [a, b] = game.pair
    assert.notEqual(a, b)
    check(game)
    const gone = game.phase === 'meet' ? [a, b].filter((id) => !has(id)) : []
    const next = play(game, gone.length ? { type: 'unseen', ids: gone } : pick(worth(a) > worth(b) ? a : b), films)
    assert.notEqual(next, game, 'every tap moves the game on')
    game = next
    taps++
    assert.ok(taps < 250, 'the game ends')
  }
  return { game, taps }
}

function fan(seed, share) {
  const roll = dice(seed)
  const seen = new Map(films.map((f) => [f.id, roll() < Math.min(0.98, share * (0.45 + f.fame / 90))]))
  const liked = new Map(films.map((f) => [f.id, roll()]))
  return { has: (id) => seen.get(id), worth: (id) => liked.get(id) }
}

test('film ids are unique, fit in a link, and every film has what a ticket shows', () => {
  assert.equal(new Set(films.map((f) => f.id)).size, films.length)
  assert.equal(new Set(films.map((f) => f.title)).size, films.length)
  for (const f of films) assert.ok(f.id > 0 && f.id < 36 * 36 && f.title && f.language && f.fame > 0 && f.fame <= 100, f.title)
})

test('the top ten is exactly the player’s own order, in about 45 taps', () => {
  const taps = []
  for (let seed = 1; seed <= 60; seed++) {
    const { has, worth } = fan(seed, 0.5)
    const { game, taps: n } = playOut(start(films), has, worth)
    const truth = [...game.seen].sort((a, b) => worth(b) - worth(a)).slice(0, 10)
    assert.deepEqual(plain(game.top), plain(truth))
    assert.ok(game.seen.every(has))
    taps.push(n)
  }
  taps.sort((a, b) => a - b)
  assert.ok(taps[30] <= 50, `half of the games take up to ${taps[30]} taps`)
  assert.ok(taps[59] <= 65, `the longest takes ${taps[59]}`)
})

test('new films first; then films come back, but never the same question twice', () => {
  const { has, worth } = fan(7, 0.8)
  const asked = new Set()
  let returned = 0
  playOut(start(films), has, worth, (game) => {
    const key = [...game.pair].sort().join()
    assert.ok(!asked.has(key), 'asked once')
    asked.add(key)
    if (game.phase === 'meet') assert.ok(game.pair.every((id) => !game.seen.includes(id)), 'both are new')
    else returned++
  })
  assert.ok(returned > 10)
})

test('places fill in as they become certain, and never change after that', () => {
  const { has, worth } = fan(3, 0.6)
  let before = new Map()
  const { game } = playOut(start(films), has, worth, (g) => {
    const now = settled(g)
    for (const [place, id] of before) assert.equal(now.get(place), id)
    before = now
  })
  assert.deepEqual([...settled(game).values()], [...game.top])
  for (const [place, id] of before) assert.equal(game.top[place - 1], id)
})

test('someone who has seen a handful gets a shorter list; someone who has seen nothing isn’t stuck', () => {
  const four = new Set([2, 8, 57, 85])
  const { game } = playOut(start(films), (id) => four.has(id), (id) => id)
  assert.deepEqual(plain(game.top), [85, 57, 8, 2])
  const none = playOut(start(films), () => false, () => 0)
  assert.deepEqual(plain(none.game.top), [])
  assert.equal(hasMore(none.game, films), false)
})

test('films from a cinema nobody here watches stop coming up', () => {
  const { game } = playOut(start(films), (id) => films.find((f) => f.id === id).cinema === 'malayalam', (id) => id)
  const first = game.shown.slice(0, 26).map((id) => films.find((f) => f.id === id).cinema)
  assert.ok(first.filter((c) => c === 'malayalam').length >= 8, first.join())
})

test('"that’s all I’ve seen" ranks what there is, and "more films" carries on from the finished list', () => {
  const { worth } = fan(5, 1)
  let game = start(films)
  assert.equal(play(game, { type: 'enough' }, films), game, 'not before there is anything to rank')
  for (let i = 0; i < 3; i++) game = play(game, pick(worth(game.pair[0]) > worth(game.pair[1]) ? game.pair[0] : game.pair[1]), films)
  game = playOut(play(game, { type: 'enough' }, films), () => true, worth).game
  assert.equal(game.top.length, 6)
  const more = playOut(play(game, { type: 'more' }, films), () => true, worth).game
  assert.equal(more.seen.length, 14)
  assert.deepEqual(plain(more.top), plain([...more.seen].sort((a, b) => worth(b) - worth(a)).slice(0, 10)))
})

test('a film we missed plays its way in, in four or five taps', () => {
  const { has, worth } = fan(9, 0.8)
  const { game } = playOut(start(films), has, worth)
  const better = game.top.slice(0, 3)
  const added = play(game, { type: 'add', id: -1 }, films)
  assert.equal(added.phase, 'rank')
  const { game: done, taps } = playOut(added, () => true, (id) => (id === -1 ? worth(better[2]) - 1e-9 : worth(id)))
  assert.deepEqual(plain(done.top), plain([...better, -1, ...game.top.slice(3, 9)]))
  assert.ok(taps <= 5, `${taps} taps`)
  assert.equal(play(done, { type: 'add', id: -1 }, films), done, 'not twice')
})

test('second thoughts: a film can move up a place, and the change holds when more films come in', () => {
  const { has, worth } = fan(11, 0.8)
  const { game } = playOut(start(films), has, worth)
  const moved = play(game, { type: 'up', at: 4 }, films)
  assert.deepEqual([moved.top[3], moved.top[4]], [game.top[4], game.top[3]])
  assert.equal(play(game, { type: 'up', at: 0 }, films), game)
  // The new film is worse than everything: the order above it must stay as the player left it.
  const { game: after } = playOut(play(moved, { type: 'add', id: -1 }, films), () => true, (id) => (id === -1 ? -1 : 0))
  assert.deepEqual(plain(after.top), plain(moved.top))
})

test('a tap on a film that has already left does nothing', () => {
  const game = start(films)
  assert.equal(play(game, pick(9999), films), game)
  assert.equal(play(game, { type: 'unseen', ids: [9999] }, films), game)
  const { has, worth } = fan(2, 0.9)
  const { game: done } = playOut(game, has, worth)
  assert.equal(play(done, pick(done.top[0]), films), done)
})

test('a friend’s ten are met first', () => {
  const theirs = [96, 95, 94, 83, 68, 1, 2, 3, 4, 5]
  const { game } = playOut(start(films, theirs), () => true, (id) => id)
  assert.deepEqual([...game.shown.slice(0, 10)].sort(), [...theirs].sort())
})

test('a link carries the list and the name, and nothing else', () => {
  const top = [57, 2, 48, 1, 96, 35, 36, 37, 10, 11]
  const code = encodeList(top, 'Amal')
  assert.match(code, /^a[0-9a-z]{20}\.Amal$/)
  assert.deepEqual(plain(decodeList(code, films)), { top, name: 'Amal' })
  assert.deepEqual(plain(decodeList(encodeList([-1, ...top.slice(0, 3)], 'അമൽ'), films)), { top: top.slice(0, 3), name: 'അമൽ' })
  assert.equal(cleanName('  <b>win ₹500 now: bit.ly/x</b> '), 'bwin now bit.l')
  for (const bad of ['', 'a', 'a0', 'a01', 'a0101', 'azzzz', 'b0102', code.slice(0, 8), `a${'01020304050607080910110b'}`, 'a0102%']) assert.equal(decodeList(bad, films), null, bad)
  assert.equal(decodeList('a0102.%E0%A4', films).top.length, 2)
})

test('the match: same list 100, nothing in common 0, films not seen don’t count against anyone', () => {
  const a = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  assert.equal(compareLists(a, a, a).percent, 100)
  const other = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
  assert.equal(compareLists(a, other, [...a, ...other]).percent, 0)
  assert.equal(compareLists(a, other, other).percent, null)
  assert.equal(compareLists(a, [1, 2, 3], [1, 2, 3]).percent, 100)
  const flipped = compareLists(a, [...a].reverse(), a).percent
  assert.ok(flipped > 40 && flipped < 85, `same films, opposite order: ${flipped}`)
  const some = compareLists(a, [2, 1, 11, 12], [1, 2, 3, 11, 12])
  assert.deepEqual(plain(some.both), [{ id: 1, mine: 2, theirs: 1 }, { id: 2, mine: 1, theirs: 2 }])
  assert.equal(some.snubbed, 3)
  assert.deepEqual(plain(some.unseen), [4, 5, 6, 7, 8, 9, 10])
})

test('a game survives a reload, unless it belongs to another link or no longer makes sense', () => {
  let game = start(films)
  game = play(game, pick(game.pair[0]), films)
  keepGame({ game, own: [], name: 'Amal', code: '' })
  assert.deepEqual(plain(keptGame(films, '').game), plain(game))
  assert.equal(keptGame(films, 'a0102'), null)
  assert.equal(keptGame(films.slice(20), ''), null)
  box.set('twotickets_top10_2026', '{"game":')
  assert.equal(keptGame(films, ''), null)
})
