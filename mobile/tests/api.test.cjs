const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
function client(fetch) {
  let clears = 0
  let accessToken = 'old', refreshToken = 'refresh'
  const session = { getAccessToken: async () => accessToken, getRefreshToken: async () => refreshToken, clearTokens: async () => { clears++ }, saveTokens: async (access, refresh) => { accessToken = access; refreshToken = refresh } }
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/api.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  vm.runInNewContext(code, { exports, require: name => name === 'expo-constants' ? { default: {} } : session, process: { env: { EXPO_PUBLIC_API_URL: 'https://api.test/api' } }, __DEV__: false, fetch, AbortController, setTimeout, clearTimeout })
  return { ...exports, clears: () => clears }
}
const response = (status, body = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => body })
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
  const api = client(async url => { urls.push(url); throw new Error('server asleep') })
  assert.equal(api.wakeServer(), undefined)
  await new Promise(resolve => setTimeout(resolve, 5))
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
  const page = (status) => ({ status, ok: status >= 200 && status < 300, json: async () => { throw new SyntaxError('JSON Parse error: Unexpected character: <') } })
  for (const status of [200, 502, 503]) {
    const api = client(async () => page(status))
    await assert.rejects(api.apiFetch('/movies/daily'), error => {
      assert.match(error.message, /isn’t answering right now/, `status ${status}`)
      assert.equal(error.status, status === 200 ? 0 : status)
      return true
    })
  }
  // The server's own words are kept.
  const worded = client(async () => response(409, { message: 'You already did that', code: 'TWICE' }))
  await assert.rejects(worded.apiFetch('/movies/daily'), error => error.message === 'You already did that' && error.code === 'TWICE')
})
test('a page in place of a new token keeps the member signed in', async () => {
  for (const body of [async () => { throw new SyntaxError('<') }, async () => ({})]) {
    const api = client(async url => (url.endsWith('/refresh') ? { status: 200, ok: true, json: body } : response(401)))
    await assert.rejects(api.apiFetch('/auth/me'), error => error.status === 0 && error.code === 'REFRESH_UNAVAILABLE')
    assert.equal(api.clears(), 0)
  }
})
test('every call asks for the server beside the database', async () => {
  const regions = []
  const api = client(async (url, options) => {
    regions.push([url.replace('https://api.test/api', ''), options.headers['x-region']])
    if (url.endsWith('/refresh')) return response(200, { token: 'new', refreshToken: 'next' })
    return options.headers.Authorization === 'Bearer new' ? response(200, {}) : response(401)
  })
  api.wakeServer()
  await api.apiFetch('/auth/me', { headers: { 'X-Extra': '1' } })
  assert.deepEqual(regions.map(([path]) => path), ['/health', '/auth/me', '/auth/refresh', '/auth/me'])
  assert.ok(regions.every(([, region]) => region === 'ap-south-1'))
})
