const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/chatState.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { chatAccess, canSendChat } = exports_

test('hello gating only allows the introduction or an unlocked chat', () => {
  assert.equal(chatAccess({ introPending: true, chatUnlocked: false }), 'intro')
  assert.equal(chatAccess({ waitingOnPeer: true, chatUnlocked: false }), 'waiting')
  assert.equal(chatAccess({ chatUnlocked: true }), 'open')
  for (const state of ['loading', 'waiting', 'closed']) assert.equal(canSendChat(state), false)
  for (const state of ['intro', 'open']) assert.equal(canSendChat(state), true)
})

test('missing or contradictory legacy hello flags never allow another introduction', () => {
  assert.equal(chatAccess({}), 'waiting')
  assert.equal(chatAccess({ waitingOnPeer: true, introPending: true }), 'waiting')
  assert.equal(chatAccess({ chatUnlocked: true, waitingOnPeer: true }), 'open')
})

test('polls start a little before the newest message seen, so a late-saved reply is not skipped', () => {
  const { pollSince } = exports_
  assert.equal(pollSince(null), null)
  assert.equal(pollSince('2026-12-12T10:00:10.000Z'), '2026-12-12T10:00:05.000Z')
  assert.equal(pollSince('2026-12-12T10:00:10.000Z', 0), '2026-12-12T10:00:10.000Z')
})

test('earlier pages go in front of the latest page, each message once', () => {
  const { withEarlier } = exports_
  const earlier = [{ id: 1, created_at: '2026-12-01T00:00:00Z' }, { id: 2, created_at: '2026-12-02T00:00:00Z' }]
  const latest = [{ id: 2, created_at: '2026-12-02T00:00:00Z' }, { id: 3, created_at: '2026-12-03T00:00:00Z' }]
  assert.deepEqual(JSON.parse(JSON.stringify(withEarlier(earlier, latest).map((m) => m.id))), [1, 2, 3])
  assert.deepEqual(JSON.parse(JSON.stringify(withEarlier([], latest).map((m) => m.id))), [2, 3])
})

test('a 201-message chat keeps every message after Show earlier, a send and a reload', () => {
  const { slidOut, withEarlier } = exports_
  const at = (n) => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString()
  const msg = (n) => ({ id: n, created_at: at(n) })
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => msg(a + i))
  // Pages of 100: the latest page is 102-201, Show earlier brings 2-101.
  const firstLatest = range(102, 201)
  let earlier = range(2, 101)
  // One more message (202), then the latest page comes back as 103-202.
  const nextLatest = range(103, 202)
  earlier = withEarlier(earlier, slidOut(firstLatest, nextLatest))
  const shown = JSON.parse(JSON.stringify(withEarlier(earlier, nextLatest).map((m) => m.id)))
  assert.deepEqual(shown, range(2, 202).map((m) => m.id))
  assert.equal(slidOut(firstLatest, []).length, 0)
})
