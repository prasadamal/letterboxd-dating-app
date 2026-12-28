const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const code = (file) => ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const response = (status, body = {}) => ({ status, ok: status < 300, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body })
const KEY = 'twotickets_left_session'

/** The phone's key store, the app's real sign-in and server code, and a server that `answer` plays: [path, sign-in, body] → a response. */
function phone(answer, store = new Map()) {
  const secureStorage = { getItem: async (key) => store.get(key) ?? null, setItem: async (key, value) => { store.set(key, value) }, removeItem: async (key) => { store.delete(key) } }
  const session = { secureStorage, getAccessToken: async () => 'the next account', getRefreshToken: async () => 'the next account too', saveTokens: async () => assert.fail('the sign-in on the phone was touched'), clearTokens: async () => assert.fail('the sign-in on the phone was ended') }
  const sent = []
  const fetch = async (url, options) => {
    const call = [url.replace('https://api.test/api', ''), (options.headers.Authorization ?? '').replace('Bearer ', ''), options.body ? JSON.parse(options.body) : null]
    sent.push(call)
    return answer(...call)
  }
  const api = {}
  vm.runInNewContext(code('lib/api.ts'), { exports: api, require: (name) => (name === 'expo-constants' ? { default: {} } : name === './secondLine' ? { ask: fetch } : session), process: { env: { EXPO_PUBLIC_API_URL: 'https://api.test/api' } }, __DEV__: false, AbortController, setTimeout: (fn, ms) => (ms > 60_000 ? undefined : setTimeout(fn, 0)), clearTimeout })
  const left = {}
  vm.runInNewContext(code('lib/leftSession.ts'), { exports: left, require: (name) => (name === './api' ? api : session), JSON })
  return { ...left, sent, store, kept: () => JSON.parse(store.get(KEY) ?? 'null') }
}
const LEFT = { accessToken: 'mia', refreshToken: 'mia-refresh', pushToken: 'ExpoPushToken[phone]' }

test('a sign-out made without a connection reaches the server when the app opens next', async () => {
  let online = false
  const p = phone(async () => { if (!online) throw new Error('offline'); return response(200, { ok: true }) })
  await p.keepLeftSession(LEFT)
  await p.finishLeftSession()
  assert.deepEqual(p.kept(), LEFT, 'still no connection: kept for the next time')
  online = true
  p.sent.length = 0
  await p.finishLeftSession()
  assert.deepEqual(p.sent, [['/auth/logout', 'mia', { refreshToken: 'mia-refresh', pushToken: 'ExpoPushToken[phone]' }]], 'as the account that left, not as the one on the phone now')
  assert.equal(p.kept(), null)
  p.sent.length = 0
  await p.finishLeftSession()
  assert.deepEqual(p.sent, [], 'nothing left to say')
})

test('hours later its sign-in has run out: it is renewed once, for the farewell only', async () => {
  let breaks = true
  const p = phone(async (path, as, body) => {
    if (path === '/auth/refresh') return body.refreshToken === 'mia-refresh' ? response(200, { token: 'mia-2', refreshToken: 'mia-refresh-2' }) : response(401)
    if (as !== 'mia-2') return response(401)
    if (breaks) return response(500, { message: 'Broken' })
    return response(200, { ok: true })
  })
  await p.keepLeftSession(LEFT)
  await p.finishLeftSession()
  assert.deepEqual(p.kept(), { accessToken: 'mia-2', refreshToken: 'mia-refresh-2', pushToken: 'ExpoPushToken[phone]' }, 'broke off halfway: the next try goes on with the new ones')
  breaks = false
  await p.finishLeftSession()
  assert.deepEqual(p.sent.at(-1), ['/auth/logout', 'mia-2', { refreshToken: 'mia-refresh-2', pushToken: 'ExpoPushToken[phone]' }])
  assert.equal(p.kept(), null)
})

test('a session the server has ended by itself is not asked about for ever', async () => {
  const p = phone(async () => response(401))
  await p.keepLeftSession(LEFT)
  await p.finishLeftSession()
  assert.equal(p.kept(), null)
})

test('signing in waits for a farewell under way, then drops what is left of it', async () => {
  let answer
  const p = phone(() => new Promise((resolve) => (answer = resolve)))
  await p.keepLeftSession(LEFT)
  p.finishLeftSession()
  const steps = []
  const signedIn = p.forgetLeftSession().then(() => steps.push('registered'))
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.deepEqual(steps, [], 'the farewell is still on its way')
  answer(response(200, { ok: true }))
  await signedIn
  assert.deepEqual(steps, ['registered'])

  await p.keepLeftSession(LEFT)
  await p.forgetLeftSession()
  assert.equal(p.kept(), null)
})

test('what the phone kept and can no longer read does not stop the app', async () => {
  const p = phone(async () => assert.fail('nothing to send'))
  p.store.set(KEY, '{"accessToken":"cut o')
  await p.finishLeftSession()
})
