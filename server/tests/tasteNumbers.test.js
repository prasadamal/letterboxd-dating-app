import test from 'node:test'
import assert from 'node:assert/strict'
import { tasteNumbers } from '../lib/tasteNumbers.js'

const rate = (rating, genres, n = 1, film = {}) => Array.from({ length: n }, () => ({ rating, movies: { genres, origin_language: 'English', year: 2014, ...film } }))

test('a genre is "not your thing" only when it is turned down more often than liked', () => {
  // Someone who has rated a lot: dramas lead both lists by plain count.
  const out = tasteNumbers([...rate('love', ['Drama'], 77), ...rate('hate', ['Drama'], 70), ...rate('love', ['Horror'], 3), ...rate('hate', ['Horror'], 9), ...rate('hate', ['War'], 12), ...rate('love', ['Comedy'], 44)])
  assert.deepEqual(out.topGenres.map((g) => g.name), ['Drama', 'Comedy', 'Horror'])
  assert.deepEqual(out.leastLikedGenres, [{ name: 'War', count: 12 }], 'never a genre that also stands under "Genres you love"')
})

test('one film someone disliked does not write off its genres', () => {
  assert.deepEqual(tasteNumbers(rate('hate', ['Action', 'War', 'Crime'])).leastLikedGenres, [])
  assert.deepEqual(tasteNumbers(rate('hate', ['Action'], 2)).leastLikedGenres, [{ name: 'Action', count: 2 }])
})

test('the share of films liked counts so-so films as seen, and unseen ones not at all', () => {
  const out = tasteNumbers([...rate('love', [], 5), ...rate('hate', [], 3), ...rate('meh', [], 2), ...rate('skip', [], 40)])
  assert.deepEqual([out.liked, out.disliked, out.soSo, out.notSeen, out.likeRate], [5, 3, 2, 40, 50])
  assert.equal(tasteNumbers(rate('meh', [], 3)).likeRate, null)
  assert.equal(tasteNumbers([]).likeRate, null)
})

test('languages, decades and other spellings of a genre are counted together', () => {
  const out = tasteNumbers([...rate('love', ['Science Fiction'], 1, { origin_language: 'Malayalam', year: 1999 }), ...rate('love', ['Sci-Fi'], 1, { origin_language: 'Malayalam', year: 1990 }), { rating: 'love', movies: null }])
  assert.deepEqual(out.topGenres, [{ name: 'Sci-Fi', count: 2 }])
  assert.deepEqual(out.topLanguages, [{ name: 'Malayalam', count: 2 }])
  assert.deepEqual(out.topDecades, [{ name: '1990s', count: 2 }])
})
