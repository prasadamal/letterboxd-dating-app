import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-sweep-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { getChatMeta, sendMessage } = await import('../db.js')

const viewer = '00000000-0000-4000-8000-000000000001'
const peer = '00000000-0000-4000-8000-000000000002'

// One in-memory match row. Updates apply their eq filters to it in one step, as Postgres would.
function stub(match) {
  const inserted = []
  const original = { from: supabase.from, channel: supabase.channel, removeChannel: supabase.removeChannel }
  supabase.channel = () => ({ subscribe: (cb) => cb('CHANNEL_ERROR'), send: async () => null })
  supabase.removeChannel = () => null
  supabase.from = (table) => {
    let op = 'select'
    let patch = null
    let row = null
    const filters = []
    const tick = () => new Promise((resolve) => setTimeout(resolve, 1))
    const run = async () => {
      await tick() // lets two sends interleave
      if (table === 'users') return { data: { id: peer, is_active: true }, error: null }
      if (table === 'blocks' || table === 'push_tokens') return { data: [], error: null }
      if (table === 'conversations') return { data: { id: 'conversation' }, error: null }
      if (table === 'messages') {
        inserted.push(row)
        return { data: { id: inserted.length, sender_id: row.sender_id, body: row.body, created_at: new Date().toISOString() }, error: null }
      }
      if (table === 'matches' && op === 'update') {
        const hit = filters.every(([column, value]) => column === 'id' || match[column] === value)
        if (!hit) return { data: [], error: null }
        Object.assign(match, patch)
        return { data: [{ ...match }], error: null }
      }
      return { data: { ...match }, error: null }
    }
    const query = {
      select() { return this },
      insert(value) { op = 'insert'; row = value; return this },
      update(value) { op = 'update'; patch = value; return this },
      eq(column, value) { filters.push([column, value]); return this },
      or() { return this },
      in() { return this },
      limit() { return this },
      order() { return this },
      maybeSingle: async () => run(),
      single: async () => { const r = await run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] : r.data } },
      then(resolve, reject) { return run().then(resolve, reject) }
    }
    return query
  }
  return { inserted, restore: () => Object.assign(supabase, original) }
}

test('two quick hellos while chat is locked: only one is sent', async () => {
  const match = { id: 'match', user_a: viewer, user_b: peer, user_a_intro_sent: false, user_b_intro_sent: false, chat_unlocked: false }
  const s = stub(match)
  try {
    const results = await Promise.allSettled([sendMessage(viewer, peer, 'hi'), sendMessage(viewer, peer, 'hi again')])
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
    const refused = results.find((r) => r.status === 'rejected')
    assert.equal(refused.reason.code, 'INTRO_LIMIT')
    assert.equal(s.inserted.length, 1, 'only one hello was written')
    assert.equal(match.user_a_intro_sent, true)
  } finally {
    s.restore()
  }
})

test('once chat is open, messages go through as usual', async () => {
  const match = { id: 'match', user_a: viewer, user_b: peer, user_a_intro_sent: true, user_b_intro_sent: true, chat_unlocked: true }
  const s = stub(match)
  try {
    await sendMessage(viewer, peer, 'one')
    await sendMessage(viewer, peer, 'two')
    assert.equal(s.inserted.length, 2)
  } finally {
    s.restore()
  }
})

test('both said hello but the step that opens the chat was lost: it is open for both, and the next message puts it right', async () => {
  const match = { id: 'match', user_a: viewer, user_b: peer, user_a_intro_sent: true, user_b_intro_sent: true, chat_unlocked: false }
  const s = stub(match)
  try {
    for (const [me, other] of [[viewer, peer], [peer, viewer]]) {
      const meta = await getChatMeta(me, other)
      assert.deepEqual([meta.chatUnlocked, meta.introPending, meta.waitingOnPeer], [true, false, false])
    }
    await sendMessage(viewer, peer, 'Still up for the film?')
    assert.equal(s.inserted.length, 1)
    assert.equal(match.chat_unlocked, true)
  } finally {
    s.restore()
  }
})
