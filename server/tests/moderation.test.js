// What the owner sees and can do on /admin when someone is reported or asks to be verified.
import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
process.env.ADMIN_API_KEY = 'test-only-admin-key-0123456789'
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')

const id = (n) => `00000000-0000-4000-8000-00000000000${n}`
const ASHA = id(1), BEN = id(2), CARA = id(3), DEV = id(4)
const at = (minute) => new Date(Date.UTC(2026, 11, 24, 10, minute)).toISOString()

/** An in-memory stand-in for the tables and the photo bucket these routes use. */
async function withAdmin(run) {
  const person = (userId, name, more = {}) => ({
    id: userId, display_name: name, email: `${name}@example.com`, age: 30, country: 'India', bio: `${name} here`, gender: 'female',
    prompts: [{ key: 'quote', answer: 'I drink your milkshake' }], photo_url: `https://photos.example/${name}.jpg`, top_movie_ids: [], hated_movie_ids: [],
    is_active: true, deleted_at: null, verification_status: 'unverified', email_verified_at: at(0), created_at: at(0), ...more
  })
  const db = {
    users: [person(ASHA, 'Asha'), person(BEN, 'Ben'), person(CARA, 'Cara', { verification_status: 'pending' }), person(DEV, 'Dev', { verification_status: 'pending', deleted_at: at(5), display_name: 'Deleted user', photo_url: null })],
    reports: [
      { id: 1, reporter_id: ASHA, reported_id: BEN, reason: 'spam', details: 'Asked for money. '.repeat(20), status: 'open', created_at: at(1) },
      { id: 2, reporter_id: CARA, reported_id: BEN, reason: 'harassment', details: '', status: 'reviewed', created_at: at(2) },
      { id: 3, reporter_id: BEN, reported_id: CARA, reason: 'underage', details: 'Looks 15', status: 'open', created_at: at(3) },
      { id: 4, reporter_id: ASHA, reported_id: DEV, reason: 'other', details: '', status: 'open', created_at: at(4) }
    ],
    moderation_queue: [
      { id: 11, report_id: 1, status: 'open', created_at: at(1) }, { id: 12, report_id: 2, status: 'resolved', created_at: at(2) },
      { id: 13, report_id: 3, status: 'open', created_at: at(3) }, { id: 14, report_id: 4, status: 'open', created_at: at(4) }
    ],
    matches: [{ id: 'm1', user_a: ASHA, user_b: BEN }], conversations: [{ id: 'c1', match_id: 'm1' }],
    messages: [
      { id: 1, conversation_id: 'c1', sender_id: ASHA, body: 'Hi!', created_at: at(0) }, { id: 2, conversation_id: 'c1', sender_id: BEN, body: 'Send me 500 rupees', created_at: at(1) },
      { id: 3, conversation_id: 'other', sender_id: CARA, body: 'someone else’s words', created_at: at(1) }
    ],
    profile_photos: [{ user_id: BEN, url: 'x' }, { user_id: ASHA, url: 'y' }], audit_logs: []
  }
  const files = { [`${BEN}/1.jpg`]: true, [`${ASHA}/2.jpg`]: true }
  const from = (table) => {
    const filters = []
    let change = null, sort = null, limit = Infinity
    const kept = () => {
      let rows = (db[table] ||= []).filter((row) => filters.every((keep) => keep(row)))
      if (sort) rows = [...rows].sort((a, b) => (a[sort.key] < b[sort.key] ? -1 : 1) * (sort.ascending ? 1 : -1))
      return rows.slice(0, limit)
    }
    const run = () => {
      const rows = kept()
      if (change?.update) for (const row of rows) Object.assign(row, change.update)
      if (change?.remove) db[table] = db[table].filter((row) => !rows.includes(row))
      return { data: change?.insert || rows, count: rows.length, error: null }
    }
    const query = {
      select: () => query,
      eq: (key, value) => (filters.push((row) => row[key] === value), query),
      in: (key, values) => (filters.push((row) => values.includes(row[key])), query),
      is: (key, value) => (filters.push((row) => (row[key] ?? null) === value), query),
      order: (key, { ascending = true } = {}) => ((sort ||= { key, ascending }), query),
      limit: (n) => ((limit = n), query),
      range: () => query,
      update: (values) => ((change = { update: values }), query),
      delete: () => ((change = { remove: true }), query),
      insert: (values) => (db[table] ||= []).push(values) && ((change = { insert: values }), query),
      maybeSingle: async () => ({ data: run().data[0] || null, error: null }),
      single: async () => ({ data: run().data[0] || null, error: null }),
      then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject)
    }
    return query
  }
  const storage = { from: () => ({
    list: async (folder) => ({ data: Object.keys(files).filter((f) => f.startsWith(`${folder}/`)).map((f) => ({ name: f.split('/')[1] })), error: null }),
    remove: async (paths) => (paths.forEach((path) => delete files[path]), { data: [], error: null })
  }) }
  const original = { from: supabase.from, storage: Object.getOwnPropertyDescriptor(supabase, 'storage') }
  supabase.from = from
  Object.defineProperty(supabase, 'storage', { value: storage, configurable: true, writable: true })
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const call = async (method, path, body, key = process.env.ADMIN_API_KEY) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/admin${path}`, { method, headers: { 'x-admin-key': key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }
  try {
    await run({ db, files, call })
  } finally {
    supabase.from = original.from
    if (original.storage) Object.defineProperty(supabase, 'storage', original.storage)
    else delete supabase.storage
    await new Promise((resolve) => server.close(resolve))
  }
}

const waiting = async (call) => (await call('GET', '/moderation/queue?status=open')).body.items

test('a report shows who it is about, in full, child safety first and then the longest waiting', () =>
  withAdmin(async ({ call }) => {
    const items = await waiting(call)
    assert.deepEqual(items.map((i) => i.id), [13, 11, 14])
    const spam = items[1]
    assert.deepEqual(
      [spam.reported.name, spam.reported.age, spam.reported.country, spam.reported.photoUrl, spam.reported.bio, spam.reported.prompts[0].question],
      ['Ben', 30, 'India', 'https://photos.example/Ben.jpg', 'Ben here', 'A line I quote way too often']
    )
    assert.equal(spam.report.details.length, 'Asked for money. '.repeat(20).length, 'every word of it')
    assert.deepEqual([spam.reported.reports, spam.reported.reporters], [2, 2], 'an earlier, closed report counts')
    assert.equal(spam.reporter.name, 'Asha')
    assert.deepEqual([items[2].reported.name, items[2].reported.deleted], ['Deleted account', true])
    assert.doesNotMatch(JSON.stringify(items), /@example\.com|rupees/, 'no email addresses, and no messages until they are asked for')
  }))

test('a report being looked at stays on the page until it is closed', () =>
  withAdmin(async ({ db, call }) => {
    assert.equal((await call('PATCH', '/moderation/11', { status: 'reviewing' })).status, 200)
    const item = (await waiting(call)).find((i) => i.id === 11)
    assert.equal(item?.status, 'reviewing')
    assert.equal(db.reports[0].status, 'open')
    await call('PATCH', '/moderation/11', { status: 'resolved' })
    assert.equal((await waiting(call)).some((i) => i.id === 11), false)
    assert.equal(db.reports[0].status, 'reviewed')
  }))

test('the chat of a report opens on request, only that chat, and each look is logged', () =>
  withAdmin(async ({ db, call }) => {
    const { chat } = (await call('GET', '/moderation/11/chat')).body
    assert.deepEqual(chat.messages.map((m) => [m.from, m.text]), [['reporter', 'Hi!'], ['reported', 'Send me 500 rupees']])
    assert.deepEqual((await call('GET', '/moderation/13/chat')).body.chat.messages, [], 'they never matched: nothing to show')
    assert.deepEqual(db.audit_logs.map((l) => [l.action, l.resource_id]), [['admin.report_chat_view', '1'], ['admin.report_chat_view', '3']])
    for (const path of ['/moderation/99/chat', '/moderation/x/chat']) assert.equal((await call('GET', path)).status, 404)
    assert.equal((await call('GET', '/moderation/11/chat', undefined, 'wrong-key')).status, 401)
  }))

test('taking a photo down removes the file itself, and only that person’s', () =>
  withAdmin(async ({ db, files, call }) => {
    assert.equal((await call('DELETE', `/users/${BEN}/photo`)).status, 200)
    assert.deepEqual(Object.keys(files), [`${ASHA}/2.jpg`])
    assert.equal(db.users.find((u) => u.id === BEN).photo_url, null)
    assert.equal(db.users.find((u) => u.id === ASHA).photo_url, 'https://photos.example/Asha.jpg')
    assert.deepEqual(db.profile_photos.map((p) => p.user_id), [ASHA])
    assert.equal(db.users.find((u) => u.id === BEN).is_active, true, 'the account stays open')
    assert.ok(db.audit_logs.some((l) => l.action === 'admin.photo_remove' && l.resource_id === BEN))
    for (const who of [DEV, 'nobody']) assert.equal((await call('DELETE', `/users/${who}/photo`)).status, 404)
  }))

test('people waiting to be verified are listed until they get an answer', () =>
  withAdmin(async ({ db, call }) => {
    const list = async () => (await call('GET', '/verifications')).body.people
    assert.deepEqual((await list()).map((p) => p.name), ['Cara'], 'not someone who deleted their account since')
    assert.equal((await call('PATCH', `/users/${CARA}/verification`, { status: 'verified' })).status, 200)
    assert.deepEqual(await list(), [])
    assert.equal(db.users.find((u) => u.id === CARA).verification_status, 'verified')
    assert.ok(db.audit_logs.some((l) => l.action === 'admin.verification_update' && l.metadata.status === 'verified'))
  }))
