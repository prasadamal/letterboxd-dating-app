const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/todayRollover.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText, { exports: exports_, Promise, Date, Set })
const { utcDayKey, msUntilNextUtcDay, createSaveTracker } = exports_

test('the day key is the UTC day, so 5:29 and 5:31 a.m. in India are different days', () => {
  assert.equal(utcDayKey(new Date('2026-12-20T23:59:00Z')), '2026-12-20')
  assert.equal(utcDayKey(new Date('2026-12-21T00:01:00Z')), '2026-12-21')
})

test('the next rollover is the next 00:00 UTC plus a margin', () => {
  assert.equal(msUntilNextUtcDay(new Date('2026-12-20T23:59:00Z'), 0), 60_000)
  assert.equal(msUntilNextUtcDay(new Date('2026-12-20T23:59:00Z'), 2_000), 62_000)
  assert.equal(msUntilNextUtcDay(new Date('2026-12-31T12:00:00Z'), 0), 12 * 3_600_000)
})

test('settled waits for every rating still saving, including a failed one', async () => {
  const tracker = createSaveTracker()
  let finishA
  let failB
  const a = tracker.track(new Promise((resolve) => (finishA = resolve)))
  const b = tracker.track(new Promise((_, reject) => (failB = reject)))
  b.catch(() => null)
  assert.equal(tracker.pending(), 2)
  let done = false
  const waiting = tracker.settled().then(() => (done = true))
  await Promise.resolve()
  assert.equal(done, false, 'a reload must not start while a rating is still saving')
  finishA('ok')
  failB(new Error('offline'))
  await waiting
  assert.equal(done, true)
  assert.equal(await a, 'ok')
  assert.equal(tracker.pending(), 0)
})

test('settled with nothing in flight resolves at once', async () => {
  await createSaveTracker().settled()
})
