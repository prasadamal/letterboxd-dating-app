const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

// The search with its own clock: `tick` moves time on and lets answers arrive.
function load() {
  const mod = {}
  const timers = []
  let now = 0
  const setTimeout = (run, ms) => (timers.push({ run, at: now + ms }), timers.at(-1))
  const clearTimeout = (t) => t && timers.splice(timers.indexOf(t) >>> 0, 1)
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/filmSearch.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: mod, setTimeout, clearTimeout, encodeURIComponent, Set })
  const tick = async (ms) => {
    now += ms
    for (const t of timers.filter((t) => t.at <= now)) timers.splice(timers.indexOf(t), 1), t.run()
    await new Promise((r) => setImmediate(r))
  }
  return { ...mod, tick }
}
const plain = (value) => JSON.parse(JSON.stringify(value))
const film = (id, more) => ({ id, title: `Film ${id}`, ...more })

test('one letter asks nothing; a search waits for a pause in typing', async () => {
  const { searchFilms, tick } = load()
  const paths = []
  const fetcher = async (path) => (paths.push(path), { films: [] })
  searchFilms(fetcher, ' a ', () => {}, () => {})
  await tick(1000)
  assert.deepEqual(paths, [])
  const stop = searchFilms(fetcher, 'munna', () => {}, () => {})
  await tick(200)
  stop()
  searchFilms(fetcher, ' munna bhai ', () => {}, () => {})
  await tick(300)
  assert.deepEqual(paths, ['/movies/search?q=munna%20bhai'])
})

test('while the server is still looking it is asked twice more, and no longer', async () => {
  const { searchFilms, tick } = load()
  const answers = []
  let asked = 0
  searchFilms(async () => ({ films: [film(++asked)], more: true }), 'thugs', (a) => answers.push(plain(a)), assert.fail)
  await tick(300)
  await tick(2500)
  await tick(5000)
  await tick(60_000)
  assert.deepEqual(answers.map((a) => [a.films[0].id, a.looking]), [[1, true], [2, true], [3, false]])
})

test('an older server, which sends no `more`, is asked once', async () => {
  const { searchFilms, tick } = load()
  const answers = []
  searchFilms(async () => ({ films: [film(1)] }), 'thugs', (a) => answers.push(a.looking), assert.fail)
  await tick(300)
  await tick(60_000)
  assert.deepEqual(answers, [false])
})

test('nothing arrives after typing on, not even a late answer', async () => {
  const { searchFilms, tick } = load()
  let answer
  const stop = searchFilms(() => new Promise((resolve) => (answer = resolve)), 'thug', assert.fail, assert.fail)
  await tick(300)
  stop()
  answer({ films: [film(1)], more: true })
  await tick(5000)
})

test('a failed first look is an error; a failed second look keeps the films on screen', async () => {
  const { searchFilms, tick } = load()
  const errors = []
  searchFilms(async () => { throw new Error('offline') }, 'thugs', assert.fail, (e) => errors.push(e.message))
  await tick(300)
  assert.deepEqual(errors, ['offline'])

  const answers = []
  let asked = 0
  searchFilms(async () => { if (asked++) throw new Error('offline'); return { films: [film(1)], more: true } }, 'thugs', (a) => answers.push(plain(a)), assert.fail)
  await tick(300)
  await tick(2500)
  assert.deepEqual(answers.map((a) => [a.films.length, a.looking]), [[1, true], [1, false]])
})

test('films found since go under the ones on screen, which keep their place and rating', () => {
  const { mergeAnswers } = load()
  assert.deepEqual(plain(mergeAnswers([film(2, { myRating: 'love' }), film(1)], [film(3), film(2, { myRating: null }), film(1)])), plain([film(2, { myRating: 'love' }), film(1), film(3)]))
  assert.deepEqual(plain(mergeAnswers([], [film(3)])), plain([film(3)]))
})
