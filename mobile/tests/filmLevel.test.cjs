const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const lib = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/filmLevel.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: lib })

const regular = { number: 2, key: 'regular', name: 'Regular', emoji: '🍿', finish: null, count: 37, from: 25, next: { name: 'Front Row', emoji: '🎟️', at: 50, left: 13, gives: 'your rarest favourite and a silver card' } }
const answered = (...ratings) => ratings.map((myRating, id) => ({ id, myRating }))

test('the way to the next level, in percent and in words', () => {
  assert.equal(lib.levelProgress(regular), 48)
  assert.equal(lib.levelProgress({ ...regular, count: 25 }), 0)
  assert.equal(lib.levelProgress({ ...regular, next: null }), 100)
  assert.equal(lib.nextStep(regular), '13 more films to Front Row')
  assert.equal(lib.nextStep({ ...regular, next: { ...regular.next, left: 1 } }), '1 more film to Front Row')
  assert.equal(lib.films(1), '1 film')
})

test('a level is new on the day its last film was rated, and only then', () => {
  const today = answered('love', 'hate', 'meh', 'skip', 'skip', null)
  assert.equal(lib.reachedToday({ ...regular, count: 27 }, today), true, '24 before today')
  assert.equal(lib.reachedToday({ ...regular, count: 28 }, today), false, '25 before today')
  assert.equal(lib.reachedToday({ ...regular, number: 1, from: 0, count: 2 }, today), false, 'nobody is told about the first level')
})

test('only the looks this version knows are drawn', () => {
  assert.equal(lib.finishOf('gold').length, 3)
  assert.equal(lib.finishOf('diamond'), null)
  assert.equal(lib.finishOf('toString'), null)
  assert.equal(lib.finishOf(null), null)
  assert.equal(lib.finishOf(undefined), null)
})
