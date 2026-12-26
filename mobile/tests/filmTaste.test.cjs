const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const read = (file) => fs.readFileSync(file, 'utf8')
const taste = {}
vm.runInNewContext(ts.transpileModule(read('lib/filmTaste.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: taste, encodeURIComponent })
const plain = (value) => JSON.parse(JSON.stringify(value))
const { GENRES, EVERYTHING, toggle, tasteLabel, tastePath } = taste
const LANGUAGES = taste.LANGUAGES.map((l) => l.name)

test('nothing chosen is everything; choosing one leaves "All", and all of them is "All" again', () => {
  assert.deepEqual(plain(EVERYTHING), { languages: [], genres: [] })
  assert.deepEqual(plain(toggle([], 'Tamil', LANGUAGES)), ['Tamil'])
  assert.deepEqual(plain(toggle(['Tamil'], 'Hindi', LANGUAGES)), ['Hindi', 'Tamil'], 'in the order of the screen')
  assert.deepEqual(plain(toggle(['Tamil'], 'Tamil', LANGUAGES)), [])
  assert.deepEqual(plain(toggle(GENRES.slice(1), GENRES[0], GENRES)), [])
})

test('the choice in words, and what the server is asked', () => {
  assert.equal(tasteLabel(EVERYTHING), 'All languages · All genres')
  assert.equal(tasteLabel({ languages: ['Hindi', 'Tamil'], genres: ['Comedy'] }), 'Hindi, Tamil · Comedy')
  assert.equal(tasteLabel({ languages: ['Hindi', 'Tamil', 'Telugu'], genres: [] }), 'Hindi +2 · All genres')
  assert.equal(tastePath(EVERYTHING, 0), '/movies/starter-picks?shuffle=0', 'as the server has always known it')
  assert.equal(tastePath({ languages: ['Hindi', 'Tamil'], genres: ['Sci-Fi'] }, 2), '/movies/starter-picks?shuffle=2&languages=Hindi%2CTamil&genres=Sci-Fi')
})

test('the app and the server know the same languages and genres', () => {
  const server = read('../server/lib/films/starterPicks.js')
  const list = (name) => eval(server.match(new RegExp(`export const ${name} = (\\[[^\\]]+\\])`))[1])
  assert.deepEqual(plain(LANGUAGES), list('TASTE_LANGUAGES'))
  assert.deepEqual(plain(GENRES), list('TASTE_GENRES'))
})
