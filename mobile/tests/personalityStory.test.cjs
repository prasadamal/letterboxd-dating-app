const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const exports_ = {}
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync('lib/personality.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText,
  { exports: exports_, require }
)
const { personalityStory, personalityStoryText, shownTraits } = exports_
const plain = (v) => JSON.parse(JSON.stringify(v))

const personality = {
  key: 'gems', name: 'Hidden Gem Hunter', emoji: '💎', tagline: 'You were into it before it was cool.', colors: ['#3A0CA3', '#4CC9F0'], ready: true,
  traits: ['Film buff 🎓', 'Pan-Indian 🌐', 'Drama lover 🎭', 'Films in 6 languages 🌍', 'Night owl 🌙']
}
const level = { key: 'buff', name: 'Film Buff', emoji: '🎓', finish: 'gold' }

test('no picture before there is a personality', () => {
  assert.equal(personalityStory(null, level, []), null)
  assert.equal(personalityStory({ ...personality, ready: false }, level, []), null)
})

test('the picture: level, three traits and three favourites at most, and nothing it has no name for', () => {
  const favourites = [{ key: 'decade', value: 'The 1980s' }, { key: 'later', value: 'x' }, { key: 'gem', value: 'Siva' }, { key: 'star', value: 'Mohanlal' }, { key: 'director', value: 'Bong Joon-ho' }]
  const story = plain(personalityStory(personality, level, favourites))
  assert.equal(story.level, '🎓 Film Buff')
  assert.deepEqual(story.traits, ['Pan-Indian 🌐', 'Drama lover 🎭', 'Films in 6 languages 🌍'], 'the level says "Film buff" already')
  assert.deepEqual(story.favourites, [{ label: 'Favourite decade', value: 'The 1980s' }, { label: 'Rarest favourite', value: 'Siva' }, { label: 'Favourite actor', value: 'Mohanlal' }])
})

test('a long title is shortened, a short one is left alone', () => {
  const values = (value) => plain(personalityStory(personality, level, [{ key: 'gem', value }])).favourites[0].value
  assert.equal(values('The Umbrellas of Cherbourg and Other Stories'), 'The Umbrellas of Che…')
  assert.equal(values('Kumbalangi Nights'), 'Kumbalangi Nights')
  assert.equal(values('👨‍👩‍👧'), '👨‍👩‍👧')
})

test('an older server sends no level and no favourites', () => {
  const story = plain(personalityStory(personality))
  assert.deepEqual([story.level, story.finish, story.favourites], [null, null, []])
  assert.equal(story.traits[0], 'Film buff 🎓')
  assert.equal(shownTraits(personality).length, 5)
})

test('only the taste goes out: nothing that says who it is', () => {
  const story = personalityStory({ ...personality, id: 'u-1' }, { ...level, count: 157 }, [])
  assert.deepEqual(Object.keys(story).sort(), ['colors', 'emoji', 'favourites', 'finish', 'level', 'name', 'tagline', 'traits'])
  assert.equal(personalityStoryText(story, 'https://ariyoo.app/twotickets'), 'My film personality on TwoTickets: 💎 Hidden Gem Hunter. What\'s yours? https://ariyoo.app/twotickets')
})
