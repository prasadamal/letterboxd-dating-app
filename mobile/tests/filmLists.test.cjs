const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, modules = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { exports, require: (name) => modules[name] || {} })
  return exports
}
const plain = (value) => JSON.parse(JSON.stringify(value))
const lists = load('lib/filmLists.ts')
const film = (id) => ({ id, title: `Film ${id}` })
const ids = (films) => plain(films.map((one) => one.id))

test('films are added at the end, once each, and no more than the server takes', () => {
  const two = [film(1), film(2)]
  assert.deepEqual(ids(lists.addFilm(two, film(3))), [1, 2, 3])
  assert.equal(lists.addFilm(two, film(2)), two)
  const full = Array.from({ length: lists.LIST_FILMS }, (_, i) => film(i + 1))
  assert.equal(lists.addFilm(full, film(99)), full)
  const server = fs.readFileSync('../server/services/filmListsService.js', 'utf8')
  assert.match(server, new RegExp(`LIST_FILMS = ${lists.LIST_FILMS}\\b`))
  assert.match(server, new RegExp(`LIST_TITLE = ${lists.LIST_TITLE}\\b`))
})

test('a film moves one place at a time and stays where it is at either end', () => {
  const three = [film(1), film(2), film(3)]
  assert.deepEqual(ids(lists.moveFilm(three, 3, -1)), [1, 3, 2])
  assert.deepEqual(ids(lists.moveFilm(three, 1, 1)), [2, 1, 3])
  assert.equal(lists.moveFilm(three, 1, -1), three)
  assert.equal(lists.moveFilm(three, 3, 1), three)
  assert.equal(lists.moveFilm(three, 9, 1), three)
  assert.deepEqual(ids(three), [1, 2, 3], 'the list it was given is left alone')
})

test('the words: whose list, how many films, what came out, and the link in what is shared', () => {
  assert.equal(lists.cardLine({ by: null, count: 6 }), 'You · 6 films')
  assert.equal(lists.cardLine({ by: 'Nila', count: 1 }), 'Nila · 1 film')
  assert.deepEqual(plain(lists.justOutLines([film(1), { ...film(2), justOut: true }])), [{ id: 2, title: 'Film 2 is out', line: 'It’s number 2 on your list.' }])
  const text = lists.listShareText({ title: 'Most awaited', url: 'https://ariyoo.app/twotickets/list/?code=AAAA2222' })
  assert.ok(text.includes('Most awaited') && text.endsWith('/list/?code=AAAA2222'))
})

test('the picture: any number of films fits, as big as it can be', () => {
  const [width, height, gap] = [264, 395, 7]
  for (let count = 1; count <= lists.LIST_FILMS; count += 1) {
    const below = count > 12 ? 13 : 15
    const { columns, poster } = lists.wallOf(count, width, height, gap, below)
    const rows = Math.ceil(count / columns)
    assert.ok(columns * poster + (columns - 1) * gap <= width, `${count}: too wide`)
    assert.ok(rows * (Math.round(poster * 1.5) + below) <= height + rows, `${count}: too high`)
    assert.ok(poster >= 44, `${count}: posters of ${poster} are too small to see`)
  }
})

test('a new list is kept until it is saved, and what can’t be read is not a list', () => {
  const stored = new Map()
  const place = { getItem: (key) => stored.get(key) ?? null, setItem: (key, text) => stored.set(key, text), removeItem: (key) => stored.delete(key) }
  const draft = load('lib/filmListDraft.ts', { './topTen/box': { box: () => place } })
  draft.keepDraft({ title: 'Cried', films: [film(1)] })
  assert.deepEqual(plain(load('lib/filmListDraft.ts', { './topTen/box': { box: () => place } }).keptDraft()), { title: 'Cried', films: [film(1)] })
  draft.keepDraft({ title: '  ', films: [] })
  assert.equal(stored.size, 0, 'an empty one is nothing to keep')
  for (const broken of ['{', '[]', '{"title":1,"films":[]}', '{"title":"x","films":[{"id":"1"}]}', 'null']) {
    stored.set('twotickets_list_draft', broken)
    assert.equal(draft.keptDraft(), null, broken)
  }
  draft.forgetDraft()
  assert.equal(stored.size, 0)
  const nowhere = load('lib/filmListDraft.ts', { './topTen/box': { box: () => { throw new Error('private browsing') } } })
  assert.doesNotThrow(() => { nowhere.keepDraft({ title: 'x', films: [] }); nowhere.forgetDraft() })
  assert.equal(nowhere.keptDraft(), null)
})

test('a list that was just saved is handed to its own page, once', () => {
  const saved = { code: 'NEWW2222', title: 'Rainy Mondays', films: [] }
  lists.handOver(saved)
  assert.equal(lists.takeOver('NEWW2222'), saved)
  assert.equal(lists.takeOver('NEWW2222'), null, 'the next visit asks the server')
  lists.handOver(saved)
  assert.equal(lists.takeOver('MINE2222'), null, 'never under another address')
  assert.equal(lists.takeOver('NEWW2222'), null, 'and not later either')
})

test('done with a page: back to where one came from, or to where it belongs', () => {
  const { leave } = load('lib/leave.ts')
  const went = (canGoBack) => {
    const ways = []
    leave({ canGoBack: () => canGoBack, back: () => ways.push('back'), replace: (to) => ways.push(to) }, '/diary')
    return ways
  }
  assert.deepEqual(went(true), ['back'])
  assert.deepEqual(went(false), ['/diary'])
})
