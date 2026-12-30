const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const mod = {}
const source = fs.readFileSync('lib/vanish.ts', 'utf8').replace(/^import .*$/m, 'const secureStorage = {}')
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: mod, Set })
const { freshOnes, noPicks, picksReducer } = mod

const plain = (value) => JSON.parse(JSON.stringify(value))
const f = (id) => ({ id, myRating: null })
const films = (...ids) => ids.map(f)
const ids = (list) => plain(list.map((film) => film.id))
/** Explore after these events, from an empty start. */
const after = (...events) => events.reduce((state, event) => picksReducer(state, event), noPicks())
const loaded = { type: 'loaded', films: films(1, 2, 3) }
const spare = (...more) => ({ type: 'refilled', films: films(...more) })
const rated = (id, rating = 'love', leaves = true) => ({ type: 'rated', id, rating, leaves })
const left = (id) => ({ type: 'left', id })
const back = (id, place, rating = null) => ({ type: 'back', film: f(id), place, rating })

test('a refill adds only films that are not in the list or already waiting, once each', () => {
  assert.deepEqual(ids(freshOnes(films(1, 2, 3, 4, 4), films(1), films(3))), [2, 4])
  assert.equal(freshOnes([], films(1)).length, 0)
  assert.deepEqual(ids(after(loaded, spare(3, 4), spare(4, 5)).spare), [4, 5])
})

test('a rated pick fades, then leaves, and one waiting film joins at the bottom', () => {
  const fading = after(loaded, spare(4, 5), rated(2))
  assert.deepEqual([ids(fading.list), plain(fading.leaving), fading.list[1].myRating], [[1, 2, 3], [2], 'love'])
  const gone = after(loaded, spare(4, 5), rated(2), left(2))
  assert.deepEqual([ids(gone.list), ids(gone.spare), plain(gone.leaving)], [[1, 3, 4], [5], []])
  // With none waiting the list just gets shorter.
  assert.deepEqual(ids(after(loaded, rated(2), left(2)).list), [1, 3])
})

test('Undo while the film is still fading keeps it, and Undo later puts it back where it was', () => {
  const quick = after(loaded, spare(4), rated(2), back(2, 1), left(2))
  assert.deepEqual([ids(quick.list), ids(quick.spare), quick.list[1].myRating], [[1, 2, 3], [4], null])
  assert.deepEqual(ids(after(loaded, spare(4), rated(2), left(2), back(2, 1)).list), [1, 2, 3, 4])
})

test('an answer still on its way: the film does not come back with the next films', () => {
  assert.deepEqual(ids(after(loaded, rated(2), left(2), spare(2, 4)).spare), [4])
  assert.deepEqual(ids(after(loaded, rated(2), { type: 'loaded', films: films(2, 5, 6) }).list), [5, 6])
  // Undone, it may.
  assert.deepEqual(ids(after(loaded, rated(2), back(2, 1), { type: 'loaded', films: films(2, 5, 6) }).list), [2, 5, 6])
})

test('new films while one was fading: nothing is taken from them, and an answer that failed adds nothing to them', () => {
  const other = after(loaded, rated(2), { type: 'loaded', films: films(7, 8) }, spare(9), left(2))
  assert.deepEqual([ids(other.list), ids(other.spare)], [[7, 8], [9]])
  const failed = after(loaded, rated(2), { type: 'loaded', films: films(7, 8) }, back(2, -1))
  assert.deepEqual([ids(failed.list), plain(failed.answered)], [[7, 8], []])
})

test('with Vanish off the film stays, and a changed answer can be undone to the one before', () => {
  const stays = after(loaded, rated(2, 'love', false), rated(2, 'hate', false))
  assert.deepEqual([ids(stays.list), stays.list[1].myRating, plain(stays.answered)], [[1, 2, 3], 'hate', [2]])
  assert.equal(picksReducer(stays, back(2, 1, 'love')).list[1].myRating, 'love')
})
