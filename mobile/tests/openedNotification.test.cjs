const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const code = ts.transpileModule(fs.readFileSync('lib/openedNotification.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

/** One run of the app: what it knows in memory is new, what the phone stored stays. */
function run(store, { broken = false } = {}) {
  const exports = {}
  const secureStorage = {
    getItem: async (key) => { if (broken) throw new Error('no storage'); return store.get(key) ?? null },
    setItem: async (key, value) => { if (broken) throw new Error('no storage'); store.set(key, value) }
  }
  vm.runInNewContext(code, { exports, require: () => ({ secureStorage }) })
  return exports.firstOpening
}
const tapped = (identifier, date) => ({ notification: { date, request: { identifier } } })

test('a notification opens its page once, also when Android hands it over again after closing the app', async () => {
  const store = new Map()
  const first = run(store)
  assert.deepEqual(await Promise.all([first(tapped('m1', 100)), first(tapped('m1', 100))]), [true, false])
  // Another one, tapped while the app was open; Android still hands over the one that opened the app.
  assert.equal(await first(tapped('m2', 200)), true)
  const reopened = run(store)
  assert.equal(await reopened(tapped('m1', 100)), false)
  assert.equal(await reopened(tapped('m2', 200)), false)
  assert.equal(await reopened(tapped('m3', 300)), true)
})

test("tomorrow's reminder opens too, though it has the same number", async () => {
  const store = new Map()
  assert.equal(await run(store)(tapped('daily', 100)), true)
  assert.equal(await run(store)(tapped('daily', 86_400_100)), true)
})

test('a short list is kept, and trouble with the storage never blocks a tap', async () => {
  const store = new Map([['twotickets_opened_notifications', 'not a list']])
  const open = run(store)
  for (let i = 0; i < 30; i++) assert.equal(await open(tapped(`0:1766450000000000%${'a'.repeat(16)}${i}`, 1_766_450_000_000 + i)), true)
  const kept = store.get('twotickets_opened_notifications')
  assert.equal(JSON.parse(kept).length, 20)
  assert.ok(kept.length < 2048, "Android's and Apple's secure storage take about 2 KB")
  assert.equal(await run(new Map(), { broken: true })(tapped('m1', 1)), true)
})
