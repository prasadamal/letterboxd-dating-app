import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-reminder-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { insideReminderHours, sendDailyGameReminders } = await import('../jobs/dailyReminderJob.js')
const { PUSH_BATCH, sendPushMessages } = await import('../services/notificationService.js')

const at = (day, time) => new Date(`${day}T${time}:00Z`)

// A database holding `members` with one phone each, the audit log, and a fake Expo that accepts everything.
function stub(members, { noted = [] } = {}) {
  const original = { from: supabase.from, fetch: globalThis.fetch }
  const log = [...noted]
  const batches = []
  supabase.from = (table) => {
    const state = { filters: {} }
    const rows = () => {
      if (table === 'push_tokens') return members.map((m) => ({ user_id: m.id, token: `ExpoPushToken[${m.id}]` }))
      if (table === 'users') return members.filter((m) => state.filters.id?.includes(m.id))
      if (table === 'audit_logs') return log.filter((day) => day === state.filters.resource_id).map((day) => ({ id: day }))
      return []
    }
    const query = {
      select: () => query,
      order: () => query,
      eq: (column, value) => ((state.filters[column] = value), query),
      in: (column, values) => ((state.filters[column] = values), query),
      limit: async () => ({ data: rows(), error: null }),
      range: async (from, to) => ({ data: rows().slice(from, to + 1), error: null }),
      insert: async (row) => (log.push(row.resource_id), { error: null })
    }
    return query
  }
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /exp\.host/)
    const messages = JSON.parse(options.body)
    batches.push(messages)
    return new Response(JSON.stringify({ data: messages.map(() => ({ status: 'ok' })) }), { status: 200 })
  }
  return { log, batches, restore: () => { supabase.from = original.from; globalThis.fetch = original.fetch } }
}

const people = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, is_active: true, streak_current: 0, streak_best: 0, ...extra }))

test('reminders go out between 10:00 and 16:30 UTC only', () => {
  for (const [time, expected] of [['00:30', false], ['09:59', false], ['10:00', true], ['16:29', true], ['16:30', false], ['23:29', false]]) {
    assert.equal(insideReminderHours(at('2027-01-04', time)), expected, time)
  }
})

test('a run at night sends nothing and leaves the day open for a later one', async () => {
  const db = stub(people(3))
  try {
    const night = await sendDailyGameReminders(at('2027-01-05', '00:40'))
    assert.deepEqual([night.sent, night.reason], [0, 'outside_hours'])
    assert.equal((await sendDailyGameReminders(at('2027-01-05', '12:00'))).sent, 3)
  } finally {
    db.restore()
  }
})

test('everyone who has not played gets one message, sent in batches Expo accepts', async () => {
  const members = [...people(250), { id: 'played', is_active: true, streak_last_day: '2027-01-06' }, { id: 'gone', deleted_at: '2027-01-01', is_active: false }]
  const db = stub(members)
  try {
    const result = await sendDailyGameReminders(at('2027-01-06', '12:00'))
    assert.deepEqual([result.sent, result.skipped, result.delivered, result.failed], [250, 2, 250, 0])
    assert.deepEqual(db.batches.map((b) => b.length), [PUSH_BATCH, PUSH_BATCH, 50])
    const to = db.batches.flat().map((m) => m.to)
    assert.equal(new Set(to).size, 250)
    assert.ok(!to.includes('ExpoPushToken[played]') && !to.includes('ExpoPushToken[gone]'))
    assert.equal(db.batches[0][0].data.event, 'daily_game')
  } finally {
    db.restore()
  }
})

test('retries and repeat calls on the same day remind nobody twice', async () => {
  const db = stub(people(5))
  try {
    const now = at('2027-01-07', '11:00')
    // The workflow retries while the first call may still be running.
    await Promise.all([sendDailyGameReminders(now), sendDailyGameReminders(now)])
    const again = await sendDailyGameReminders(at('2027-01-07', '15:00'))
    assert.equal(again.reason, 'already_sent')
    assert.equal(db.batches.flat().length, 5)
    assert.deepEqual(db.log, ['2027-01-07'])
  } finally {
    db.restore()
  }
})

test('a day noted before a restart counts as sent', async () => {
  const db = stub(people(2), { noted: ['2027-01-08'] })
  try {
    assert.equal((await sendDailyGameReminders(at('2027-01-08', '11:00'))).reason, 'already_sent')
    assert.equal(db.batches.length, 0)
  } finally {
    db.restore()
  }
})

test('one failed batch does not stop the others', async () => {
  const original = globalThis.fetch
  let call = 0
  globalThis.fetch = async (_url, options) => {
    call += 1
    if (call === 1) throw new Error('socket hang up')
    return new Response(JSON.stringify({ data: JSON.parse(options.body).map(() => ({ status: 'ok' })) }), { status: 200 })
  }
  try {
    const messages = Array.from({ length: 150 }, (_, i) => ({ to: `ExpoPushToken[${i}]`, title: 't', body: 'b' }))
    const result = await sendPushMessages(messages)
    assert.deepEqual([result.delivered, result.failed], [50, 100])
    assert.deepEqual(result.errors, { RequestFailed: 100 })
  } finally {
    globalThis.fetch = original
  }
})
