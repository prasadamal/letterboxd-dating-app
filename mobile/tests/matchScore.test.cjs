const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/matchScore.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const plain = (v) => JSON.parse(JSON.stringify(v))
const { scoreKnown, crowdLine, MIN_CROWD_VOTES } = exports_

test('nothing to go on: no match % (the 50% is only a starting point)', () => {
  assert.equal(scoreKnown({ scored: false }), false)
  assert.equal(scoreKnown({ scored: true }), true)
})

test('older servers that do not say keep showing their score', () => {
  assert.equal(scoreKnown({}), true)
  assert.equal(scoreKnown({ scored: null }), true)
  assert.equal(scoreKnown(null), true)
})

test('a film with one or two ratings never reads as 100% or 0% liked', () => {
  assert.equal(MIN_CROWD_VOTES, 5)
  assert.deepEqual(plain(crowdLine(1, 100)), { kind: 'few', votes: 1 })
  assert.deepEqual(plain(crowdLine(4, 0)), { kind: 'few', votes: 4 })
  assert.deepEqual(plain(crowdLine(5, 80)), { kind: 'percent', percent: 80 })
  assert.deepEqual(plain(crowdLine(40, null)), { kind: 'few', votes: 40 })
})

test('no ratings yet, or no crowd data at all', () => {
  assert.deepEqual(plain(crowdLine(0, null)), { kind: 'none' })
  assert.equal(crowdLine(undefined, undefined), null)
  assert.equal(crowdLine(null, 50), null)
})
