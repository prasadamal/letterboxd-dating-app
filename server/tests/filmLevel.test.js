import test from 'node:test'
import assert from 'node:assert/strict'
import { LEVELS, filmLevel, levelBadge, openFavourites, seenCount } from '../lib/filmLevel.js'

test('films they have seen count, "not seen" does not', () => {
  assert.equal(seenCount(['love', 'hate', 'meh', 'skip', 'love'].map((rating) => ({ rating }))), 4)
})

test('each level starts on its number and says what is left to the next', () => {
  assert.deepEqual(filmLevel(0), {
    number: 1, key: 'first-reel', name: 'First Reel', emoji: '🎞️', finish: null, count: 0, from: 0,
    next: { name: 'Regular', emoji: '🍿', at: 25, left: 25, gives: 'your favourite decade' }
  })
  assert.equal(filmLevel(24).name, 'First Reel')
  assert.equal(filmLevel(24).next.left, 1)
  assert.equal(filmLevel(25).name, 'Regular')
  assert.equal(filmLevel(99).finish, 'silver')
  assert.equal(filmLevel(100).finish, 'gold')
  assert.equal(filmLevel(5000).next, null)
  for (const odd of [undefined, null, NaN, -3]) assert.equal(filmLevel(odd).count, 0)
})

test('levels only climb, and each gives something', () => {
  LEVELS.slice(1).forEach((level, i) => {
    assert.ok(level.at > LEVELS[i].at)
    assert.ok(level.gives && (level.favourite || level.finish))
  })
  assert.deepEqual(openFavourites(filmLevel(10)), [])
  assert.deepEqual(openFavourites(filmLevel(60)), ['decade', 'gem'])
  assert.deepEqual(openFavourites(filmLevel(900)), ['decade', 'gem', 'star', 'director'])
})

test('others see the level, never how many films', () => {
  assert.equal(levelBadge(filmLevel(3)), null)
  assert.deepEqual(levelBadge(filmLevel(137)), { key: 'film-buff', name: 'Film Buff', emoji: '🎓', finish: 'gold' })
})
