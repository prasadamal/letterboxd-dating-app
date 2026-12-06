const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

function load(file) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  vm.runInNewContext(code, { exports, require, Date, Math, Number, Object, String })
  return exports
}
const plain = (v) => JSON.parse(JSON.stringify(v))
const cards = load('lib/storyCards.ts')
const freeze = load('lib/streakFreeze.ts')

const film = (id, title, myRating, likedPercent) => ({ id, title, year: 2000, genres: [], myRating, likes: 0, dislikes: 0, notSeen: 0, likedPercent })
const results = {
  day: '2026-12-05', number: 42, played: 4, total: 5, complete: false, agreed: 2, comparable: 3,
  mostDivisive: null, crowdFavourite: null, shareText: 'TwoTickets Daily #42 🎬', streak: { current: 6, best: 9, playedToday: true },
  films: [film(1, 'Titanic (1997)', 'hate', 84), film(2, 'Premam', 'love', 91), film(3, 'Cult Thing', 'love', 22), film(4, 'Unseen', 'skip', 50), film(5, 'Not yet', null, null)]
}

test('the daily card: tiles in order, counts, the boldest hot take, the streak', () => {
  const story = plain(cards.dailyStory(results))
  assert.deepEqual(story.tiles, ['hate', 'love', 'love', 'skip', null])
  assert.deepEqual([story.liked, story.disliked, story.unseen], [2, 1, 1])
  assert.equal(story.agreement, 67)
  assert.equal(story.hotTake, 'Didn’t like Titanic. 84% did.', 'disagreeing with 84% beats loving a 22% film (78%)')
  assert.equal(story.streak, 6)
  const text = cards.dailyStoryText(story, results.shareText, 'https://twotickets.app')
  assert.match(text, /Daily #42[\s\S]*🌶️ Didn’t like Titanic[\s\S]*twotickets\.app/)
})

test('no hot take when you went with the crowd', () => {
  const calm = { ...results, films: [film(1, 'A', 'love', 80), film(2, 'B', 'hate', 40)] }
  assert.equal(cards.dailyStory(calm).hotTake, null)
})

test('the match card names a film, never a person', () => {
  assert.equal(cards.matchStoryLine({ sharedHate: 'Titanic (1997)' }), 'We matched over not standing Titanic')
  assert.equal(cards.matchStoryLine({ sharedFavourite: 'Premam' }), 'We matched over loving Premam most')
  assert.equal(cards.matchStoryLine({}), 'We matched on film taste')
})

test('streak freeze notes: holding, just saved, or nothing', () => {
  const base = { current: 6, best: 6 }
  assert.match(freeze.freezeNote({ ...base, playedToday: false, freeze: { ready: false, pending: true, usedOn: null } }, '2026-12-05'), /holding your 6-day streak/)
  assert.match(freeze.freezeNote({ ...base, playedToday: true, freeze: { ready: false, pending: false, usedOn: '2026-12-04' } }, '2026-12-05'), /covered yesterday/)
  assert.equal(freeze.freezeNote({ ...base, playedToday: true, freeze: { ready: true, pending: false, usedOn: null } }, '2026-12-05'), null)
  assert.equal(freeze.freezeNote({ current: 6, best: 6, playedToday: true }, '2026-12-05'), null, 'an older server sends no freeze')
  assert.match(freeze.streakExplainer({ ...base, playedToday: true, freeze: { ready: false, pending: false, usedOn: '2026-12-04' } }, '2026-12-05').message, /again from/)
})
