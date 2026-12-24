import test from 'node:test'
import assert from 'node:assert/strict'
import { answerOf, compareHighlights } from '../lib/compareHighlights.js'

const person = (o) => ({
  love: new Set(o.love || []),
  hate: new Set(o.hate || []),
  meh: new Set(o.meh || []),
  skip: new Set(o.skip || []),
  stars: new Map(o.stars || []),
  // Arrays, as getRatingsForUsers gives them; missing for someone who picked nothing.
  ...(o.top ? { top: o.top } : {}),
  ...(o.bottom ? { bottom: o.bottom } : {})
})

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

test('a film someone picked counts as their answer: never "next watch" for them, and a shared love', () => {
  // The reader picked 1 as one they love most and 2 as one they can't stand, and rated neither.
  const reader = person({ top: [1], bottom: [2], love: [4] })
  const friend = person({ love: [1, 2, 3] })
  const out = compareHighlights(reader, friend)
  assert.deepEqual(out.bothLoved, { id: 1, mine: 'love', theirs: 'love' })
  assert.deepEqual(out.split, { id: 2, mine: 'hate', theirs: 'love' })
  assert.deepEqual(out.nextWatch, { id: 3, mine: null, theirs: 'love', forWhom: 'you' }, 'not 1 or 2, which the reader knows well')
  // A friend's own pick is a good film to suggest.
  assert.deepEqual(compareHighlights(person({}), person({ top: [9] })).nextWatch, { id: 9, mine: null, theirs: 'love', forWhom: 'you' })
})

test('a film with stars in the diary is not suggested to the person who wrote them', () => {
  const out = compareHighlights(person({ stars: [[5, 6]], skip: [6] }), person({ love: [5, 6] }))
  assert.deepEqual(out.nextWatch, { id: 6, mine: 'skip', theirs: 'love', forWhom: 'you' })
  // "Haven't seen" from before, stars since: seen by now.
  assert.equal(compareHighlights(person({ skip: [7], stars: [[7, 9]] }), person({ skip: [7] })).nextWatch, null)
})

test('an answer given later outweighs a pick, a pick outweighs "haven\'t seen"', () => {
  assert.equal(answerOf(person({ top: [1], hate: [1] }), 1), 'hate')
  assert.equal(answerOf(person({ top: [1], skip: [1] }), 1), 'love')
  assert.equal(answerOf(person({ bottom: [1], skip: [1] }), 1), 'hate')
  assert.equal(answerOf(person({}), 1), null)
  assert.equal(answerOf(null, 1), null)
})
