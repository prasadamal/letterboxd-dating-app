const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/deckPositions.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { createPositionStore } = exports_

// A stand-in for Animated.ValueXY: just where the card is.
const makePos = () => ({ x: 0, y: 0 })

// Simulates the deck: swipe the top film off, then the next one renders before the swiped card unmounts.
test('a swiped card keeps its off-screen position while the next card starts at rest', () => {
  const store = createPositionStore(makePos)
  let queue = [{ id: 1 }, { id: 2 }, { id: 3 }]
  const first = store.get(queue[0].id)
  Object.assign(first, { x: 500, y: 40 }) // flown off to the right
  queue = queue.filter((m) => m.id !== 1)
  // The bug: one shared position was reset to 0 here, so film 1 flashed back in the centre.
  assert.deepEqual({ ...first }, { x: 500, y: 40 }, 'the card that left is never put back in the centre')
  const next = store.get(queue[0].id)
  assert.notEqual(next, first, 'the next film has its own position')
  assert.deepEqual({ ...next }, { x: 0, y: 0 })
})

test('a film that comes back (failed save or Undo) starts at rest', () => {
  const store = createPositionStore(makePos)
  Object.assign(store.get(1), { x: -500, y: 40 })
  store.keepOnly([2, 3]) // film 1 left the deck
  assert.equal(store.has(1), false)
  assert.deepEqual({ ...store.get(1) }, { x: 0, y: 0 })
})

test('positions of films still in the deck are kept', () => {
  const store = createPositionStore(makePos)
  const two = store.get(2)
  two.x = 30 // mid-drag
  store.keepOnly([2, 3])
  assert.equal(store.get(2), two)
})
