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
  vm.runInNewContext(code, { exports: exports_, require: (p) => (p === '../api' ? {} : load(p === './box' ? 'box.web' : p.replace('./', ''))), globalThis: { localStorage: storage } })
  return exports_
}
const box = new Map()
const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) }
const plain = (value) => JSON.parse(JSON.stringify(value))
const { FILMS_2026: films } = load('films2026')
const { start, play, settled, hasMore, tapsLeft, PAGE, INDIAN_ABROAD } = load('game')
const { isAbroad } = load('abroad')
const { encodeList, decodeList, compareLists, cleanName } = load('link')
const { keepGame, keptGame } = load('keep')

// The same numbers every run.
function dice(seed) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
}
const pick = (id) => ({ type: 'pick', id })

/** Lays out films until `enough` of them are on the page, and taps the ones this fan chooses. */
function choose(game, has, enough = PAGE) {
  while (game.shown.length < enough && hasMore(game, films)) game = play(game, { type: 'twenty' }, films)
  for (const id of game.shown) if (has(id)) game = play(game, { type: 'choose', id }, films)
  return game
}

/** Answers until the list is done: `worth(id)` is how much this fan liked a film. */
function playOut(game, worth, check = () => {}) {
  let taps = 0
  if (game.phase === 'choose') game = play(game, { type: 'go' }, films)
  while (game.phase !== 'done') {
    assert.equal(game.phase, 'rank')
    const [a, b] = game.pair
    assert.notEqual(a, b)
    check(game)
    const next = play(game, pick(worth(a) > worth(b) ? a : b), films)
    assert.notEqual(next, game, 'every tap moves the game on')
    game = next
    taps++
    assert.ok(taps < 250, 'the game ends')
  }
  return { game, taps }
}
const order = (ids, worth) => [...ids].sort((a, b) => worth(b) - worth(a)).slice(0, 10)
const cinema = (id) => films.find((f) => f.id === id).cinema

function fan(seed) {
  const roll = dice(seed)
  const liked = new Map(films.map((f) => [f.id, roll()]))
  return (id) => liked.get(id)
}

test('film ids are unique, fit in a link, and every film has what a ticket shows', () => {
  assert.equal(new Set(films.map((f) => f.id)).size, films.length)
  assert.equal(new Set(films.map((f) => f.title)).size, films.length)
  for (const f of films) assert.ok(f.id > 0 && f.id < 36 * 36 && f.title && f.language && f.fame > 0 && f.fame <= 100, f.title)
})

test('the first page: twenty films in no order, one from every cinema at least, and not the same way each time', () => {
  const { shown } = start(films, [], 7)
  assert.equal(new Set(shown).size, PAGE)
  assert.equal(new Set(shown.map(cinema)).size, new Set(films.map((f) => f.cinema)).size)
  assert.ok(shown.includes(films.find((f) => f.short === 'Cliff Booth').id))
  assert.ok(shown.includes(films.find((f) => f.title === 'Irandu Vaanam').id), 'the hit of the last week')
  const other = start(films, [], 8).shown
  assert.notDeepEqual(plain(other), plain(shown))
  assert.deepEqual([...other].sort(), [...shown].sort())
})

test('twenty more lean towards the cinemas they chose from, and run out without repeating', () => {
  let game = choose(start(films), (id) => cinema(id) === 'malayalam')
  game = play(game, { type: 'twenty' }, films)
  const before = films.filter((f) => f.cinema === 'malayalam').length / films.length
  const now = game.shown.slice(PAGE).filter((id) => cinema(id) === 'malayalam').length / PAGE
  assert.ok(now > before * 2, `${now} against ${before}`)
  while (hasMore(game, films)) game = play(game, { type: 'twenty' }, films)
  assert.equal(new Set(game.shown).size, films.length)
  assert.equal(game.shown.length, films.length)
  assert.equal(play(game, { type: 'twenty' }, films), game)
})

const indian = (id) => ['hindi', 'malayalam', 'tamil', 'telugu', 'kannada'].includes(cinema(id))

test('outside India the first page is mostly from the rest of the world, with a few Indian films still there', () => {
  const home = start(films, [], 7).shown
  const { shown } = start(films, [], 7, true)
  assert.equal(new Set(shown).size, PAGE)
  assert.equal(shown.filter(indian).length, INDIAN_ABROAD)
  assert.ok(home.filter(indian).length > INDIAN_ABROAD, 'India keeps its own page')
  for (const kind of ['hollywood', 'horror', 'family', 'east-asia', 'festival']) assert.ok(shown.some((id) => cinema(id) === kind), kind)
  // Each from another cinema, so that everyone from India finds a way to theirs.
  assert.equal(new Set(shown.filter(indian).map(cinema)).size, INDIAN_ABROAD)
  // A friend's own films all stay, whatever they are.
  const theirs = films.filter((f) => indian(f.id)).slice(0, 10).map((f) => f.id)
  const withFriend = start(films, theirs, 3, true).shown
  assert.equal(withFriend.length, PAGE)
  assert.ok(theirs.every((id) => withFriend.includes(id)))
  assert.ok(withFriend.filter(indian).length <= theirs.length + INDIAN_ABROAD)
})

test('outside India twenty more stay international, until an Indian film is chosen', () => {
  const more = (has) => play(choose(start(films, [], 7, true), has), { type: 'twenty' }, films).shown.slice(PAGE)
  assert.ok(more((id) => !indian(id)).filter(indian).length <= 3)
  const malayalam = (ids) => ids.filter((id) => cinema(id) === 'malayalam').length
  const one = start(films, [], 7, true).shown.find((id) => cinema(id) === 'malayalam')
  assert.ok(one, 'there is a Malayalam film to start from')
  assert.ok(malayalam(more((id) => id === one)) >= 8, `${malayalam(more((id) => id === one))} Malayalam films`)
  let game = start(films, [], 7, true)
  while (hasMore(game, films)) game = play(game, { type: 'twenty' }, films)
  assert.equal(new Set(game.shown).size, films.length)
})

test('abroad means no sign of India on the phone: not its time zone, its region or one of its languages', () => {
  for (const [zone, ...languages] of [['America/New_York', 'en-US'], ['Asia/Tokyo', 'ja-JP'], ['Asia/Dubai', 'ar-AE', 'en'], ['Asia/Jakarta', 'in-ID'], ['UTC', 'en'], ['Europe/London', 'en_GB']]) assert.equal(isAbroad(zone, languages), true, `${zone} ${languages}`)
  for (const [zone, ...languages] of [['Asia/Kolkata', 'en-US'], ['Asia/Calcutta', 'en-GB'], ['Asia/Dubai', 'en-IN'], ['Europe/London', 'en-GB', 'ml'], ['America/Toronto', 'en-CA', 'pa-Guru-IN'], [undefined, 'en-US'], ['', 'ja']]) assert.equal(isAbroad(zone, languages), false, `${zone} ${languages}`)
})

test('ten films take about 22 taps, and the order is exactly the player’s own', () => {
  for (const [count, limit] of [[2, 1], [5, 8], [10, 25], [12, 33], [16, 45]]) {
    const all = []
    let said = 0
    for (let seed = 1; seed <= 40; seed++) {
      const worth = fan(seed)
      const some = new Set(start(films, [], seed).shown.slice(0, count))
      const game = choose(start(films, [], seed), (id) => some.has(id))
      said = tapsLeft(game)
      const { game: done, taps } = playOut(game, worth)
      assert.deepEqual(plain(done.top), plain(order(game.picked, worth)))
      all.push(taps)
    }
    all.sort((a, b) => a - b)
    assert.ok(all[39] <= limit, `${count} films: the longest game takes ${all[39]}`)
    assert.ok(Math.abs(all[20] - said) <= 2, `${count} films: the page says ${said}, half the games take ${all[20]}`)
  }
})

test('films come back, but never the same question twice', () => {
  const asked = new Set()
  playOut(choose(start(films), () => true), fan(7), (game) => {
    const key = [...game.pair].sort().join()
    assert.ok(!asked.has(key), 'asked once')
    asked.add(key)
  })
  assert.ok(asked.size > 20)
})

test('places fill in as they become certain, and never change after that', () => {
  let before = new Map()
  const { game } = playOut(choose(start(films), () => true), fan(3), (g) => {
    const now = settled(g)
    for (const [place, id] of before) assert.equal(now.get(place), id)
    before = now
  })
  assert.deepEqual([...settled(game).values()], [...game.top])
  for (const [place, id] of before) assert.equal(game.top[place - 1], id)
})

test('a second tap takes a film out again, and two films are the least', () => {
  let game = start(films)
  const [a, b] = game.shown
  assert.equal(play(game, { type: 'go' }, films), game)
  game = play(game, { type: 'choose', id: a }, films)
  assert.equal(play(game, { type: 'go' }, films), game)
  game = play(play(game, { type: 'choose', id: b }, films), { type: 'choose', id: a }, films)
  assert.deepEqual(plain(game.picked), [b])
  assert.equal(play(game, { type: 'choose', id: 9999 }, films), game)
})

test('back to the films and on again: nothing answered is asked twice', () => {
  const worth = fan(5)
  const first = playOut(choose(start(films), (id) => id % 2 === 0), worth).game
  const again = play(first, { type: 'films' }, films)
  assert.equal(again.phase, 'choose')
  assert.equal(tapsLeft(again), 0)
  assert.deepEqual(plain(playOut(again, worth)), { game: { ...plain(first), answers: plain(again.answers) }, taps: 0 })
  // Take the second film out and put a new one in: only the new one has anything to answer for.
  const extra = again.shown.find((id) => !again.picked.includes(id))
  const changed = play(play(again, { type: 'choose', id: first.top[1] }, films), { type: 'choose', id: extra }, films)
  const { game, taps } = playOut(changed, worth)
  assert.deepEqual(plain(game.top), plain(order(changed.picked, worth)))
  assert.ok(taps <= 4, `${taps} taps`)
  // Halfway through works too.
  let half = play(choose(start(films), () => true), { type: 'go' }, films)
  for (let i = 0; i < 9; i++) half = play(half, pick(worth(half.pair[0]) > worth(half.pair[1]) ? half.pair[0] : half.pair[1]), films)
  const gone = half.answers[0][1]
  const less = play(play(half, { type: 'films' }, films), { type: 'choose', id: gone }, films)
  assert.deepEqual(plain(playOut(less, worth).game.top), plain(order(less.picked, worth)))
})

test('a film we missed joins the page while choosing; after that it plays its way in, in four or five taps', () => {
  const page = play(start(films), { type: 'add', id: -1 }, films)
  assert.deepEqual([page.phase, page.shown.at(-1), page.picked.at(-1)], ['choose', -1, -1])
  const worth = fan(9)
  const { game } = playOut(choose(start(films), () => true), worth)
  const better = game.top.slice(0, 3)
  const added = play(game, { type: 'add', id: -1 }, films)
  assert.equal(added.phase, 'rank')
  const { game: done, taps } = playOut(added, (id) => (id === -1 ? worth(better[2]) - 1e-9 : worth(id)))
  assert.deepEqual(plain(done.top), plain([...better, -1, ...game.top.slice(3, 9)]))
  assert.ok(taps <= 5, `${taps} taps`)
  assert.equal(play(done, { type: 'add', id: -1 }, films), done, 'not twice')
})

test('second thoughts: a film can move up a place, and the change holds when more films come in', () => {
  const { game } = playOut(choose(start(films), () => true), fan(11))
  const moved = play(game, { type: 'up', at: 4 }, films)
  assert.deepEqual([moved.top[3], moved.top[4]], [game.top[4], game.top[3]])
  assert.equal(play(game, { type: 'up', at: 0 }, films), game)
  // The new film is worse than everything: the order above it must stay as the player left it.
  const { game: after } = playOut(play(moved, { type: 'add', id: -1 }, films), (id) => (id === -1 ? -1 : 0))
  assert.deepEqual(plain(after.top), plain(moved.top))
})

test('a tap on a film that has already left does nothing', () => {
  const game = play(choose(start(films), () => true), { type: 'go' }, films)
  assert.equal(play(game, pick(9999), films), game)
  const { game: done } = playOut(game, fan(2))
  assert.equal(play(done, pick(done.top[0]), films), done)
})

test('a friend’s ten lie among the first twenty, and not all together', () => {
  const theirs = [96, 95, 94, 83, 68, 1, 2, 3, 4, 5]
  const { shown } = start(films, theirs, 3)
  assert.equal(shown.length, PAGE)
  assert.ok(theirs.every((id) => shown.includes(id)))
  assert.ok(shown.slice(0, 10).some((id) => !theirs.includes(id)))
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

test('the match: same list 100, nothing in common 0, and the friend’s best film that’s missing', () => {
  const a = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  assert.equal(compareLists(a, a).percent, 100)
  assert.equal(compareLists(a, a).missing, null)
  assert.equal(compareLists(a, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]).percent, 0)
  const flipped = compareLists(a, [...a].reverse()).percent
  assert.ok(flipped > 40 && flipped < 85, `same films, opposite order: ${flipped}`)
  const some = compareLists(a, [2, 1, 11, 12])
  assert.deepEqual(plain(some.both), [{ id: 1, mine: 2, theirs: 1 }, { id: 2, mine: 1, theirs: 2 }])
  assert.equal(some.missing, 3)
})

test('a game survives a reload, unless it belongs to another link or no longer makes sense', () => {
  let game = play(choose(start(films), () => true), { type: 'go' }, films)
  game = play(game, pick(game.pair[0]), films)
  keepGame({ game, own: [], name: 'Amal', code: '' })
  assert.deepEqual(plain(keptGame(films, '').game), plain(game))
  assert.equal(keptGame(films, 'a0102'), null)
  assert.equal(keptGame(films.slice(20), ''), null)
  box.set('twotickets_top10_2026', JSON.stringify({ code: '', own: [], game: { phase: 'choose' } }))
  assert.equal(keptGame(films, ''), null)
  box.set('twotickets_top10_2026', '{"game":')
  assert.equal(keptGame(films, ''), null)
})

// The phone's version of the place where the game lies, on a make-believe disk.
const phone = (disk, broken = false) => {
  const run = (name, needs) => {
    const exports_ = {}
    const code = ts.transpileModule(fs.readFileSync(`lib/topTen/${name}.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    vm.runInNewContext(code, { exports: exports_, require: (p) => needs[p], globalThis: {} })
    return exports_
  }
  class File {
    constructor(folder, name) { this.path = `${folder}/${name}` }
    get exists() { return disk.has(this.path) }
    textSync() { return disk.get(this.path) }
    write(text) { if (broken) throw new Error('no space left'); disk.set(this.path, text) }
    delete() { disk.delete(this.path) }
  }
  return run('keep', { './box': run('box', { 'expo-file-system': { File, Paths: { document: 'documents' } } }) })
}

test('in the phone app the game is still there after Android closed the app, until logging out', () => {
  const disk = new Map()
  const app = phone(disk)
  assert.equal(app.keptGame(films, ''), null)
  const game = play(choose(start(films), () => true), { type: 'go' }, films)
  app.keepGame({ game, own: [], name: 'Amal', code: '' })
  const reopened = phone(disk)
  assert.deepEqual(plain(reopened.keptGame(films, '').game), plain(game))
  assert.equal(reopened.keptGame(films, 'a0102'), null)
  reopened.forgetGame()
  assert.equal(disk.size, 0, 'the file is gone')
  assert.equal(reopened.keptGame(films, ''), null)
  assert.equal(phone(disk).keptGame(films, ''), null)
})

test('a phone that can’t write, and a browser without storage, keep the game while the app is open', () => {
  const game = play(choose(start(films), () => true), { type: 'go' }, films)
  const browser = {}
  const code = ts.transpileModule(fs.readFileSync('lib/topTen/keep.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  vm.runInNewContext(code, { exports: browser, require: () => ({ box: () => { throw new Error('storage is blocked') } }) })
  for (const app of [phone(new Map(), true), browser]) {
    app.keepGame({ game, own: [], name: 'Amal', code: '' })
    assert.deepEqual(plain(app.keptGame(films, '').game), plain(game))
    app.forgetGame()
    assert.equal(app.keptGame(films, ''), null)
  }
})

// A phone measures a line once, with the letters it has then: "the year in films, yours" lost its last word on Android.
test('phones have the game’s letters before the first page is drawn', () => {
  const layout = fs.readFileSync('app/_layout.tsx', 'utf8')
  const fonts = layout.slice(layout.indexOf('useFonts({'), layout.indexOf('SplashScreen.hideAsync'))
  assert.match(fonts, /\.\.\.\(Platform\.OS === 'web' \? \{\} : topTenFonts\)/)
  const lazy = ['app', 'components'].flatMap((dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.tsx')).map((f) => `${dir}/${f}`)).filter((f) => f !== 'app/_layout.tsx' && /useFonts\(/.test(fs.readFileSync(f, 'utf8')))
  for (const file of lazy) assert.match(fs.readFileSync(file, 'utf8'), /useFonts\(topTenFonts\)/, `${file}: load its letters in app/_layout.tsx on phones`)
})

// The third look's number 1 fills the picture: every title on the list has to fit, with nine films under it or with one.
test('the minimal look: every title whole, as big as it can be, on at most three lines', () => {
  const look = {}
  const code = ts.transpileModule(fs.readFileSync('components/topTen/look.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { exports: look, require: () => ({}) })
  for (const title of [...films.map((f) => f.title), 'ലോക: ചാപ്റ്റർ വൺ ചന്ദ്ര', 'Supercalifragilisticexpialidocious', 'Amélie', 'A']) {
    for (const height of [132, 366]) {
      const { size, lines } = look.bigTitle(title, 264, height)
      assert.equal(lines.join(' '), title)
      assert.ok(lines.length <= 3 && lines.length * size * look.PITCH <= height, `${title}: ${lines.length} lines of ${size}`)
      for (const line of lines) assert.ok((look.groteskWidth(line) - look.TIGHT * line.length) * size <= 264, `${title}: ${line} at ${size}`)
      if (films.some((f) => f.title === title)) assert.ok(size >= 28, `${title}: only ${size}`)
    }
    assert.ok(look.groteskWidth(title) * look.quietSize(title, 235, 17) <= 235, title)
  }
  assert.deepEqual(plain(look.bigTitle('Baththa', 264, 132)).lines, ['Baththa'])
  assert.equal(look.bigTitle('DC', 264, 132).size, 66)
})

// "DHURANDHAR:" is wider than eleven average letters: its colon stood alone at the start of the next line.
test('a word of wide letters makes the title smaller, not broken', () => {
  const exports_ = {}
  const code = ts.transpileModule(fs.readFileSync('components/topTen/look.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { exports: exports_, require: () => ({}) })
  // Its real width in Oswald Bold: 6.25 times the size of the letters, with their spacing.
  const size = exports_.ticketSize('DHURANDHAR: THE REVENGE', 180, 66, 32, 13)
  assert.ok(size >= 26 && size * 6.25 <= 183, `${size}`)
  assert.equal(exports_.ticketSize('PEDDI', 180, 66, 32, 13), 32)
  assert.ok(exports_.boardSize('Aadarsha Kutumbam', 204, 21) * 9.75 <= 204)
})
