import test from 'node:test'
import assert from 'node:assert/strict'

import { debateHighlights } from '../lib/dailyDebate.js'

const likedPercent = (likes, dislikes) => (likes + dislikes ? Math.round((likes / (likes + dislikes)) * 100) : null)
const film = (id, myRating, likes, dislikes) => ({ id, title: `Film ${id}`, myRating, likes, dislikes, likedPercent: likedPercent(likes, dislikes) })

test('one film you and the room both liked, one where the room went the other way, with counts', () => {
  const out = debateHighlights(
    [film(1, 'love', 89, 11), film(2, 'love', 61, 39), film(3, 'hate', 52, 48), film(4, 'hate', 90, 10), film(5, 'skip', 50, 50)],
    20
  )
  assert.equal(out.enough, true)
  assert.deepEqual(out.agreed, { id: 1, title: 'Film 1', myRating: 'love', likes: 88, dislikes: 11, votes: 99, likedPercent: 89 }, 'your own vote is left out of the room')
  assert.equal(out.disagreed.id, 4, 'the clearest disagreement')
  assert.equal(out.disagreed.votes, 99)
})

test('not enough votes: no verdict is forced', () => {
  const out = debateHighlights([film(1, 'love', 6, 1), film(2, 'hate', 5, 3)], 20)
  assert.equal(out.enough, false)
  assert.equal(out.agreed, null)
  assert.equal(out.disagreed, null)
  assert.equal(out.mostVotes, 8)
})

test('a category with no film stays empty even with enough votes', () => {
  const out = debateHighlights([film(1, 'hate', 10, 40)], 20)
  assert.equal(out.enough, true)
  assert.equal(out.agreed, null, 'only both liked counts as agreed')
  assert.equal(out.disagreed, null)
})
