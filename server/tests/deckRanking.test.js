import test from 'node:test'
import assert from 'node:assert/strict'
import { betaSample, favouritesBoost, rankDeck, replyChance } from '../lib/deckRanking.js'
import { seededRandom } from '../lib/films/dailyPicker.js'

const card = (id, extra = {}) => ({ id, score: 70, alpha: 14, beta: 6, likes: 20, swipes: 40, daysSinceActive: 1, daysSinceJoined: 60, pendingLikes: 0, ...extra })

test('Beta samples average to the belief and spread with uncertainty', () => {
  const rng = seededRandom('beta')
  const draw = (a, b) => Array.from({ length: 4000 }, () => betaSample(a, b, rng))
  const sure = draw(80, 20)
  const unsure = draw(4, 1)
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length
  const sd = (xs) => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)))
  assert.ok(Math.abs(mean(sure) - 0.8) < 0.02)
  assert.ok(Math.abs(mean(unsure) - 0.8) < 0.03)
  assert.ok(sd(unsure) > 2 * sd(sure))
})

test('a proven strong match beats a proven weak one', () => {
  const ranked = rankDeck([card('weak', { score: 45, alpha: 45, beta: 55 }), card('strong', { score: 85, alpha: 85, beta: 15 })], 'viewer:day')
  assert.equal(ranked[0].id, 'strong')
})

test('someone who already liked you moves up; very selective people move down', () => {
  assert.equal(replyChance({ likedYou: true }), 1)
  assert.ok(replyChance({ likes: 2, swipes: 100 }) < replyChance({ likes: 50, swipes: 100 }))
  const sure = { alpha: 140, beta: 60 } // well-established scores, so only the like decides
  const ranked = rankDeck([card('a', sure), card('b', { ...sure, likedYou: true })], 'viewer:day')
  assert.equal(ranked[0].id, 'b')
})

test('the deck is the same all day and changes the next day', () => {
  const cards = Array.from({ length: 30 }, (_, i) => card(`c${i}`, { alpha: 3 + (i % 5), beta: 2 + (i % 3) }))
  const order = (seed) => rankDeck(cards, seed).map((c) => c.id).join(',')
  assert.equal(order('me:2026-11-21'), order('me:2026-11-21'))
  assert.notEqual(order('me:2026-11-21'), order('me:2026-11-22'))
})

test('unproven but promising people get real exposure (exploration), proven ones still lead on average', () => {
  const proven = card('proven', { alpha: 72, beta: 28 }) // 72%, lots of evidence
  const promising = card('promising', { alpha: 3.5, beta: 1.5 }) // 70%, little evidence
  let promisingFirst = 0
  for (let d = 0; d < 400; d += 1) if (rankDeck([proven, promising], `me:${d}`)[0].id === 'promising') promisingFirst += 1
  assert.ok(promisingFirst > 80 && promisingFirst < 240, `promising first on ${promisingFirst}/400 days`)
})

test('people flooded with likes, inactive for weeks, are shown less; newcomers get a small lift', () => {
  const ranked = rankDeck([card('flooded', { pendingLikes: 60, daysSinceActive: 30 }), card('normal')], 'v')
  assert.equal(ranked[0].id, 'normal')
  const lift = rankDeck([card('old', { alpha: 70, beta: 30 }), card('new', { alpha: 70, beta: 30, daysSinceJoined: 2 })], 'v')
  assert.ok(lift.find((c) => c.id === 'new').rankValue > 0)
})

test('people who share your favourite films come first unless the rest is far apart', () => {
  assert.equal(favouritesBoost({}), 1)
  assert.ok(favouritesBoost({ sharedTop: 2 }) > favouritesBoost({ sharedTop: 1, topLinks: 3 }))
  let favouritesFirst = 0
  for (let d = 0; d < 200; d += 1) {
    const ranked = rankDeck([card('high', { score: 85, alpha: 85, beta: 15 }), card('shares', { score: 76, alpha: 76, beta: 24, sharedTop: 1 })], `me:${d}`)
    if (ranked[0].id === 'shares') favouritesFirst += 1
  }
  assert.ok(favouritesFirst > 150, `shares a favourite first on ${favouritesFirst}/200 days`)
  const far = rankDeck([card('great', { score: 95, alpha: 190, beta: 10 }), card('poor', { score: 30, alpha: 30, beta: 70, sharedTop: 1 })], 'me:x')
  assert.equal(far[0].id, 'great')
})

test('wildcards: every fifth card is someone random from further down, the same all day', async () => {
  const { withWildcards, WILDCARD_EVERY } = await import('../lib/deckRanking.js')
  const cards = Array.from({ length: 23 }, (_, i) => ({ id: `p${i}`, score: 90 - i }))
  const a = withWildcards(cards, 'viewer:2026-12-18')
  const b = withWildcards(cards, 'viewer:2026-12-18')
  assert.deepEqual(a.map((c) => c.id), b.map((c) => c.id))
  assert.equal(a.length, cards.length)
  assert.equal(new Set(a.map((c) => c.id)).size, cards.length)
  for (let i = 0; i < a.length; i += 1) {
    const isSlot = (i + 1) % WILDCARD_EVERY === 0 && i < a.length - 1
    assert.equal(Boolean(a[i].wildcard), isSlot, `card ${i}`)
  }
  // The first four are still the best matches, in order.
  assert.deepEqual(a.slice(0, 4).map((c) => c.id), ['p0', 'p1', 'p2', 'p3'])
  assert.deepEqual(withWildcards(cards.slice(0, 4), 'x').map((c) => c.id), ['p0', 'p1', 'p2', 'p3'])
})

test('wildcards come up for a viewer who gets one card at a time, and an undone answer brings the same card back', () => {
  let left = Array.from({ length: 40 }, (_, i) => card(`c${i}`, { score: 95 - i, alpha: 95 - i, beta: 5 + i }))
  const next = (cards, answered) => rankDeck(cards, 'viewer:2026-12-25', answered)[0]
  const shown = []
  for (let answered = 0; answered < 30; answered += 1) {
    const top = next(left, answered)
    shown.push(top)
    assert.equal(next(left, answered).id, top.id, 'the same card on every look')
    const after = left.filter((c) => c.id !== top.id)
    next(after, answered + 1)
    assert.equal(next(left, answered).id, top.id, 'the same card after an undo')
    left = after
  }
  assert.deepEqual(shown.flatMap((c, i) => (c.wildcard ? [i + 1] : [])), [5, 10, 15, 20, 25, 30])
  assert.equal(new Set(shown.map((c) => c.id)).size, 30)
})
