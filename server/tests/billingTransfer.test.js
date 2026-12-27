import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-billing-transfer-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
process.env.REVENUECAT_WEBHOOK_AUTH = 'isolated-webhook-secret-0123456789'
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

test('a purchase moved to another account keeps its end date, also when the ids come in capitals', async () => {
  const from = 'aaaaaaaa-0000-4000-8000-000000000001', to = 'bbbbbbbb-0000-4000-8000-000000000002'
  const until = '2099-01-01T00:00:00.000Z'
  const stand = useMemoryDatabase(supabase, { users: [{ id: from, plus_until: until }, { id: to, plus_until: null }], audit_logs: [] })
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/billing/revenuecat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: process.env.REVENUECAT_WEBHOOK_AUTH },
      body: JSON.stringify({ event: { type: 'TRANSFER', transferred_from: [from.toUpperCase()], transferred_to: [to.toUpperCase()] } })
    })
    assert.equal(res.status, 200)
    assert.deepEqual(stand.db.users.map((u) => [u.id, u.plus_until]), [[from, null], [to, until]])
  } finally {
    await new Promise((resolve) => server.close(resolve))
    stand.restore()
  }
})
