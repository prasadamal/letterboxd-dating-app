import test from 'node:test'
import assert from 'node:assert/strict'
import { hotTakes, hotTakeLevel } from '../lib/hotTakes.js'

const films = new Map([
  [1, { title: 'Titanic', popularity: 90, tags: ['crowd'], likes: 84, dislikes: 16, notSeen: 5 }],
  [2, { title: 'Divisive One', popularity: 80, tags: ['divisive'], likes: 50, dislikes: 50, notSeen: 0 }],
  [3, { title: 'Panned', popularity: 70, tags: [], likes: 3, dislikes: 27, notSeen: 2 }],
  [4, { title: 'Canon, few votes', popularity: 90, tags: ['canon'], likes: 2, dislikes: 0, notSeen: 0 }]
])

test('a hot take is answering against the crowd; disagreeing on a divisive film is not', () => {
  const result = hotTakes([
    { movieId: 1, rating: 'hate' },
    { movieId: 2, rating: 'hate' },
    { movieId: 3, rating: 'love' },
    { movieId: 4, rating: 'hate' },
    { movieId: 1, rating: 'skip' }
  ], films)
  assert.equal(result.count, 3)
  assert.deepEqual(result.takes.map((t) => t.title).sort(), ['Canon, few votes', 'Panned', 'Titanic'])
  const titanic = result.takes.find((t) => t.movieId === 1)
  assert.equal(titanic.crowdPercent, 84, '84% liked it')
  assert.equal(result.takes.find((t) => t.movieId === 3).crowdPercent, 90, '90% didn\'t')
  assert.equal(result.takes.find((t) => t.movieId === 4).crowdPercent, null, 'no percentage from two votes')
  assert.deepEqual(result.badge, { key: 'hot-take', name: 'Hot Take', emoji: '🌶️', count: 3 })
})

test('agreeing with the crowd earns nothing; levels grow with the count', () => {
  assert.equal(hotTakes([{ movieId: 1, rating: 'love' }, { movieId: 3, rating: 'hate' }], films).badge, null)
  assert.equal(hotTakeLevel(0), null)
  assert.equal(hotTakeLevel(5).name, 'Contrarian')
  assert.equal(hotTakeLevel(12).name, 'Against the Grain')
})
