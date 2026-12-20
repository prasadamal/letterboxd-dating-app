import test from 'node:test'
import assert from 'node:assert/strict'
import { compareHighlights } from '../lib/compareHighlights.js'

const person = (o) => ({ love: new Set(o.love || []), hate: new Set(o.hate || []), meh: new Set(o.meh || []), skip: new Set(o.skip || []) })

test('leads with one both loved, one split, and one neither has seen', () => {
  const odds = new Map([[1, { pLove: 0.95 }], [2, { pLove: 0.4 }], [5, { pLove: 0.8 }], [6, { pLove: 0.3 }]])
  const out = compareHighlights(person({ love: [1, 2, 3], skip: [5, 6] }), person({ love: [1, 2], hate: [3], skip: [5, 6] }), odds)
  assert.deepEqual(out.bothLoved, { id: 2, mine: 'love', theirs: 'love' }, 'the less obvious shared love')
  assert.deepEqual(out.split, { id: 3, mine: 'love', theirs: 'hate' })
  assert.deepEqual(out.nextWatch, { id: 5, mine: 'skip', theirs: 'skip', forWhom: 'both' }, 'the best loved of the unseen')
})

test('next watch falls back to a film one loved and the other has not seen', () => {
  const out = compareHighlights(person({ love: [1], skip: [9] }), person({ love: [1, 9] }))
  assert.deepEqual(out.nextWatch, { id: 9, mine: 'skip', theirs: 'love', forWhom: 'you' })
  const back = compareHighlights(person({ love: [1, 7] }), person({ love: [1] }))
  assert.deepEqual(back.nextWatch, { id: 7, mine: 'love', theirs: null, forWhom: 'them' })
})

test('empty categories stay null', () => {
  const out = compareHighlights(person({ hate: [1], meh: [2] }), person({ hate: [1], meh: [2] }))
  assert.equal(out.bothLoved, null)
  assert.equal(out.split, null)
  assert.equal(out.nextWatch, null)
  assert.deepEqual(compareHighlights(null, null), { bothLoved: null, split: null, nextWatch: null })
})

test('so-so against loved is a split only when there is no real clash', () => {
  const out = compareHighlights(person({ love: [1], meh: [2] }), person({ hate: [3], love: [2], meh: [1] }))
  assert.deepEqual(out.split, { id: 1, mine: 'love', theirs: 'meh' })
})
