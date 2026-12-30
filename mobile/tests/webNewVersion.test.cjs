// A new version in the browser (public/register-sw.js, lib/newVersion.web.ts): when the app says so, looks for one, and
// when it reloads by itself.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const vm = require('node:vm')

const code = fs.readFileSync('public/register-sw.js', 'utf8')
const MINUTE = 60_000

/** An open page. `returning`: this browser has had the app before. */
async function openPage({ returning = true, boxes = [] } = {}) {
  const heard = { window: {}, document: {}, helper: {} }
  const listen = (where) => (type, run) => (where[type] ??= []).push(run)
  const page = { reloads: 0, looks: 0, told: 0, now: 1_000_000, timers: [] }
  class Clock extends Date { static now() { return page.now } }
  const document = { visibilityState: 'visible', readyState: 'complete', addEventListener: listen(heard.document), querySelectorAll: () => boxes }
  const window = { addEventListener: listen(heard.window), dispatchEvent: (event) => { if (event.type === 'twotickets-updated') page.told += 1 } }
  vm.runInNewContext(code, {
    window, document, Date: Clock, Array, Boolean,
    Event: class { constructor(type) { this.type = type } },
    location: { protocol: 'https:', hostname: 'ariyoo.app', reload: () => { page.reloads += 1 } },
    navigator: { serviceWorker: { controller: returning ? {} : null, addEventListener: listen(heard.helper), register: async () => ({ update: async () => { page.looks += 1 } }) } },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout: () => 0,
    setInterval: (run, ms) => page.timers.push({ run, ms })
  })
  await new Promise((resolve) => setImmediate(resolve))
  page.updated = () => Boolean(window.twotickets.updated)
  page.newVersion = () => heard.helper.controllerchange.forEach((run) => run())
  page.away = (minutes) => {
    for (const state of ['hidden', 'visible']) {
      document.visibilityState = state
      heard.document.visibilitychange.forEach((run) => run())
      if (state === 'hidden') page.now += minutes * MINUTE
    }
  }
  page.stays = (minutes) => {
    for (let gone = 0; gone < minutes; gone += 10) {
      page.now += 10 * MINUTE
      page.timers.filter((t) => t.ms === 10 * MINUTE).forEach((t) => t.run())
    }
  }
  return page
}

test('a new version is told to the app, and nothing reloads by itself', async () => {
  const page = await openPage()
  assert.equal(page.updated(), false)
  page.newVersion()
  assert.equal(page.updated(), true)
  assert.equal(page.told, 1)
  assert.equal(page.reloads, 0)
})

test('the very first visit is not a new version; the one after it is', async () => {
  const page = await openPage({ returning: false })
  page.newVersion()
  assert.equal(page.updated(), false)
  page.newVersion()
  assert.equal(page.updated(), true)
})

test('back after half an hour it reloads into the new version, but never over something half-written', async () => {
  const page = await openPage()
  page.away(40)
  assert.equal(page.reloads, 0, 'nothing new')
  page.newVersion()
  page.away(20)
  assert.equal(page.reloads, 0, 'too soon')
  page.away(40)
  assert.equal(page.reloads, 1)

  const writing = await openPage({ boxes: [{ type: 'hidden', value: 'x' }, { type: 'textarea', value: 'I loved the en' }] })
  writing.newVersion()
  writing.away(40)
  assert.equal(writing.reloads, 0)
  assert.equal(writing.updated(), true, 'the line stays on Today')

  const empty = await openPage({ boxes: [{ type: 'textarea', value: '' }, { type: 'hidden', value: 'x' }] })
  empty.newVersion()
  empty.away(40)
  assert.equal(empty.reloads, 1)
})

test('it looks for a new version when someone comes back, and every hour on a page that stays in front', async () => {
  const page = await openPage()
  page.away(5)
  assert.equal(page.looks, 0)
  page.away(11)
  assert.equal(page.looks, 1)
  page.stays(50)
  assert.equal(page.looks, 1)
  page.stays(20)
  assert.equal(page.looks, 2)
})

test('the app reads the same name and the same event', () => {
  const app = fs.readFileSync('lib/newVersion.web.ts', 'utf8')
  assert.match(app, /'twotickets-updated'/)
  assert.match(app, /twotickets\?\.updated/)
})
