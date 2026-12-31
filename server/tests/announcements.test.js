import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
process.env.JWT_SECRET = 'isolated-announcement-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
process.env.ADMIN_API_KEY = 'test-only-admin-key-0123456789'
const { supabase } = await import('../supabaseClient.js')
const { createApp } = await import('../createApp.js')
const { contentKey } = await import('../services/announcementService.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

const id = (n) => `00000000-0000-4000-8000-00000000000${n}`
const [owner, member, paused, gone] = [1, 2, 3, 4].map(id)
const phone = (name) => `ExponentPushToken[${name}]`
const words = { title: 'Film night', body: 'New films this Friday.' }

/** The API with a database in memory and a stand-in for Expo. `expo(messages)` may answer its own tickets. */
async function withApi(run, { expo, receipts = {}, tables = {}, table = true } = {}) {
  const sent = []
  const db = useMemoryDatabase(
    supabase,
    {
      users: [
        { id: owner, display_name: 'Amal', is_active: true, last_active_at: '2026-12-31T01:00:00Z' },
        { id: member, display_name: 'Member', is_active: true, last_active_at: '2026-12-30T01:00:00Z' },
        { id: paused, display_name: 'Suspended', is_active: false },
        { id: gone, display_name: 'Deleted', is_active: false, deleted_at: '2026-12-01T00:00:00Z' }
      ],
      push_tokens: [
        { id: 1, user_id: owner, token: phone('owner') },
        { id: 2, user_id: member, token: phone('member') },
        { id: 3, user_id: paused, token: phone('paused') },
        { id: 4, user_id: gone, token: phone('gone') }
      ],
      announcements: [],
      audit_logs: [],
      ...tables
    },
    {
      fail: (name, op) => {
        if (name !== 'announcements') return null
        if (!table) return { code: 'PGRST205', message: 'Could not find the table' }
        // What the unique index does on the real database (checked below on Postgres).
        const row = op === 'insert' && db.log.at(-1).values
        const twice = row && row.audience === 'everyone' && db.db.announcements.some((one) => one.audience === 'everyone' && one.status !== 'failed' && one.content_key === row.content_key)
        return twice ? { code: '23505', message: 'duplicate key' } : null
      }
    }
  )
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    const address = String(url)
    if (address.startsWith('http://127.0.0.1')) return realFetch(url, options)
    assert.match(address, /^https:\/\/exp\.host\/--\/api\/v2\/push\/(send|getReceipts)$/)
    const asked = JSON.parse(options.body)
    if (address.endsWith('getReceipts')) return Response.json({ data: Object.fromEntries(asked.ids.filter((one) => receipts[one]).map((one) => [one, receipts[one]])) })
    sent.push(...asked)
    return Response.json({ data: expo ? expo(asked) : asked.map((message) => ({ status: 'ok', id: `ticket-${message.to}` })) })
  }
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const call = async (path, body, key = process.env.ADMIN_API_KEY) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/admin/announcements${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
      ...(body ? { body: JSON.stringify(body) } : {})
    })
    return { status: res.status, ...(await res.json()) }
  }
  try {
    await run({ call, sent, db: db.db })
  } finally {
    globalThis.fetch = realFetch
    db.restore()
    await new Promise((resolve) => server.close(resolve))
  }
}

test('without the admin key nobody sees or sends anything', async () => {
  await withApi(async ({ call, sent }) => {
    assert.equal((await call('', undefined, 'wrong')).status, 401)
    assert.equal((await call('/test', { ...words, personId: owner }, '')).status, 401)
    assert.equal((await call('/send', { ...words, people: 2 }, 'wrong')).status, 401)
    assert.equal(sent.length, 0)
  })
})

test('the page says who would get it: open accounts with notifications on, never their push addresses', async () => {
  await withApi(async ({ call }) => {
    const answer = await call('')
    assert.deepEqual([answer.ready, answer.people, answer.phones, answer.browsers], [true, 2, 2, 0])
    assert.deepEqual(answer.list.map((person) => person.name), ['Amal', 'Member'])
    assert.ok(!JSON.stringify(answer).includes('ExponentPushToken'))
  })
})

test('first to the owner, then to everyone once, and the words that went out are kept', async () => {
  await withApi(async ({ call, sent, db }) => {
    const early = await call('/send', { ...words, people: 2 })
    assert.deepEqual([early.status, early.code, sent.length], [409, 'TRY_FIRST', 0])

    const tried = await call('/test', { ...words, personId: owner })
    assert.equal(tried.announcement.status, 'sent')
    assert.deepEqual(sent.map((message) => message.to), [phone('owner')])
    assert.equal(sent[0].data.event, 'announcement')

    // Other words, or another number of people than the one confirmed: not yet.
    assert.equal((await call('/send', { ...words, title: 'Something else', people: 2 })).code, 'TRY_FIRST')
    const changed = await call('/send', { ...words, people: 3 })
    assert.deepEqual([changed.status, changed.code, changed.details], [409, 'AUDIENCE_CHANGED', { people: 2 }])
    assert.equal(sent.length, 1)

    const all = await call('/send', { ...words, people: 2 })
    assert.deepEqual([all.announcement.people, all.announcement.accepted, all.announcement.status], [2, 2, 'sent'])
    assert.deepEqual(sent.slice(1).map((message) => message.to), [phone('owner'), phone('member')])

    // The same words again, also with other spaces and capitals.
    const again = await call('/send', { title: ' film  NIGHT ', body: words.body, people: 2 })
    assert.deepEqual([again.status, again.code, sent.length], [409, 'ALREADY_SENT', 3])

    const { history } = await call('')
    assert.deepEqual(history.map((one) => one.audience).sort(), ['everyone', 'test'])
    assert.deepEqual(db.audit_logs.map((row) => row.action), ['admin.announcement_test', 'admin.announcement_send'])
    // It isn't the daily reminder, and doesn't count as one.
    assert.ok(!db.audit_logs.some((row) => row.action === 'job.daily_reminders'))
  })
})

test('a send that Google refuses for everyone is no try-out, and says why', async () => {
  const refused = (messages) => messages.map(() => ({ status: 'error', details: { error: 'InvalidCredentials' } }))
  await withApi(async ({ call, sent }) => {
    const { announcement } = await call('/test', { ...words, personId: owner })
    assert.deepEqual([announcement.status, announcement.accepted, announcement.errors], ['failed', 0, { InvalidCredentials: 1 }])
    assert.equal((await call('/send', { ...words, people: 2 })).code, 'TRY_FIRST')
    assert.equal(sent.length, 1)
  }, { expo: refused })
})

test('a try-out that reached only a browser, because Google has no key for the phones, opens nothing for everyone', async () => {
  await withApi(async ({ call, db }) => {
    await call('/test', { ...words, personId: owner })
    Object.assign(db.announcements[0], { accepted: 1, refused: 1, errors: { InvalidCredentials: 1 }, tickets: [] })
    assert.equal((await call('')).history[0].arrived, false)
    assert.equal((await call('/send', { ...words, people: 2 })).code, 'TRY_FIRST')
  })
})

test('the receipt has the last word: taken, refused by Google, or still on its way', async () => {
  const receipts = {}
  await withApi(async ({ call, db }) => {
    const { announcement } = await call('/test', { ...words, personId: owner })
    assert.equal(announcement.canCheck, true)
    db.announcements[0].id = 7 // The database numbers its rows; the one in memory doesn't.
    const waiting = await call('/7/check', {})
    assert.deepEqual(waiting.announcement.receipts, { ok: 0, refused: 0, waiting: 1, errors: {} })

    receipts[`ticket-${phone('owner')}`] = { status: 'error', details: { error: 'InvalidCredentials' } }
    const answered = await call('/7/check', {})
    assert.deepEqual(answered.announcement.receipts, { ok: 0, refused: 1, waiting: 0, errors: { InvalidCredentials: 1 } })
    assert.equal(answered.announcement.canCheck, false)
    assert.equal((await call('/send', { ...words, people: 2 })).code, 'TRY_FIRST')
    assert.equal((await call('/8/check', {})).status, 404)
  }, { receipts })
})

test('bad words and unreachable people are refused before anything is sent', async () => {
  await withApi(async ({ call, sent }) => {
    assert.equal((await call('/test', { title: '  ', body: 'x', personId: owner })).status, 400)
    assert.equal((await call('/test', { title: 'x'.repeat(61), body: 'x', personId: owner })).status, 400)
    assert.equal((await call('/test', { title: 'x', body: 'x'.repeat(181), personId: owner })).status, 400)
    assert.equal((await call('/test', { ...words, personId: paused })).code, 'NOT_REACHABLE')
    assert.equal(sent.length, 0)
  })
})

test('before the table exists the page works, says so and sends nothing', async () => {
  await withApi(async ({ call, sent }) => {
    const answer = await call('')
    assert.deepEqual([answer.ready, answer.people, answer.history], [false, 2, []])
    const refused = await call('/test', { ...words, personId: owner })
    assert.deepEqual([refused.status, refused.code, sent.length], [409, 'ANNOUNCEMENTS_NOT_READY', 0])
  }, { table: false })
})

test('the migration: one send of the same words to everyone, any number of try-outs, and only the API reads it', async () => {
  const db = new PGlite()
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;')
    const migration = await readFile(new URL('../../supabase/migrations/20261231140000_announcements.sql', import.meta.url), 'utf8')
    await db.exec(migration)
    await db.exec(migration) // Safe to reapply.
    const add = (audience, status = 'sent') =>
      db.query('INSERT INTO announcements (audience, status, title, body, content_key) VALUES ($1, $2, $3, $4, $5)', [audience, status, words.title, words.body, contentKey(words.title, words.body)])
    await add('test')
    await add('test')
    await add('everyone', 'failed')
    await add('everyone', 'sending')
    await assert.rejects(add('everyone'), (error) => error.code === '23505')
    await assert.rejects(add('somebody'), /check constraint/)
    for (const role of ['anon', 'authenticated']) {
      const { rows } = await db.query(`SELECT has_table_privilege('${role}', 'public.announcements', 'SELECT') OR has_table_privilege('${role}', 'public.announcements', 'INSERT') AS result`)
      assert.equal(rows[0].result, false, role)
    }
    assert.equal((await db.query("SELECT relrowsecurity AS result FROM pg_class WHERE relname = 'announcements'")).rows[0].result, true)
  } finally {
    await db.close()
  }
})
