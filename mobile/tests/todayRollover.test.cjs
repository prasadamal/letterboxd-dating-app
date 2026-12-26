const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/todayRollover.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText, { exports: exports_, Promise, Date, Set })
const { utcDayKey, msUntilNextUtcDay, createSaveTracker, createNewDayCheck } = exports_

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

// The Today screen as the check sees it: which day and films are shown, and what the next load brings.
function today(connection = () => 'the new ten') {
  const day = { current: '2026-12-20' }
  const screen = { number: 41, loads: 0, clock: '2026-12-21' }
  const check = createNewDayCheck(day, () => screen.clock)
  const load = async () => {
    screen.loads++
    const brought = await connection(screen.loads)
    if (!brought) return false
    if (brought === 'the new ten') screen.number = 42
    day.current = screen.clock
    return true
  }
  return { day, screen, look: () => check(load, () => screen.number) }
}

test('films that could not load when the day changed are asked for again on the next check', async () => {
  const { day, screen, look } = today((attempt) => (attempt < 3 ? null : 'the new ten'))
  assert.equal(await look(), false)
  assert.equal(day.current, '2026-12-20', 'still the day before: nothing new is on screen')
  assert.equal(await look(), false)
  assert.equal(await look(), true, 'the connection is back')
  assert.deepEqual([screen.loads, screen.number, day.current], [3, 42, '2026-12-21'])
  assert.equal(await look(), false)
  assert.equal(screen.loads, 3, 'once the day is there, no more loads')
})

test('one load at a time, however often the check comes round while it runs', async () => {
  let answer
  const { screen, look } = today(() => new Promise((resolve) => (answer = resolve)))
  const first = look()
  assert.deepEqual([await look(), await look()], [false, false])
  assert.equal(screen.loads, 1)
  answer('the new ten')
  assert.equal(await first, true)
})

test('a phone clock ahead of the server gets the same films and looks again; nothing to do before the first load or on the same day', async () => {
  const early = today(() => 'the same ten')
  assert.equal(await early.look(), false)
  assert.equal(early.day.current, '2026-12-20')
  assert.equal(await early.look(), false)
  assert.equal(early.screen.loads, 2)

  const same = today()
  same.screen.clock = '2026-12-20'
  assert.equal(await same.look(), false)
  same.day.current = ''
  same.screen.clock = '2026-12-21'
  assert.equal(await same.look(), false)
  assert.equal(same.screen.loads, 0)
})
