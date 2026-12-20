import test from 'node:test'
import assert from 'node:assert/strict'
import { THREE_LINK_DAYS, isExpired, threeExpiry, threeShareText, validateThreePick } from '../lib/threeChallenge.js'

const mine = new Map([[1, 'love'], [2, 'hate'], [3, 'meh'], [4, 'skip']])

test('three different films the member has seen, in the order picked', () => {
  assert.deepEqual(validateThreePick([3, '1', 2], mine), { ids: [3, 1, 2], answers: { 3: 'meh', 1: 'love', 2: 'hate' } })
})

test('anything but three different seen films is refused', () => {
  assert.throws(() => validateThreePick([1, 2], mine), /Pick three films/)
  assert.throws(() => validateThreePick([1, 2, 3, 4], mine), /Pick three films/)
  assert.throws(() => validateThreePick('1,2,3', mine), /Pick three films/)
  assert.throws(() => validateThreePick([1, 1, 2], mine), /different/)
  assert.throws(() => validateThreePick([1, 2, 4], mine), /already rated/, 'a not-seen answer is not shared')
  assert.throws(() => validateThreePick([1, 2, 99], mine), /already rated/, 'a film the member never answered')
  assert.throws(() => validateThreePick([1, 2, -3], mine), /Pick three films/)
})

test('the share text names the three films and the link', () => {
  const text = threeShareText(['Before Sunrise', 'Parasite', 'RRR'], 'https://ariyoo.app/twotickets/c/?code=ABCDEFGH')
  assert.match(text, /Before Sunrise · Parasite · RRR/)
  assert.match(text, /no app needed/)
  assert.ok(text.endsWith('https://ariyoo.app/twotickets/c/?code=ABCDEFGH'))
})

test('links stop taking answers after the set number of days', () => {
  const now = new Date('2026-12-20T00:00:00Z')
  const end = threeExpiry(now)
  assert.equal(new Date(end).getTime() - now.getTime(), THREE_LINK_DAYS * 86_400_000)
  assert.equal(isExpired(end, now), false)
  assert.equal(isExpired(end, new Date(new Date(end).getTime() + 1)), true)
  assert.equal(isExpired(null, now), false, 'daily challenges have no end date')
})
