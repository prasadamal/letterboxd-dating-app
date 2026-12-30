const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function load() {
  const store = new Map()
  const secureStorage = {
    getItem: async (k) => (store.has(k) ? store.get(k) : null),
    setItem: async (k, v) => void store.set(k, v),
    removeItem: async (k) => void store.delete(k)
  }
  const exports = {}
  const file = path.join(__dirname, '../lib/guestAnswers.ts')
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { exports, require: (name) => ({ './session': { secureStorage } })[name], JSON, Date, Number, Set, Map, Array, Promise })
  return { ...exports, store }
}

const TODAY = '2026-12-30'
// Values made inside the module's own context: compared by their contents.
const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

test('a second answer for the same film replaces the first, and a new day starts afresh', () => {
  const g = load()
  let saved = g.withAnswer(null, { movieId: 1, reaction: 'love' }, TODAY)
  saved = g.withAnswer(saved, { movieId: 2, reaction: 'skip' }, TODAY)
  saved = g.withAnswer(saved, { movieId: 1, reaction: 'hate' }, TODAY)
  assert.deepEqual(plain(saved.answers.map((a) => [a.movieId, a.reaction])), [[2, 'skip'], [1, 'hate']])
  const tomorrow = g.withAnswer(saved, { movieId: 9, reaction: 'meh' }, '2026-12-31')
  assert.deepEqual(plain(tomorrow), { day: '2026-12-31', answers: [{ movieId: 9, reaction: 'meh' }] })
})

test('only today\u2019s answers for films the account still has to answer are sent', () => {
  const g = load()
  const saved = { day: TODAY, answers: [{ movieId: 1, reaction: 'love' }, { movieId: 2, reaction: 'hate' }, { movieId: 3, reaction: 'skip' }] }
  assert.deepEqual(plain(g.answersToSend(saved, [1, 3, 7], TODAY).map((a) => a.movieId)), [1, 3], 'film 2 was already answered on the account')
  assert.deepEqual(plain(g.answersToSend(saved, [1, 2, 3], '2026-12-31')), [], 'yesterday\u2019s films are never sent')
  assert.deepEqual(plain(g.answersToSend(null, [1], TODAY)), [])
})

test('broken or old stored text is ignored, and bad answers are dropped', () => {
  const g = load()
  assert.equal(g.parseGuestAnswers('not json'), null)
  assert.equal(g.parseGuestAnswers(JSON.stringify({ answers: [] })), null)
  const parsed = g.parseGuestAnswers(JSON.stringify({ day: TODAY, answers: [{ movieId: 1, reaction: 'love' }, { movieId: 'x', reaction: 'love' }, { movieId: 2, reaction: 'wow' }] }))
  assert.deepEqual(plain(parsed.answers), [{ movieId: 1, reaction: 'love' }])
})

test('Undo takes an answer back', () => {
  const g = load()
  const saved = { day: TODAY, answers: [{ movieId: 1, reaction: 'love' }, { movieId: 2, reaction: 'hate' }] }
  assert.deepEqual(plain(g.withoutAnswer(saved, 1).answers), [{ movieId: 2, reaction: 'hate' }])
})

test('after sign-in, answers are saved once and then forgotten', async () => {
  const g = load()
  await g.keepGuestAnswer({ movieId: 1, reaction: 'love' })
  await g.keepGuestAnswer({ movieId: 2, reaction: 'skip' })
  const posted = []
  const post = async (id, reaction) => { await new Promise((r) => setTimeout(r, 5)); posted.push([id, reaction]) }
  // Two loads at once share one send.
  const [a, b] = await Promise.all([g.sendGuestAnswers([1, 2, 5], post), g.sendGuestAnswers([1, 2, 5], post)])
  assert.deepEqual(plain(a), [1, 2])
  assert.deepEqual(plain(b), [1, 2])
  assert.deepEqual(plain(posted), [[1, 'love'], [2, 'skip']])
  assert.equal(await g.readGuestAnswers(), null)
  assert.deepEqual(plain(await g.sendGuestAnswers([1, 2], post)), [], 'nothing left to send')
})

test('a failed save keeps the rest for the next load', async () => {
  const g = load()
  await g.keepGuestAnswer({ movieId: 1, reaction: 'love' })
  await g.keepGuestAnswer({ movieId: 2, reaction: 'hate' })
  let calls = 0
  const flaky = async () => { calls++; if (calls === 2) throw new Error('offline') }
  assert.deepEqual(plain(await g.sendGuestAnswers([1, 2], flaky)), [1])
  assert.deepEqual(plain((await g.readGuestAnswers()).answers), [{ movieId: 2, reaction: 'hate' }])
  assert.deepEqual(plain(await g.sendGuestAnswers([2], async () => undefined)), [2])
  assert.equal(await g.readGuestAnswers(), null)
})

test('the teaser counts only opinions on films enough people have voted on', () => {
  const g = load()
  const film = (id, likedPercent, votes) => ({ id, title: `F${id}`, year: 2000, community: { likedPercent, votes } })
  const films = [film(1, 80, 10), film(2, 20, 10), film(3, 70, 10), film(4, 90, 1), film(5, 50, 8), film(6, 60, 9)]
  const answers = new Map([[1, 'love'], [2, 'love'], [3, 'hate'], [4, 'love'], [5, 'love'], [6, 'skip']])
  assert.deepEqual(plain(g.crowdMatch(films, answers)), { agreed: 1, compared: 3 })
})

test('two quick swipes are both kept, also when storage is slow', async () => {
  const g = load()
  await Promise.all([1, 2, 3].map((movieId) => g.keepGuestAnswer({ movieId, reaction: 'love' })))
  await Promise.all([g.dropGuestAnswer(2), g.keepGuestAnswer({ movieId: 4, reaction: 'skip' })])
  assert.deepEqual(plain((await g.readGuestAnswers()).answers.map((a) => a.movieId)), [1, 3, 4])
  assert.deepEqual(plain(await g.guestAnsweredIds([1, 4, 9])), [1, 4], 'those the account still has to answer')
})

test('the first answer is saved alone, the others three at a time, each once', async () => {
  const g = load()
  for (let id = 1; id <= 10; id++) await g.keepGuestAnswer({ movieId: id, reaction: 'love' })
  let now = 0
  let most = 0
  const posted = []
  const post = async (id) => {
    now++
    if (posted.length === 0) assert.equal(now, 1, 'the first goes alone')
    most = Math.max(most, now)
    await new Promise((r) => setTimeout(r, 10))
    posted.push(id)
    now--
  }
  const sent = await g.sendGuestAnswers([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], post)
  assert.equal(most, 3)
  assert.deepEqual([...posted].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.equal(sent.length, 10)
  assert.equal(await g.readGuestAnswers(), null)
})

test('a failure among several keeps every answer that was not saved', async () => {
  const g = load()
  for (let id = 1; id <= 6; id++) await g.keepGuestAnswer({ movieId: id, reaction: 'hate' })
  const post = async (id) => { await new Promise((r) => setTimeout(r, id)); if (id === 3) throw new Error('offline') }
  const sent = plain(await g.sendGuestAnswers([1, 2, 3, 4, 5, 6], post))
  const kept = plain((await g.readGuestAnswers()).answers.map((a) => a.movieId))
  assert.ok(kept.includes(3))
  assert.deepEqual([...sent, ...kept].sort(), [1, 2, 3, 4, 5, 6], 'nothing lost, nothing twice')
})

test('taking back the only answer leaves nothing on the phone', async () => {
  const g = load()
  await g.keepGuestAnswer({ movieId: 7, reaction: 'love' })
  await g.dropGuestAnswer(7)
  assert.equal(await g.readGuestAnswers(), null)
})
