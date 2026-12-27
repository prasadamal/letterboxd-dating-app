import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-account-privacy-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
process.env.RESEND_API_KEY = 'test-only'
process.env.EMAIL_FROM = 'TwoTickets <noreply@example.com>'
const { supabase } = await import('../supabaseClient.js')
const { requestPasswordReset } = await import('../services/authLifecycleService.js')
const { deleteUserAccount } = await import('../safetyService.js')
const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')

const member = '00000000-0000-4000-8000-000000000001'

function stubDatabase({ known = true } = {}) {
  const original = { from: supabase.from, storage: supabase.storage }
  const writes = []
  supabase.from = (table) => {
    const write = { table, filters: [] }
    const row = table === 'users' && known ? { id: member, email: 'anna@example.com', is_active: true } : null
    const query = {
      update: (values) => (writes.push(Object.assign(write, { op: 'update', values })), query),
      insert: (values) => (writes.push(Object.assign(write, { op: 'insert', values })), query),
      delete: () => (writes.push(Object.assign(write, { op: 'delete' })), query),
      maybeSingle: async () => ({ data: row, error: null }),
      single: async () => ({ data: row, error: null }),
      then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject)
    }
    for (const step of ['select', 'or', 'in', 'is', 'not', 'gt', 'order', 'limit', 'range', 'upsert']) query[step] = () => query
    query.eq = (column, value) => (write.filters.push([column, value]), query)
    return query
  }
  Object.defineProperty(supabase, 'storage', {
    configurable: true,
    value: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }) }) }
  })
  return { writes, restore: () => { supabase.from = original.from; Object.defineProperty(supabase, 'storage', { configurable: true, writable: true, value: original.storage }) } }
}

test('a reset email that fails to send answers like an unknown email', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('provider down', { status: 500 })
  try {
    for (const known of [true, false]) {
      const db = stubDatabase({ known })
      try {
        assert.deepEqual(await requestPasswordReset('anna@example.com'), { ok: true }, known ? 'known' : 'unknown')
      } finally {
        db.restore()
      }
    }
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('deleting an account takes its network addresses out of the audit log', async () => {
  const db = stubDatabase()
  try {
    await deleteUserAccount(member)
    const audit = db.writes.filter((w) => w.table === 'audit_logs')
    assert.equal(audit.length, 1)
    assert.deepEqual(audit[0].values, { ip: null })
    assert.deepEqual(audit[0].filters, [['actor_id', member]])
  } finally {
    db.restore()
  }
})

test('a deleted account keeps no badge, no inviter and nothing about the person', async () => {
  const db = stubDatabase()
  try {
    await deleteUserAccount(member)
    const { values } = db.writes.find((w) => w.table === 'users' && w.op === 'update' && w.values.deleted_at)
    assert.deepEqual([values.verification_status, values.verified_at, values.verification_notes, values.referred_by], ['unverified', null, null, null])
    assert.deepEqual([values.display_name, values.photo_url, values.age, values.country, values.google_sub, values.referral_code], ['Deleted user', null, null, '', null, null])
  } finally {
    db.restore()
  }
})

test('the deletion itself is logged without a network address', async () => {
  const db = stubDatabase()
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/safety/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${signToken({ id: member })}` }
    })
    assert.equal(res.status, 200)
    const entry = db.writes.find((w) => w.table === 'audit_logs' && w.op === 'insert')
    assert.equal(entry.values.action, 'account.delete')
    assert.equal(entry.values.ip, null)
  } finally {
    db.restore()
    await new Promise((resolve) => server.close(resolve))
  }
})
