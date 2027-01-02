// Notifications in the web version: what public/sw.js shows and opens, and lib/notificationTarget.ts for an app that is open.
const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const SITE = 'https://ariyoo.app'
const APP = '/twotickets/'
const compile = (file) => ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText

/** A browser with the helper. `pages`: its open windows. An open page `answers` when the app in it is running. */
function browser({ pages = [], canCount = true } = {}) {
  const listeners = {}
  const state = { shown: [], number: null, opened: [], heard: [], navigated: [] }
  const self = {
    registration: {
      scope: `${SITE}${APP}`,
      showNotification: async (title, options) => { state.shown = [...state.shown.filter((n) => n.tag !== options.tag), { title, ...options }] },
      getNotifications: async () => state.shown
    },
    location: new URL(`${SITE}${APP}sw.js`),
    navigator: canCount ? { setAppBadge: async (n) => { state.number = n } } : {},
    clients: {
      matchAll: async () => pages.map((page) => ({
        url: `${SITE}${page.at}`, focused: Boolean(page.focused), visibilityState: page.visible ? 'visible' : 'hidden',
        focus: async () => undefined,
        navigate: async (url) => { state.navigated.push(url) },
        postMessage: (message, [port]) => { state.heard.push([page.at, message]); if (page.answers) port.answer() }
      })),
      openWindow: async (url) => { state.opened.push(url) }
    },
    addEventListener: (event, listener) => { listeners[event] = listener }
  }
  class MessageChannel { constructor() { this.port1 = {}; this.port2 = { answer: () => this.port1.onmessage() } } }
  vm.runInNewContext(fs.readFileSync('public/sw.js', 'utf8'), { self, caches: {}, URL, MessageChannel, setTimeout: (run) => setTimeout(run, 5) })
  const send = async (event, more) => {
    let done
    listeners[event]({ ...more, waitUntil: (promise) => { done = promise } })
    await done
  }
  return {
    state,
    push: (text) => send('push', { data: { json: () => JSON.parse(text) } }),
    tap: (data) => send('notificationclick', { notification: { data, close() { this.closed = true } } })
  }
}

const EVENTS = [
  [{ event: 'new_message', fromUserId: 'a1-b2' }, '/chat/a1-b2'],
  [{ event: 'new_message', fromUserId: '../settings?x=1' }, '/chat/..%2Fsettings%3Fx%3D1'],
  [{ event: 'new_message' }, null],
  [{ event: 'new_match', peerId: 'x' }, '/messages'],
  [{ event: 'challenge_answered', kind: 'three' }, '/friend-challenge'],
  [{ event: 'challenge_answered' }, null],
  [{ event: 'friend_request' }, '/friends'],
  [{ event: 'friend_accepted' }, '/friends'],
  [{ event: 'list_film_out', code: 'AAAA2222' }, '/list/?code=AAAA2222'],
  [{ event: 'list_film_out', code: 'A&x=../settings' }, '/list/?code=A%26x%3D..%2Fsettings'],
  [{ event: 'list_film_out' }, '/dating'],
  [{ event: 'daily_game' }, '/home'],
  [{ event: 'something newer' }, null],
  [{}, null]
]

test('a tap opens the same screen in the open app and in a closed one', async () => {
  const exports = {}
  vm.runInNewContext(compile('lib/notificationTarget.ts'), { exports, encodeURIComponent })
  for (const [data, target] of EVENTS) {
    assert.equal(exports.notificationTarget(data), target, JSON.stringify(data))
    const b = browser()
    await b.tap(data)
    assert.deepEqual(b.state.opened, [`${SITE}${APP}${(target ?? '/').slice(1)}`])
  }
})

test('an open app is asked to go there and keeps what is on screen; one that does not answer opens the address', async () => {
  const data = { event: 'new_match' }
  const open = browser({ pages: [{ at: '/wayfare/app/', visible: true }, { at: `${APP}settings/`, answers: true }] })
  await open.tap(data)
  assert.equal(open.state.heard.length, 1)
  assert.equal(open.state.heard[0][0], `${APP}settings/`, 'another site’s page is left alone')
  assert.equal(JSON.stringify(open.state.heard[0][1]), JSON.stringify({ type: 'twotickets-open', data }))
  assert.deepEqual([open.state.opened, open.state.navigated], [[], []])
  const starting = browser({ pages: [{ at: APP, visible: true }] })
  await starting.tap(data)
  assert.deepEqual(starting.state.navigated, [`${SITE}${APP}messages`])
})

test('every push shows something, one per person, and counts on the icon', async () => {
  const b = browser()
  const message = (from) => JSON.stringify({ title: 'New message', body: 'Someone sent you a message on TwoTickets.', data: { event: 'new_message', fromUserId: from } })
  await b.push(message('u1'))
  await b.push(message('u1'))
  await b.push(message('u2'))
  assert.equal(b.state.shown.length, 2)
  assert.equal(b.state.number, 2)
  await b.push('not JSON')
  assert.equal(b.state.shown.at(-1).title, 'TwoTickets')
  assert.ok(b.state.shown.every((n) => n.body && n.tag && fs.existsSync(`public${n.icon.replace(APP, '/')}`) && fs.existsSync(`public${n.badge.replace(APP, '/')}`)))
  const older = browser({ canCount: false })
  await older.push(message('u1'))
  assert.equal(older.state.shown.length, 1)
})
