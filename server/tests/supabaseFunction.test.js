import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

// The app as the Supabase function runs it (server/edge.js), against a stand-in for Supabase's HTTP APIs.
const calls = []
const counts = new Map()
let friend = null
const supabase = http.createServer((req, res) => {
  let body = ''
  req.on('data', (chunk) => (body += chunk)).on('end', () => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    calls.push({ method: req.method, path, body, apikey: Boolean(req.headers.apikey) })
    if (path === '/rest/v1/rpc/rate_limit_hit') {
      const { p_key } = JSON.parse(body)
      counts.set(p_key, (counts.get(p_key) || 0) + 1)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify([{ total_hits: counts.get(p_key), resets_at: new Date(Date.now() + 900000).toISOString() }]))
    }
    if (path.startsWith('/realtime/v1/api/broadcast/')) return res.writeHead(202).end()
    // One member who can be asked to be film friends, while a test needs them. maybeSingle() asks for one object.
    if (friend && path === '/rest/v1/users') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify(String(req.headers.accept).includes('vnd.pgrst.object') ? friend : [friend]))
    }
    if (friend && path === '/rest/v1/film_friends' && req.method === 'POST') {
      res.writeHead(201, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify([{ friend_id: friend.id }]))
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end('[]')
  })
})
supabase.on('upgrade', (req, socket) => { calls.push({ method: 'UPGRADE', path: req.url }); socket.destroy() })
await new Promise((resolve) => supabase.listen(0, '127.0.0.1', resolve))
const supabaseUrl = `http://127.0.0.1:${supabase.address().port}`

process.env.SUPABASE_URL = supabaseUrl
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests-0123456789'
process.env.JWT_REFRESH_SECRET = 'test-only-refresh-secret-for-tests-0123456789'
process.env.OMDB_API_KEY = 'test-omdb-key'
process.env.AUTH_RATE_LIMIT_MAX = '2'
// A function secret wins over the host's default.
process.env.APP_PUBLIC_URL = 'https://example.org'
delete process.env.NODE_ENV
delete process.env.TRUST_PROXY

const { useSupabaseHost } = await import('../lib/host.js')
useSupabaseHost()
const { env } = await import('../config/env.js')
const { createApp } = await import('../createApp.js')
const { omdbPosterUrl } = await import('../lib/films/omdbPosters.js')
const { authRateLimiter } = await import('../middleware/security.js')
const { broadcastChatEvent } = await import('../services/realtimeService.js')

test.after(() => new Promise((resolve) => supabase.close(resolve)))

async function listen(app) {
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

test('runs in production, behind a proxy, with the secrets it is given', () => {
  assert.equal(env.NODE_ENV, 'production')
  assert.equal(env.TRUST_PROXY, 1)
  assert.equal(env.APP_PUBLIC_URL, 'https://example.org')
  assert.equal(env.API_PUBLIC_URL, `${supabaseUrl}/functions/v1`)
})

test('serves the API and no web pages; poster links point at the function', async () => {
  const app = createApp()
  // /functions/v1/api/v1/posters/… on Supabase reaches the function as /api/v1/posters/…
  assert.match(omdbPosterUrl('tt0111161'), new RegExp(`^${supabaseUrl}/functions/v1/api/v1/posters/tt0111161\\.jpg\\?s=`))
  const { server, base } = await listen(app)
  try {
    assert.equal((await fetch(`${base}/api/v1/health/live`)).status, 200)
    const page = await fetch(`${base}/admin`)
    assert.equal(page.status, 404)
    assert.match(page.headers.get('content-type'), /application\/json/)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('sign-in attempts are counted in the database, where every worker sees them', async () => {
  const express = (await import('express')).default
  const app = express()
  app.use(express.json())
  app.post('/login', authRateLimiter({ name: 'test-sign-in' }), (_req, res) => res.json({ ok: true }))
  const { server, base } = await listen(app)
  const login = (email) => fetch(`${base}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'x' }) }).then((r) => r.status)
  try {
    assert.deepEqual([await login('a@example.com'), await login('a@example.com'), await login('a@example.com')], [200, 200, 429])
    const hits = calls.filter((call) => call.path === '/rest/v1/rpc/rate_limit_hit')
    // Two limits per attempt (per address and email, then per address); a refused attempt stops at the first.
    assert.equal(hits.length, 5)
    assert.ok(hits.every((call) => call.apikey && !call.body.includes('example.com') && !call.body.includes('127.0.0.1')))
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('people who reach the function through the same Supabase machine have their own sign-in limits', async () => {
  const { server, base } = await listen(createApp())
  // The headers as Supabase sends them when the function runs near the visitor (seen on 25 Dec 2026).
  const attempt = async (visitor, extra = {}) => {
    const from = calls.length
    const headers = { 'Content-Type': 'application/json', 'cf-connecting-ip': visitor, 'x-forwarded-for': `${visitor},${visitor}, 3.2.51.21`, ...extra }
    const body = JSON.stringify({ email: 'nobody@example.com', password: 'not-the-password' })
    const { status } = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers, body })
    return { status, keys: calls.slice(from).filter((call) => call.path === '/rest/v1/rpc/rate_limit_hit').map((call) => JSON.parse(call.body).p_key) }
  }
  try {
    const first = await attempt('49.36.10.2')
    const second = await attempt('49.36.10.3')
    assert.deepEqual([first.status, second.status], [401, 401])
    assert.equal(new Set([...first.keys, ...second.keys]).size, 4)
    // The same person again, now with made-up addresses in the headers a visitor can write.
    const again = await attempt('49.36.10.2', { 'x-real-ip': '203.0.113.8', 'true-client-ip': '203.0.113.9', 'x-client-ip': '203.0.113.10' })
    assert.deepEqual(again.keys, first.keys)
    assert.equal((await attempt('49.36.10.2')).status, 429)
    assert.equal((await attempt('49.36.10.4')).status, 401)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('the same person asking again rings a phone once a day, whichever worker answers', async () => {
  const { databaseRateLimitStore } = await import('../lib/rateLimitStore.js')
  const { addFriendByCode } = await import('../services/friendsService.js')
  const rings = () => calls.filter((call) => call.path === '/rest/v1/push_tokens').length
  const settled = async (work) => { await work; await new Promise((resolve) => setTimeout(resolve, 60)) }
  const asker = '00000000-0000-4000-8000-00000000000a'
  friend = { id: '00000000-0000-4000-8000-00000000000b', deleted_at: null, is_active: true }
  try {
    await settled(addFriendByCode(asker, 'TTBEN22222'))
    assert.equal(rings(), 1)
    await settled(addFriendByCode(asker, 'TTBEN22222'))
    assert.equal(rings(), 1, 'the second time in a day stays quiet')
    const counted = calls.filter((call) => call.path === '/rest/v1/rpc/rate_limit_hit').map((call) => JSON.parse(call.body)).filter((hit) => hit.p_window_ms === 86400000)
    assert.equal(counted.length, 2)
    // Another worker has an empty memory and reaches the same count.
    const elsewhere = databaseRateLimitStore({ name: 'friend-request', secret: env.JWT_SECRET, database: (await import('../supabaseClient.js')).supabase })
    elsewhere.init({ windowMs: 86400000 })
    assert.equal((await elsewhere.increment(`${asker} ${friend.id}`)).totalHits, 3)
  } finally {
    friend = null
  }
})

test('a chat signal is one HTTP request, with no connection left open', async () => {
  calls.length = 0
  await broadcastChatEvent('conversation-1', 'message')
  assert.deepEqual(calls.map((call) => `${call.method} ${call.path}`), ['POST /realtime/v1/api/broadcast/chat:conversation-1/events/message'])
  assert.equal(calls[0].apikey, true)
  // No message content: listeners only learn that something changed.
  assert.deepEqual(Object.keys(JSON.parse(calls[0].body)), ['at'])
  // A failure is logged, never thrown: the message is saved already.
  await broadcastChatEvent('conversation-1', 'no such event?')
  await broadcastChatEvent('', 'message')
  assert.equal(calls.length, 2)
})

test('an answer waits until the upload has been read, because Supabase delivers none before that', async (t) => {
  const { server, base } = await listen(createApp())
  t.after(() => new Promise((resolve) => server.close(resolve)))
  // Sends part of an upload, sees whether an answer comes, then sends the rest.
  const upload = (path, type, size, { first = size / 2, finish = true } = {}) => new Promise((resolve, reject) => {
    let sentAll = false
    const req = http.request(`${base}${path}`, { method: 'POST', headers: { 'content-type': type, 'content-length': size } })
    req.on('error', reject).on('response', (res) => {
      res.resume()
      res.on('end', () => resolve({ status: res.statusCode, waited: sentAll })).on('error', reject)
    })
    req.write('A'.repeat(first))
    if (finish) setTimeout(() => { sentAll = true; req.end('A'.repeat(size - first)) }, 150)
  })
  // Nobody reads a body of this type; the second is refused for its size before it is read.
  assert.deepEqual(await upload('/api/v1/auth/refresh', 'text/plain', 300 * 1024), { status: 400, waited: true })
  assert.deepEqual(await upload('/api/v1/users/avatar', 'application/json', 5 * 1024 * 1024), { status: 413, waited: true })
  // An upload far beyond anything the app sends isn't read to its end.
  assert.deepEqual(await upload('/api/v1/auth/refresh', 'text/plain', 40 * 1024 * 1024, { first: 18 * 1024 * 1024, finish: false }), { status: 400, waited: false })
  // Nothing to wait for: no body, or one that was read.
  const started = Date.now()
  assert.equal((await fetch(`${base}/api/v1/health/live`)).status, 200)
  assert.equal((await fetch(`${base}/api/v1/auth/refresh`, { method: 'POST' })).status, 400)
  assert.equal((await fetch(`${base}/api/v1/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 400)
  assert.ok(Date.now() - started < 1000)
  // Someone who goes away halfway doesn't take the server down.
  await new Promise((resolve) => {
    const gone = http.request(`${base}/api/v1/auth/refresh`, { method: 'POST', headers: { 'content-type': 'text/plain', 'content-length': 300 * 1024 } })
    gone.on('error', resolve).on('close', resolve)
    gone.write('A'.repeat(100 * 1024), () => setTimeout(() => gone.destroy(), 30))
  })
  assert.equal((await fetch(`${base}/api/v1/health/live`)).status, 200)
})
