// The admin page shows a hundred reports: one about somebody under 18 is among them, however many came before it.
import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-moderation-queue-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { listModerationQueue } = await import('../services/moderationService.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

const at = (minute) => new Date(Date.UTC(2026, 11, 1) + minute * 60_000).toISOString()

async function withReports(reasons, run) {
  const stand = useMemoryDatabase(supabase, {
    moderation_queue: reasons.map((_, i) => ({ id: `q${i}`, report_id: `r${i}`, status: i % 2 ? 'reviewing' : 'open', created_at: at(i), updated_at: at(i) })),
    reports: reasons.map((reason, i) => ({ id: `r${i}`, reporter_id: 'reporter', reported_id: 'reported', reason, details: '', status: 'open', created_at: at(i) })),
    users: [{ id: 'reporter', display_name: 'A', is_active: true }, { id: 'reported', display_name: 'B', is_active: true }]
  })
  try {
    await run(stand.db)
  } finally {
    stand.restore()
  }
}

test('behind 130 older reports, one about somebody under 18 comes first', () =>
  withReports([...Array(130).fill('spam'), 'underage', ...Array(5).fill('spam')], async () => {
    const items = await listModerationQueue()
    assert.equal(items.length, 100)
    assert.deepEqual([items[0].report_id, items[0].report.reason], ['r130', 'underage'])
    assert.deepEqual(items.slice(1, 4).map((i) => i.report_id), ['r0', 'r1', 'r2'], 'then the longest waiting')
  }))

test('a short queue: child safety first, then the longest waiting; closed reports stay out', () =>
  withReports(['spam', 'harassment', 'underage'], async (db) => {
    db.moderation_queue.push({ id: 'q9', report_id: 'r0', status: 'resolved', created_at: at(0), updated_at: at(9) })
    assert.deepEqual((await listModerationQueue()).map((i) => i.id), ['q2', 'q0', 'q1'])
    assert.deepEqual((await listModerationQueue('resolved')).map((i) => i.id), ['q9'])
    assert.equal((await listModerationQueue('all')).length, 4)
  }))
