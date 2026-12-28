// A report has to reach the admin page (the moderation queue) and someone has to hear about it.
import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-report-queue-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
process.env.RESEND_API_KEY = 'test-only'
process.env.EMAIL_FROM = 'TwoTickets <noreply@example.com>'
process.env.APP_PUBLIC_URL = 'https://api.example.com'
delete process.env.REPORTS_EMAIL
delete process.env.ADMIN_PAGE_URL
const { supabase } = await import('../supabaseClient.js')
const { reportUser } = await import('../safetyService.js')
const { env } = await import('../config/env.js')

const reporter = '00000000-0000-4000-8000-000000000001'
const reported = '00000000-0000-4000-8000-000000000002'

async function withStubs({ queueError = null, mail = () => new Response('{}', { status: 200 }) }, run) {
  const original = { from: supabase.from, fetch: globalThis.fetch }
  const inserts = []
  const emails = []
  supabase.from = (table) => {
    const query = {
      insert: (values) => (inserts.push({ table, values }), query),
      maybeSingle: async () => ({ data: { id: reported, is_active: true }, error: null }),
      single: async () => ({ data: { id: 7, status: 'open', created_at: '2026-12-23T00:00:00Z' }, error: null }),
      then: (resolve, reject) => Promise.resolve({ data: null, error: table === 'moderation_queue' ? queueError : null }).then(resolve, reject)
    }
    for (const step of ['select', 'eq']) query[step] = () => query
    return query
  }
  globalThis.fetch = async (url, init) => (emails.push({ url: String(url), ...JSON.parse(init.body) }), mail())
  try {
    await run({ inserts, emails, settle: () => new Promise((resolve) => setImmediate(resolve)) })
  } finally {
    supabase.from = original.from
    globalThis.fetch = original.fetch
  }
}

test('a report joins the queue and support hears about it, without saying who or what', () =>
  withStubs({}, async ({ inserts, emails, settle }) => {
    const saved = await reportUser(reporter, reported, 'fake_profile', 'They sent me something private')
    assert.equal(saved.id, 7)
    assert.deepEqual(inserts.find((i) => i.table === 'moderation_queue').values, { report_id: 7, status: 'open' })
    await settle()
    assert.equal(emails.length, 1)
    assert.equal(emails[0].to, 'support@ariyoo.app')
    assert.equal(emails[0].subject, 'TwoTickets report 7 (fake profile)')
    // The admin page left Render: the link has to open the one on ariyoo.app.
    assert.match(emails[0].html, /within 24 hours[\s\S]*href="https:\/\/ariyoo\.app\/twotickets-admin\/"/)
    assert.doesNotMatch(JSON.stringify(emails[0]), new RegExp(`${reporter}|${reported}|private`))
  }))

test('on Supabase the worker is told to wait for the email, which goes out after the reply', async () => {
  let deliver
  const waited = []
  globalThis.EdgeRuntime = { waitUntil: (work) => waited.push(work) }
  try {
    await withStubs({ mail: () => new Promise((resolve) => { deliver = () => resolve(new Response('{}', { status: 200 })) }) }, async ({ emails }) => {
      assert.equal((await reportUser(reporter, reported, 'spam')).id, 7)
      assert.equal(waited.length, 1)
      assert.equal(await Promise.race([waited[0].then(() => 'finished'), new Promise((resolve) => setImmediate(() => resolve('waiting')))]), 'waiting')
      deliver()
      await waited[0]
      assert.equal(emails.length, 1)
    })
  } finally {
    delete globalThis.EdgeRuntime
  }
})

test('a report about someone under 18 is marked urgent', () =>
  withStubs({}, async ({ emails, settle }) => {
    await reportUser(reporter, reported, 'underage')
    await settle()
    assert.match(emails[0].subject, /^URGENT: /)
    assert.match(emails[0].html, /within 2 hours/)
  }))

test('a report that misses the queue is an error, not a silent loss', () =>
  withStubs({ queueError: { code: '08006', message: 'connection failure' } }, async ({ emails, settle }) => {
    await assert.rejects(reportUser(reporter, reported, 'spam'), (err) => err.code === '08006')
    await settle()
    assert.equal(emails.length, 0)
  }))

test('a failed alert email never fails the report', () =>
  withStubs({ mail: () => new Response('provider down', { status: 500 }) }, async ({ settle }) => {
    assert.equal((await reportUser(reporter, reported, 'spam')).id, 7)
    await settle()
  }))

test('with a Telegram bot set up, the owner gets a message too, without saying who or what', async () => {
  Object.assign(env, { TELEGRAM_BOT_TOKEN: '123456:TEST-token-not-real', TELEGRAM_CHAT_ID: '42' })
  const ok = () => new Response('{"ok":true}', { status: 200 })
  try {
    await withStubs({ mail: ok }, async ({ emails: sent, settle }) => {
      await reportUser(reporter, reported, 'underage', 'They sent me something private')
      await settle()
      const messages = sent.filter((one) => one.url.startsWith('https://api.telegram.org/'))
      assert.equal(sent.length, 2)
      assert.equal(messages.length, 1)
      assert.equal(messages[0].chat_id, '42')
      assert.equal(messages[0].text, 'URGENT: TwoTickets report 7 (underage)\nReview it within 2 hours: https://ariyoo.app/twotickets-admin/')
      assert.doesNotMatch(JSON.stringify(messages[0]), new RegExp(`${reporter}|${reported}|private`))
    })
  } finally {
    delete env.TELEGRAM_BOT_TOKEN
    delete env.TELEGRAM_CHAT_ID
  }
})

test('a refused email does not stop the Telegram message, and neither fails the report', async () => {
  Object.assign(env, { TELEGRAM_BOT_TOKEN: '123456:TEST-token-not-real', TELEGRAM_CHAT_ID: '42' })
  try {
    await withStubs({ mail: () => new Response('{"ok":false}', { status: 400 }) }, async ({ emails: sent, settle }) => {
      assert.equal((await reportUser(reporter, reported, 'spam')).id, 7)
      await settle()
      assert.deepEqual(sent.map((one) => new URL(one.url).host).sort(), ['api.resend.com', 'api.telegram.org'])
    })
  } finally {
    delete env.TELEGRAM_BOT_TOKEN
    delete env.TELEGRAM_CHAT_ID
  }
})
