const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const compile = (file) => ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function load({ slowFirstWrite = false } = {}) {
  const store = new Map()
  let writes = 0
  const secureStorage = {
    getItem: async (k) => (store.has(k) ? store.get(k) : null),
    setItem: async (k, v) => {
      if (slowFirstWrite && writes++ === 0) await new Promise((r) => setTimeout(r, 20))
      store.set(k, v)
    },
    removeItem: async (k) => void store.delete(k)
  }
  const topFour = {}
  vm.runInNewContext(compile('lib/topFour.ts'), { exports: topFour })
  const exports = {}
  vm.runInNewContext(compile('lib/topFourPending.ts'), { exports, require: (name) => ({ './session': { secureStorage }, './topFour': topFour })[name], Promise, JSON, Set, Number, Array })
  return { ...exports, topFour, store }
}
const plain = (v) => JSON.parse(JSON.stringify(v))
const film = (id) => ({ id, title: `Film ${id}`, year: 2000 + id, genres: ['Drama'], origin_language: 'Hindi', poster_url: null })
const ids = (picks) => plain({ loved: picks.loved.map((f) => f.id), hated: picks.hated.map((f) => f.id) })

test('picks made before saving are there again for the same account, in the same order', async () => {
  const p = load()
  await p.markTopFourPending('u1')
  await p.keepPicks('u1', { loved: [film(1), film(2)], hated: [film(3)] })
  const kept = await p.keptPicks('u1')
  assert.deepEqual(ids(kept), { loved: [1, 2], hated: [3] })
  assert.equal(p.topFour.nextQuestion(kept).step, 4, 'only the last question is left')
  assert.equal(kept.loved[0].title, 'Film 1')
  assert.deepEqual(ids(await p.keptPicks('u2')), { loved: [], hated: [] }, 'not for someone else on this phone')
})

test('saving clears them, also when a pick is still being written', async () => {
  const p = load({ slowFirstWrite: true })
  const writing = p.keepPicks('u1', { loved: [film(1)], hated: [] })
  await p.clearTopFourPending()
  await writing
  assert.equal(p.store.size, 0)
})

test('quick picks are written in turn: the last one stays', async () => {
  const p = load({ slowFirstWrite: true })
  p.keepPicks('u1', { loved: [film(1)], hated: [] })
  p.keepPicks('u1', { loved: [film(1), film(2)], hated: [] })
  assert.deepEqual(ids(await p.keptPicks('u1')), { loved: [1, 2], hated: [] })
  await p.keepPicks('u1', { loved: [], hated: [] })
  assert.equal(p.store.size, 0, 'nothing picked, nothing kept')
})

test('something unreadable starts empty; a film is kept once and never more than two of a kind', () => {
  const p = load()
  const empty = { loved: [], hated: [] }
  for (const raw of [null, '', '{', '[]', '{"userId":"u1"}', '{"userId":"u1","loved":"x","hated":[null,{"id":"1"}]}']) assert.deepEqual(ids(p.parseKeptPicks(raw, 'u1')), empty, String(raw))
  const raw = JSON.stringify({ userId: 'u1', loved: [film(1), film(1), film(2), film(3)], hated: [film(2), film(4)] })
  assert.deepEqual(ids(p.parseKeptPicks(raw, 'u1')), { loved: [1, 2], hated: [4] })
})
