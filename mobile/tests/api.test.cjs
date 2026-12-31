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
  vm.runInNewContext(code, { exports, require: name => name === 'expo-constants' ? { default: {} } : name === './secondLine' ? { ask: fetch } : session, process: { env: { EXPO_PUBLIC_API_URL: 'https://api.test/api' } }, __DEV__: false, AbortController, setTimeout: hurry, clearTimeout, ...world })
  return { ...exports, clears: () => clears, stored: () => [accessToken, refreshToken], signInAs: (access, refresh) => { accessToken = access; refreshToken = refresh } }
}
// The pauses between two knocks pass at once; the time limits of a request (over a minute) never run out.
const hurry = (fn, ms) => (ms > 60_000 ? undefined : setTimeout(fn, 0))
const response = (status, body = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }), json: async () => body })
// What a host answers in the server's place: Render, or a Wi-Fi sign-in page.
const page = (status) => ({ status, ok: status >= 200 && status < 300, headers: new Headers({ 'content-type': 'text/html' }), json: async () => { throw new SyntaxError('JSON Parse error: Unexpected character: <') } })
// Supabase's own answer is JSON as well, but it names the failure in a header, or has a status that only Supabase uses.
const supabase = (status, code) => ({ ...response(status, { code, message: 'Function failed to start (please check logs)' }), headers: new Headers({ 'content-type': 'application/json', ...(code ? { 'sb-error-code': code } : {}) }) })
/** The host while our server is away: the first `refusals` visitors get its own answer, then the server is up. */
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
test('without a connection, a question doesn’t knock at the server: it says so at once', async () => {
  const urls = []
  const api = client(async url => { urls.push(url); throw new Error('no connection') })
  await assert.rejects(api.apiFetch('/platform/status'), { code: 'NETWORK' })
  assert.deepEqual(urls, ['https://api.test/api/platform/status'])
})
test('a photo sent over a slow connection is not cut off after 20 seconds', async () => {
  const timers = []
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/api.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const session = { getAccessToken: async () => null, getRefreshToken: async () => null, clearTokens: async () => {}, saveTokens: async () => {} }
  vm.runInNewContext(code, { exports, require: name => name === 'expo-constants' ? { default: {} } : name === './secondLine' ? { ask: async () => response(200, {}) } : session, process: { env: { EXPO_PUBLIC_API_URL: 'https://api.test/api' } }, __DEV__: false, AbortController, setTimeout: (fn, ms) => { timers.push(ms); return 0 }, clearTimeout })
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
test('what Supabase says in the server’s place never reaches the member, and signs nobody out', async () => {
  const own = [[401, 'UNAUTHORIZED_NO_AUTH_HEADER'], [404, 'NOT_FOUND'], [500, 'WORKER_ERROR'], [503, 'BOOT_ERROR'], [504, 'IDLE_TIMEOUT'], [546, 'WORKER_RESOURCE_LIMIT'], [402, ''], [540, ''], [544, ''], [546, '']]
  for (const [status, code] of own) {
    const api = client(async () => supabase(status, code))
    await assert.rejects(api.apiFetch('/movies/daily'), error => {
      assert.match(error.message, /isn’t answering right now/, `${status} ${code}`)
      assert.equal(error.code, 'NO_ANSWER')
      return true
    })
    assert.equal(api.clears(), 0, `${status} ${code} signs nobody out`)
  }
  // A browser may hide the header from the app: the answer itself says whose it is.
  const hidden = (status, code, message = 'Function failed to start (please check logs)') => response(status, { code, message })
  for (const [status, code] of own.filter(([, code]) => code)) {
    const api = client(async () => hidden(status, code, code === 'NOT_FOUND' ? 'Requested function was not found' : undefined), { document: {}, navigator: { onLine: true } })
    await assert.rejects(api.apiFetch('/movies/daily'), error => error.code === 'NO_ANSWER' && /isn’t answering right now/.test(error.message), `${status} ${code}, no header`)
    assert.equal(api.clears(), 0, `${status} ${code} signs nobody out`)
  }
  const starting = sleeping(3, () => hidden(503, 'BOOT_ERROR'))
  assert.deepEqual(await client(starting.fetch).apiFetch('/auth/google', { method: 'POST', body: '{}' }), { ok: true })
  assert.deepEqual(starting.calls, ['POST /auth/google', 'GET /health', 'GET /health', 'GET /health', 'POST /auth/google'])
  // Our own server uses some of the same words, for a film or a session.
  for (const [status, code, message] of [[404, 'NOT_FOUND', 'Film not found'], [401, 'UNAUTHORIZED', 'Session ended']]) {
    const api = client(async url => (url.endsWith('/refresh') ? response(503) : hidden(status, code, message)))
    await assert.rejects(api.apiFetch('/movies/9'), error => error.status === (status === 401 ? 503 : 404))
  }
  // A copy of the server that ran out of time: reading is asked again and answered by the next copy; a message isn't sent twice.
  const reading = sleeping(1, () => supabase(546, 'WORKER_RESOURCE_LIMIT'))
  assert.deepEqual(await client(reading.fetch).apiFetch('/movies/daily'), { ok: true })
  assert.deepEqual(reading.calls, ['GET /movies/daily', 'GET /health', 'GET /movies/daily'])
  const message = sleeping(1, () => supabase(546, 'WORKER_RESOURCE_LIMIT'))
  await assert.rejects(client(message.fetch).apiFetch('/messages', { method: 'POST', body: '{}' }), /isn’t answering right now/)
  assert.deepEqual(message.calls, ['POST /messages'])
  // The server's own error keeps its words, although Supabase marks it too.
  const ours = client(async () => ({ ...response(503, { message: 'Google sign-in isn’t set up yet', code: 'NOT_SET_UP' }), headers: new Headers({ 'content-type': 'application/json; charset=utf-8', 'sb-error-code': 'EDGE_FUNCTION_ERROR' }) }))
  await assert.rejects(ours.apiFetch('/auth/google', { method: 'POST', body: '{}' }), error => error.status === 503 && error.code === 'NOT_SET_UP')
})
test('the host turns the app away while the server is away: it knocks until the server is up, and signing in goes on', async () => {
  const host = sleeping(4, () => page(429))
  const api = client(host.fetch)
  assert.deepEqual(await api.apiFetch('/auth/google', { method: 'POST', body: '{}' }), { ok: true })
  assert.deepEqual(host.calls, ['POST /auth/google', 'GET /health', 'GET /health', 'GET /health', 'GET /health', 'POST /auth/google'])
  // Opening the app wakes the server the same way: with its first question.
  const early = sleeping(2, () => page(429))
  await client(early.fetch).apiFetch('/platform/status')
  // A little more time: the second knock was answered, so no third follows.
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.deepEqual(early.calls, ['GET /platform/status', 'GET /health', 'GET /health', 'GET /platform/status'])
})
test('a server that stays away gets a few more knocks, each after a longer pause, and after a minute the app says so', async () => {
  const pauses = []
  const host = sleeping(Infinity, () => page(429))
  const api = client(host.fetch, { setTimeout: (fn, ms) => { if (ms <= 60_000) pauses.push(ms); return hurry(fn, ms) } })
  const both = await Promise.allSettled([api.apiFetch('/movies/daily'), api.apiFetch('/friends')])
  assert.ok(both.every(({ reason }) => /isn’t answering right now/.test(reason.message)))
  assert.deepEqual(pauses, [...pauses].sort((a, b) => a - b))
  assert.equal(host.calls.filter(call => call === 'GET /health').length, pauses.length + 1, 'both wait for the same knocks')
  const total = pauses.reduce((sum, ms) => sum + ms, 0)
  assert.ok(total > 45_000 && total < 75_000, `${total} ms altogether`)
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
test('an answer that stops halfway is given up as well, and asked for again when it was only reading', async () => {
  const stops = () => {
    const calls = []
    const fetch = async (url, { method = 'GET', signal }) => {
      calls.push(`${method} ${url.replace('https://api.test/api', '')}`)
      return calls.length > 1 ? response(200, { ok: true }) : { ...response(200), json: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))) }
    }
    return { calls, api: client(fetch, { setTimeout: (fn, ms) => setTimeout(fn, ms > 60_000 ? 20 : 0) }) }
  }
  const reading = stops()
  assert.deepEqual(await reading.api.apiFetch('/movies/daily'), { ok: true })
  assert.deepEqual(reading.calls, ['GET /movies/daily', 'GET /health', 'GET /movies/daily'])
  const message = stops()
  await assert.rejects(message.api.apiFetch('/messages', { method: 'POST', body: '{}' }), /isn’t answering right now/)
  assert.deepEqual(message.calls, ['POST /messages'])
})
test('a page in place of a new token keeps the member signed in', async () => {
  for (const body of [async () => { throw new SyntaxError('<') }, async () => ({})]) {
    const api = client(async url => (url.endsWith('/refresh') ? { ...response(200), json: body } : response(401)))
    await assert.rejects(api.apiFetch('/auth/me'), error => error.status === 0 && /isn’t answering right now/.test(error.message))
    assert.equal(api.clears(), 0)
  }
})
test('an answer that breaks off on the way is asked for again when it was only reading', async () => {
  const half = () => ({ ...response(200), json: async () => { throw new SyntaxError('Unexpected end of JSON input') } })
  const reading = sleeping(1, half)
  assert.deepEqual(await client(reading.fetch).apiFetch('/movies/daily'), { ok: true })
  assert.deepEqual(reading.calls, ['GET /movies/daily', 'GET /health', 'GET /movies/daily'])
  const message = sleeping(1, half)
  await assert.rejects(client(message.fetch).apiFetch('/messages', { method: 'POST', body: '{}' }), /isn’t answering right now/)
  assert.deepEqual(message.calls, ['POST /messages'])
})
test('every call asks for the server beside the database', async () => {
  const regions = []
  const api = client(async (url, options) => {
    regions.push([url.replace('https://api.test/api', ''), options.headers['x-region']])
    if (url.endsWith('/refresh')) return response(200, { token: 'new', refreshToken: 'next' })
    return options.headers.Authorization === 'Bearer new' ? response(200, {}) : response(401)
  })
  await api.apiFetch('/platform/status').catch(() => null)
  await api.apiFetch('/auth/me', { headers: { 'X-Extra': '1' } })
  assert.deepEqual(regions.map(([path]) => path), ['/platform/status', '/auth/refresh', '/platform/status', '/auth/me'])
  assert.ok(regions.every(([, region]) => region === 'ap-south-1'))
})
test('an answer about the session before neither brings it back nor ends the new one', async () => {
  for (const [name, answer] of [['a new token', response(200, { token: 'late', refreshToken: 'late-refresh' })], ['a no', response(401)]]) {
    for (const [now, next] of [['signed out', [null, null]], ['another account', ['theirs', 'their-refresh']]]) {
      let ended = 0
      const api = client(async (url, options) => {
        if (url.endsWith('/refresh')) { api.signInAs(...next); return answer }
        return options.headers.Authorization === 'Bearer late' ? response(200, { ok: true }) : response(401)
      })
      api.onSessionExpired(() => { ended++ })
      const said = await api.apiFetch('/movies/daily').catch(error => error)
      assert.deepEqual([api.stored(), api.clears(), ended], [next, 0, 0], `${name}, then ${now}`)
      // Nothing that a screen could take for "you are signed out".
      if (name === 'a no') assert.deepEqual([said.status, said.code], [0, 'SESSION_CHANGED'])
      else assert.equal(said.ok, true, 'the request that was under way still finishes as the person who made it')
    }
  }
})
test('signing out waits a few seconds for the server, not minutes', async () => {
  const waits = []
  const api = client(() => new Promise(() => {}), { setTimeout: (fn, ms) => { waits.push(ms); return hurry(fn, ms) } })
  await api.endSession('refresh', null)
  assert.ok(waits.includes(8_000))
  // No connection, or a server that says no: signing out goes on just the same.
  assert.equal(await client(async () => { throw new Error('offline') }).endSession('refresh', 'ExpoPushToken[device]'), false)
  assert.equal(await client(async () => response(500, { message: 'Broken' })).endSession('refresh', null), false)
  // It says whether the server knows: yes, or it had ended this session already.
  assert.equal(await client(async () => response(200, { ok: true })).endSession('refresh', null), true)
  assert.equal(await client(async () => response(401)).endSession('refresh', null), true)
})
test('a sign-out that finishes after the phone forgot the session still ends all of it on the server', async () => {
  const sent = []
  const api = client(async (url, options) => {
    if (url.endsWith('/refresh')) { api.signInAs(null, null); return response(200, { token: 'late', refreshToken: 'late-refresh' }) }
    sent.push([options.headers.Authorization, JSON.parse(options.body)])
    return options.headers.Authorization === 'Bearer late' ? response(200, { ok: true }) : response(401)
  })
  await api.endSession('refresh', 'ExpoPushToken[device]')
  assert.deepEqual(sent.at(-1), ['Bearer late', { refreshToken: 'refresh', pushToken: 'ExpoPushToken[device]' }])
  assert.deepEqual(api.stored(), [null, null])
})
test('a refused field is explained in a sentence, without the name the server uses for it', async () => {
  const say = async (data) => (await client(async () => response(400, data)).apiFetch('/auth/login', { method: 'POST' }).catch(error => error)).message
  assert.equal(await say({ message: 'email: Invalid email address', code: 'VALIDATION_ERROR' }), 'Invalid email address')
  assert.equal(await say({ message: 'Validation failed', code: 'VALIDATION_ERROR' }), 'Validation failed')
  assert.equal(await say({ message: 'note: kept as it is', code: 'OTHER' }), 'note: kept as it is')
})
