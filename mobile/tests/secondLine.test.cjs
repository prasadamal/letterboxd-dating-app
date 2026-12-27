// The second line to the server (lib/secondLine.ts), on a model of the phone's connections, and the app's own request
// code (lib/api.ts) on top of it. Wayfare has the same file; its phone test cuts the connection for real.
const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const MINUTE = 60_000
const code = (file) => ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const answer = () => ({ status: 200, ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true }) })

/**
 * A line as Android keeps it: one connection for all requests, closed once it was idle for five minutes. A dead one
 * swallows what is sent; giving up on the request leaves it open, and counts as using it.
 */
function phoneLine() {
  let open = null
  const line = {
    signal: true,
    unreachable: false,
    slow: 0,
    asked: [],
    connections: 0,
    dies: () => { open.dead = true },
    send: (url, init = {}) => {
      line.asked.push(`${init.method ?? 'GET'} ${url.replace('https://api.test/api', '')}`)
      if (!line.signal) return Promise.reject(new TypeError('Network request failed'))
      if (open && !open.busy && Date.now() - open.idleSince >= 5 * MINUTE) open = null
      if (!open) { open = { dead: line.unreachable, busy: 0, idleSince: Date.now() }; line.connections++ }
      const used = open
      if (!used.dead) {
        used.idleSince = Date.now()
        return line.slow ? new Promise((resolve) => setTimeout(() => resolve(answer()), line.slow)) : Promise.resolve(answer())
      }
      used.busy++
      return new Promise((_, reject) => init.signal?.addEventListener('abort', () => {
        used.busy--
        used.idleSince = Date.now()
        reject(new Error('given up'))
      }))
    }
  }
  return line
}

/** The app's request code on a phone of that kind. `pass` lets time go by. */
function phone(t, OS = 'android') {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  const [first, second] = [phoneLine(), phoneLine()]
  const world = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id), performance: { now: () => Date.now() }, fetch: first.send }
  const line = {}
  vm.runInNewContext(code('lib/secondLine.ts'), { exports: line, require: (name) => (name === 'react-native' ? { Platform: { OS } } : { fetch: second.send }), ...world })
  const api = {}
  const session = { getAccessToken: async () => 'mine', getRefreshToken: async () => 'mine', clearTokens: async () => assert.fail('signed out'), saveTokens: async () => {} }
  vm.runInNewContext(code('lib/api.ts'), { exports: api, require: (name) => (name === 'expo-constants' ? { default: {} } : name === './secondLine' ? line : session), process: { env: { EXPO_PUBLIC_API_URL: 'https://api.test/api' } }, __DEV__: false, AbortController, ...world })
  const pass = async (ms, until = () => false) => {
    for (let at = 0; at < ms && !until(); at += 500) {
      for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve))
      t.mock.timers.tick(500)
    }
  }
  /** Makes the request and lets time go by until it ends. 'ok', or what the app says. */
  const ask = async (path, options) => {
    let said = ''
    void api.apiFetch(path, options).then(() => { said = 'ok' }, (err) => { said = err.message })
    await pass(3 * MINUTE, () => said !== '')
    return said
  }
  return { first, second, ask, pass, api, REST_MS: line.REST_MS }
}
const HELLO = { method: 'POST', body: '{"text":"Hi"}' }

test('while the connection works, everything goes over the first line', async (t) => {
  const { first, second, ask, pass } = phone(t)
  for (let i = 0; i < 20; i++) { assert.equal(await ask('/movies/daily'), 'ok'); await pass(MINUTE) }
  assert.deepEqual([first.asked.length, first.connections, second.asked.length], [20, 1, 0])
})

test('the connection died without a word: the next request gets through over the second line, and a message goes out once', async (t) => {
  const { first, second, ask } = phone(t)
  await ask('/movies/daily')
  first.dies()
  assert.match(await ask('/messages', HELLO), /isn’t answering right now/)
  assert.equal(await ask('/messages', HELLO), 'ok', 'sent again by the person')
  assert.deepEqual(first.asked, ['GET /movies/daily', 'POST /messages'])
  assert.deepEqual(second.asked, ['POST /messages'])
})

test('an open chat asks every five seconds: messages come again after a quarter of a minute', async (t) => {
  const { first, api, pass } = phone(t)
  let got = 0
  const poll = () => void api.apiFetch('/messages/mia').then(() => { got = Date.now() }, () => undefined)
  poll()
  await pass(5000)
  first.dies()
  const died = Date.now()
  for (let i = 0; i < 12 && got < died; i++) { poll(); await pass(5000) }
  assert.ok(got > died && got - died <= 21_000, `after ${got - died} ms`)
})

test('once the first line has rested it is used again, with a new connection; one request tries it, the others go on', async (t) => {
  const { first, second, ask, pass, api, REST_MS } = phone(t)
  await ask('/movies/daily')
  first.dies()
  await ask('/movies/daily')
  assert.equal(await ask('/movies/daily'), 'ok')
  const asked = first.asked.length
  await pass(5 * MINUTE)
  await ask('/movies/daily')
  assert.equal(first.asked.length, asked, 'not asked too soon')
  await pass(REST_MS)
  first.unreachable = true
  let tried = ''
  void api.apiFetch('/friends').then(() => { tried = 'ok' }, () => { tried = 'no' })
  for (let i = 0; i < 3; i++) assert.equal(await ask('/movies/daily'), 'ok')
  assert.equal(tried, '')
  assert.equal(first.asked.length, asked + 1)
  await pass(REST_MS + 2 * MINUTE)
  first.unreachable = false
  const before = second.asked.length
  assert.equal(await ask('/movies/daily'), 'ok')
  assert.deepEqual([first.asked.length, second.asked.length], [asked + 2, before])
})

test('both connections died: the first is left alone until the phone has closed it, and then gets through', async (t) => {
  const { first, second, ask, pass } = phone(t)
  await ask('/movies/daily')
  first.dies()
  await ask('/movies/daily')
  await ask('/movies/daily')
  second.dies()
  const asked = first.asked.length
  const since = Date.now()
  let said = ''
  while (said !== 'ok' && Date.now() - since < 30 * MINUTE) { said = await ask('/movies/daily'); if (said !== 'ok') await pass(5000) }
  assert.equal(said, 'ok')
  assert.ok(Date.now() - since < 9 * MINUTE, `after ${(Date.now() - since) / 1000} s`)
  assert.equal(first.asked.length, asked + 1)
})

test('no signal, where requests fail at once, changes nothing', async (t) => {
  const { first, second, ask, pass } = phone(t)
  first.signal = false
  for (let i = 0; i < 20; i++) { assert.match(await ask('/movies/daily'), /^No connection/); await pass(15_000) }
  first.signal = true
  assert.equal(await ask('/movies/daily'), 'ok')
  assert.equal(second.asked.length, 0)
})

test('an iPhone notices by itself: no second line there', async (t) => {
  const { first, second, ask } = phone(t, 'ios')
  await ask('/movies/daily')
  first.dies()
  await ask('/movies/daily')
  await ask('/movies/daily')
  assert.deepEqual([first.asked.length, second.asked.length], [3, 0])
})
