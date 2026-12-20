const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/threeCompare.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { compareThree } = exports_

const films = [{ id: 1, title: 'Before Sunrise' }, { id: 2, title: 'Parasite' }, { id: 3, title: 'RRR' }]

test('one both loved, one they split on, and a next watch', () => {
  const out = compareThree(films, { 1: 'love', 2: 'love', 3: 'skip' }, { 1: 'love', 2: 'hate', 3: 'love' })
  assert.equal(out.bothLoved.title, 'Before Sunrise')
  assert.equal(out.split.title, 'Parasite')
  assert.deepEqual(JSON.parse(JSON.stringify(out.nextWatch)), { film: { id: 3, title: 'RRR' }, forWhom: 'a' })
  assert.equal(out.rows.length, 3)
})

test('a category with no film stays empty instead of being invented', () => {
  const out = compareThree(films, { 1: 'hate', 2: 'meh', 3: 'hate' }, { 1: 'hate', 2: 'meh', 3: 'hate' })
  assert.equal(out.bothLoved, null)
  assert.equal(out.split, null)
  assert.equal(out.nextWatch, null)
})

test('neither has seen it beats a one-sided pick; so-so vs loved counts as a split only without a real clash', () => {
  const out = compareThree(films, { 1: 'skip', 2: 'meh', 3: 'love' }, { 1: 'skip', 2: 'love', 3: 'skip' })
  assert.equal(out.nextWatch.forWhom, 'both')
  assert.equal(out.nextWatch.film.title, 'Before Sunrise')
  assert.equal(out.split.title, 'Parasite')
})

test('films without both answers are left out', () => {
  const out = compareThree(films, { 1: 'love' }, { 1: 'love', 2: 'hate' })
  assert.equal(out.rows.length, 1)
})
