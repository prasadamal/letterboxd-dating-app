const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
// `world`: what else the app finds around it (a browser's document and navigator; its own clock).
function client(fetch, world = {}) {
  let clears = 0
  let accessToken = 'old', refreshToken = 'refresh'
  const session = { getAccessToken: async () => accessToken, getRefreshToken: async () => refreshToken, clearTokens: async () => { clears++ }, saveTokens: async (access, refresh) => { accessToken = access; refreshToken = refresh } }
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/api.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  vm.runInNewContext(code, { exports, require: name => name === 'expo-constants' ? { default: {} } : session, process: { env: { EXPO_PUBLIC_API_URL: 'https://api.test/api' } }, __DEV__: false, fetch, AbortController, setTimeout: hurry, clearTimeout, ...world })
  return { ...exports, clears: () => clears }
}
// The pauses between two knocks pass at once; the time limits of a request (over a minute) never run out.
const hurry = (fn, ms) => (ms > 60_000 ? undefined : setTimeout(fn, 0))
const response = (status, body = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }), json: async () => body })
// What the host answers in the server's place.
const page = (status) => ({ status, ok: status >= 200 && status < 300, headers: new Headers({ 'content-type': 'text/html' }), json: async () => { throw new SyntaxError('JSON Parse error: Unexpected character: <') } })
/** The host with our server asleep behind it: the first `refusals` visitors get its own answer, then the server is up. */
function sleeping(refusals, hostSays) {
  const calls = []
  const fetch = async (url, options) => {
    calls.push(`${options.method || 'GET'} ${url.replace('https://api.test/api', '')}`)
    return calls.length <= refusals ? hostSays() : response(200, { ok: true })
  }
  return { fetch, calls }
}
test('offline refresh preserves saved credentials', async () => {
  const api = client(async url => { if (url.endsWith('/refresh')) throw new Error('offline'); return response(401) })
  await assert.rejects(api.apiFetch('/auth/me'), error => error.code === 'NETWORK' && error.status === 0)
  assert.equal(api.clears(), 0)
})
test('temporary server refresh failure preserves credentials', async () => {
  const api = client(async url => response(url.endsWith('/refresh') ? 503 : 401))
  await assert.rejects(api.apiFetch('/auth/me'), error => error.status === 503)
  assert.equal(api.clears(), 0)
})
test('rejected refresh clears saved credentials', async () => {
  const api = client(async () => response(401))
  await assert.rejects(api.apiFetch('/auth/me'), error => error.status === 401)
  assert.equal(api.clears(), 1)
})
test('a rejected refresh tells the app the session ended; a server hiccup does not', async () => {
  let ended = 0
  const rejected = client(async () => response(401))
  rejected.onSessionExpired(() => { ended++ })
  await assert.rejects(rejected.apiFetch('/auth/me'), error => error.status === 401)
  assert.equal(ended, 1, 'the app drops the signed-in state and shows the welcome screen')
  const hiccup = client(async url => response(url.endsWith('/refresh') ? 503 : 401))
  hiccup.onSessionExpired(() => { ended++ })
  await assert.rejects(hiccup.apiFetch('/auth/me'), error => error.status === 503)
  assert.equal(ended, 1, 'a temporary failure keeps the member signed in')
})
test('simultaneous expired requests share a single refresh', async () => {
  let refreshes = 0
  const api = client(async (url, options) => {
    if (url.endsWith('/refresh')) { refreshes++; await new Promise(resolve => setTimeout(resolve, 10)); return response(200, { token: 'new', refreshToken: 'next' }) }
    return options.headers.Authorization === 'Bearer new' ? response(200, { ok: true }) : response(401)
  })
  const results = await Promise.all([api.apiFetch('/users/profile'), api.apiFetch('/auth/me')])
  assert.ok(results.every(result => result.ok))
  assert.equal(refreshes, 1)
})

test('logout after access expiration revokes the freshly rotated refresh token', async () => {
  let revoked
  const api = client(async (url, options) => {
    if (url.endsWith('/refresh')) return response(200, { token: 'new', refreshToken: 'next-refresh' })
    if (options.headers.Authorization !== 'Bearer new') return response(401)
    revoked = JSON.parse(options.body).refreshToken
    return response(200, { ok: true })
  })
  await api.apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: 'refresh', pushToken: 'ExpoPushToken[device]' }) })
  assert.equal(revoked, 'next-refresh')
})
test('wakeServer pings the health endpoint once and swallows failures', async () => {
  const urls = []
  const api = client(async url => { urls.push(url); throw new Error('no connection') })
  assert.equal(api.wakeServer(), undefined)
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.deepEqual(urls, ['https://api.test/api/health'])
})
test('a slow wake-up is not cut off after 20 seconds', async () => {
  const timers = []
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/api.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const session = { getAccessToken: async () => null, getRefreshToken: async () => null, clearTokens: async () => {}, saveTokens: async () => {} }
  vm.runInNewContext(code, { exports, require: name => name === 'expo-constants' ? { default: {} } : session, process: { env: { EXPO_PUBLIC_API_URL: 'https://api.test/api' } }, __DEV__: false, fetch: async () => response(200, {}), AbortController, setTimeout: (fn, ms) => { timers.push(ms); return 0 }, clearTimeout })
  await exports.apiFetch('/movies/daily')
  assert.ok(timers[0] >= 60000, `timeout was ${timers[0]}`)
})
test('a page in place of an answer gets plain words, never a parsing error', async () => {
  for (const status of [200, 401, 404, 502, 503]) {
    const api = client(async () => page(status))
    await assert.rejects(api.apiFetch('/movies/daily'), error => {
      assert.match(error.message, /isn’t answering right now/, `status ${status}`)
      assert.equal(error.status, 0, 'the host’s status says nothing about the member or the film')
      assert.equal(error.code, 'NO_ANSWER')
      return true
    })
    assert.equal(api.clears(), 0, `a host's ${status} signs nobody out`)
  }
  // The server's own words are kept.
  const worded = client(async () => response(409, { message: 'You already did that', code: 'TWICE' }))
  await assert.rejects(worded.apiFetch('/movies/daily'), error => error.message === 'You already did that' && error.code === 'TWICE')
})
test('the host turns the app away while the server sleeps: it knocks until the server is up, and signing in goes on', async () => {
  const host = sleeping(4, () => page(429))
  const api = client(host.fetch)
  assert.deepEqual(await api.apiFetch('/auth/google', { method: 'POST', body: '{}' }), { ok: true })
  assert.deepEqual(host.calls, ['POST /auth/google', 'GET /health', 'GET /health', 'GET /health', 'GET /health', 'POST /auth/google'])
  // Opening the app wakes the server the same way.
  const early = sleeping(2, () => page(429))
  client(early.fetch).wakeServer()
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.deepEqual(early.calls, ['GET /health', 'GET /health', 'GET /health'])
})
test('a server that stays asleep gets a few more knocks, each after a longer pause, and then the app says so', async () => {
  const pauses = []
  const host = sleeping(Infinity, () => page(429))
  const api = client(host.fetch, { setTimeout: (fn, ms) => { if (ms <= 60_000) pauses.push(ms); return hurry(fn, ms) } })
  const both = await Promise.allSettled([api.apiFetch('/movies/daily'), api.apiFetch('/friends')])
  assert.ok(both.every(({ reason }) => /isn’t answering right now/.test(reason.message)))
  assert.deepEqual(pauses, [...pauses].sort((a, b) => a - b))
  assert.equal(host.calls.filter(call => call === 'GET /health').length, pauses.length + 1, 'both wait for the same knocks')
  const total = pauses.reduce((sum, ms) => sum + ms, 0)
  assert.ok(total > 150_000 && total < 200_000, `${total} ms altogether`)
})
test('a message is never sent twice', async () => {
  const send = (api) => api.apiFetch('/messages', { method: 'POST', body: '{"text":"Hi"}' })
  // The host lost touch with the server half-way: the message may have arrived.
  const halfway = sleeping(1, () => page(502))
  await assert.rejects(send(client(halfway.fetch)), /isn’t answering right now/)
  assert.deepEqual(halfway.calls, ['POST /messages'])
  // Turned away at the door it never arrived, so it goes out once the server is up.
  for (const status of [429, 503]) {
    const door = sleeping(1, () => page(status))
    await send(client(door.fetch))
    assert.deepEqual(door.calls, ['POST /messages', 'GET /health', 'POST /messages'])
  }
  // "Too many requests" from our own server is an answer.
  const calls = []
  const limited = client(async url => { calls.push(url); return response(429, { message: 'Slow down a little', code: 'RATE_LIMITED' }) })
  await assert.rejects(send(limited), error => error.status === 429 && error.message === 'Slow down a little')
  assert.equal(calls.length, 1)
})
test('in the browser, a host that turns the app away looks like a lost connection', async () => {
  const blocked = () => { throw new TypeError('Failed to fetch') }
  const online = { document: {}, navigator: { onLine: true } }
  const host = sleeping(3, blocked)
  assert.deepEqual(await client(host.fetch, online).apiFetch('/movies/daily'), { ok: true })
  assert.deepEqual(host.calls, ['GET /movies/daily', 'GET /health', 'GET /health', 'GET /health', 'GET /movies/daily'])
  // It may have arrived, so it isn't sent again; and the internet isn't to blame.
  const message = sleeping(1, blocked)
  await assert.rejects(client(message.fetch, online).apiFetch('/messages', { method: 'POST', body: '{}' }), /isn’t answering right now/)
  assert.deepEqual(message.calls, ['POST /messages'])
  const away = sleeping(1, blocked)
  await assert.rejects(client(away.fetch, { document: {}, navigator: { onLine: false } }).apiFetch('/movies/daily'), /^Error: No connection/)
  assert.equal(away.calls.length, 1)
})
test('an answer that takes too long is not blamed on the connection', async () => {
  let calls = 0
  const never = (url, { signal }) => new Promise((resolve, reject) => { calls++; signal.addEventListener('abort', () => reject(new Error('aborted'))) })
  const api = client(never, { setTimeout: (fn) => setTimeout(fn, 0) })
  await assert.rejects(api.apiFetch('/movies/daily'), /isn’t answering right now/)
  assert.equal(calls, 1, 'a minute is long enough')
})
test('a page in place of a new token keeps the member signed in', async () => {
  for (const body of [async () => { throw new SyntaxError('<') }, async () => ({})]) {
    const api = client(async url => (url.endsWith('/refresh') ? { ...response(200), json: body } : response(401)))
    await assert.rejects(api.apiFetch('/auth/me'), error => error.status === 0 && error.code === 'REFRESH_UNAVAILABLE')
    assert.equal(api.clears(), 0)
  }
})
