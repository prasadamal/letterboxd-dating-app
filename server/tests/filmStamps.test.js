import test from 'node:test'
import assert from 'node:assert/strict'
import { closestStamp, cleanPins, filmStamps, nearStamps, shownStamps } from '../lib/filmStamps.js'

let id = 0
const film = (fields, rating = 'love') => ({ id: ++id, title: `Film ${id}`, year: 2010, genres: ['Drama'], popularity: 70, rating, ...fields })
const many = (n, fields, rating) => Array.from({ length: n }, () => film(fields, rating))
const byKey = (stamps, key) => stamps.find((s) => s.key === key)

test('only films they have seen count, once each', () => {
  const twice = film({ origin_language: 'Korean' })
  const stamps = filmStamps([...many(9, { origin_language: 'Korean' }), twice, { ...twice }, ...many(5, { origin_language: 'Korean' }, 'skip')])
  const korean = byKey(stamps, 'cinema:Korean')
  assert.equal(korean.count, 10)
  assert.equal(korean.tier, 'bronze')
  assert.deepEqual(korean.next, { tier: 'silver', at: 25, left: 15 })
})

test('every cinema gets the same steps, and English has no cinema stamp', () => {
  const stamps = filmStamps([...many(52, { origin_language: 'Malayalam' }), ...many(24, { origin_language: 'French' }, 'hate'), ...many(60, {})])
  assert.equal(byKey(stamps, 'cinema:Malayalam').tier, 'gold')
  assert.equal(byKey(stamps, 'cinema:Malayalam').next, null)
  assert.equal(byKey(stamps, 'cinema:French').tier, 'bronze')
  assert.equal(byKey(stamps, 'cinema:English'), undefined)
  assert.equal(byKey(stamps, 'languages').count, 2)
})

test('decades, classics, genres, gems and the streak', () => {
  const stamps = filmStamps(
    [1950, 1960, 1975, 1985, 1995, 2005].map((year) => film({ year, genres: ['Horror'], popularity: 30 })),
    { bestStreak: 31 }
  )
  assert.equal(byKey(stamps, 'decades').tier, 'silver')
  assert.equal(byKey(stamps, 'classics').count, 2)
  assert.equal(byKey(stamps, 'gems').tier, 'bronze')
  assert.equal(byKey(stamps, 'genre:Horror').count, 6)
  assert.equal(byKey(stamps, 'streak').tier, 'silver')
})

test('the closest stamp is the one with the fewest films to go', () => {
  const stamps = filmStamps([...many(24, { origin_language: 'Korean' }), ...many(8, { origin_language: 'Japanese' })])
  const next = closestStamp(stamps)
  assert.equal(next.key, 'cinema:Korean')
  assert.equal(next.next.left, 1)
  assert.equal(closestStamp(stamps, { within: 0 }), null)
})

test('others see pinned stamps if held, else the best three, and pins are cleaned', () => {
  const stamps = filmStamps([...many(52, { origin_language: 'Malayalam' }), ...many(12, { origin_language: 'Korean' })], { bestStreak: 8 })
  assert.deepEqual(shownStamps(stamps, ['cinema:Korean']).map((s) => s.key), ['cinema:Korean'])
  assert.equal(shownStamps(stamps, []).length, 3)
  assert.equal(shownStamps(stamps, [])[0].key, 'cinema:Malayalam')
  assert.deepEqual(Object.keys(shownStamps(stamps)[0]).sort(), ['glyph', 'key', 'name', 'tier'])
  assert.deepEqual(cleanPins(stamps, ['cinema:Korean', 'cinema:Korean', 'cinema:Japanese', 'streak', 7]), ['cinema:Korean', 'streak'])
})

test('a film without a year or a popularity is no classic and no hidden gem', () => {
  const stamps = filmStamps([film({ year: null, popularity: null }), film({ year: undefined, popularity: undefined })])
  assert.equal(byKey(stamps, 'classics').count, 0)
  assert.equal(byKey(stamps, 'gems').count, 0)
  assert.equal(byKey(stamps, 'decades').count, 0)
})

test('nobody is a film or two away from a stamp before their first film', () => {
  assert.deepEqual(nearStamps(filmStamps([]), { within: 2 }), [])
  const near = nearStamps(filmStamps(many(9, { origin_language: 'Korean', genres: ['Horror'] })), { within: 2 })
  assert.deepEqual(near.map((s) => [s.key, s.next.tier, s.next.left]).slice(0, 2), [['cinema:Korean', 'bronze', 1], ['genre:Horror', 'bronze', 1]])
})
