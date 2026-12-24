// The web version's offline helper (public/sw.js), run outside a browser with a stand-in for its file store.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

const SITE = 'https://ariyoo.app'
const APP = '/twotickets/'
const addressOf = (request) => new URL(typeof request === 'string' ? request : request.url, SITE).href
const code = (n) => `${APP}_expo/static/js/web/entry-${String(n).repeat(32)}.js`

// A phone: what it has saved stays when a new version of the site comes out.
function phone() {
  const stores = new Map()
  let site = {}
  let online = true
  let helper = null

  const fetch = async (request) => {
    if (!online) throw new TypeError('Failed to fetch')
    const { pathname, search } = new URL(addressOf(request))
    const body = site[pathname + search]
    return { ok: body !== undefined, type: 'basic', body, clone() { return this } }
  }
  const storeOf = (files) => ({
    async addAll(requests) {
      for (const request of requests) {
        const response = await fetch(request)
        if (!response.ok) throw new TypeError(`no ${addressOf(request)}`)
        files.set(addressOf(request), response)
      }
    },
    async put(request, response) { files.set(addressOf(request), response) },
    async match(request) { return files.get(addressOf(request)) }
  })
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map())
      return storeOf(stores.get(name))
    },
    async keys() { return [...stores.keys()] },
    async delete(name) { return stores.delete(name) },
    // As in the browser: the first store that has it, in the order they were made.
    async match(request) {
      for (const files of stores.values()) if (files.has(addressOf(request))) return files.get(addressOf(request))
    }
  }

  return {
    saved: () => [...stores.keys()],
    goOffline() { online = false },
    // The site gets version n: another page, other code, and the old code is gone from the server.
    publish(n) {
      site = {
        [`${APP}index.html`]: `page ${n}`,
        [`${APP}manifest.json`]: `manifest ${n}`,
        [`${APP}google-callback.html`]: `callback ${n}`,
        [`${APP}google-callback.js?v=${n}`]: `callback script ${n}`,
        [code(n)]: `code ${n}`
      }
    },
    // The same, and the phone installs the new helper.
    async update(n) {
      this.publish(n)
      const files = Object.keys(site).filter((path) => !path.endsWith('index.html'))
      const source = fs.readFileSync('public/sw.js', 'utf8')
        .replace("const VERSION = 'dev'; // filled in by the build", `const VERSION = '2026120${n}T0900-abc';`)
        .replace('const PRECACHE = []; // filled in by the build', `const PRECACHE = ${JSON.stringify(files)};`)
      const listeners = {}
      const self = {
        registration: { scope: `${SITE}${APP}` },
        location: new URL(`${SITE}${APP}sw.js`),
        skipWaiting: async () => undefined,
        clients: { claim: async () => undefined },
        addEventListener: (event, listener) => { listeners[event] = listener }
      }
      class Request { constructor(url) { this.url = addressOf(url) } }
      vm.runInNewContext(source, { self, caches, fetch, URL, Request, Response: { error: () => ({ body: 'error page' }) } })
      for (const event of ['install', 'activate']) {
        let done
        listeners[event]({ waitUntil: (promise) => { done = promise } })
        await done
      }
      helper = listeners.fetch
    },
    async get(path, mode = 'no-cors') {
      let answer
      helper({ request: { url: `${SITE}${path}`, method: 'GET', mode }, respondWith: (promise) => { answer = promise } })
      return (await answer).body
    },
    open(path = APP) { return this.get(path, 'navigate') }
  }
}

test('after an update the app opens in the new version', async () => {
  const p = phone()
  await p.update(1)
  assert.equal(await p.open(), 'page 1')
  await p.update(2)
  assert.equal(await p.open(), 'page 2')
  assert.equal(await p.open(`${APP}chat/some-friend`), 'page 2')
  assert.equal(await p.get(`${APP}manifest.json`), 'manifest 2')
  await p.update(3)
  assert.equal(await p.open(), 'page 3')
})

test('a page still open on the version before keeps its code, and nothing older is kept', async () => {
  const p = phone()
  await p.update(1)
  await p.update(2)
  assert.equal(await p.get(code(1)), 'code 1')
  assert.equal(await p.get(code(2)), 'code 2')
  await p.update(3)
  assert.equal(p.saved().length, 2)
  assert.equal(await p.get(code(1)), undefined)
  assert.equal(await p.get(code(2)), 'code 2')
})

test('offline, the newest version opens, and so does the page Google returns to', async () => {
  const p = phone()
  await p.update(1)
  await p.update(2)
  p.goOffline()
  assert.equal(await p.open(`${APP}settings`), 'page 2')
  assert.equal(await p.get(code(2)), 'code 2')
  assert.equal(await p.open(`${APP}google-callback.html`), 'callback 2')
})

test('the page Google returns to never runs the script of a version before', async () => {
  const p = phone()
  await p.update(1)
  assert.equal(await p.get(`${APP}google-callback.js?v=1`), 'callback script 1')
  // The site has a new version, and the phone still has the helper of the one before.
  p.publish(2)
  assert.equal(await p.open(`${APP}google-callback.html`), 'callback 2')
  assert.equal(await p.get(`${APP}google-callback.js?v=2`), 'callback script 2')
  // So the page has to name its script with a version, and the build has to fill it in.
  assert.match(fs.readFileSync('public/google-callback.html', 'utf8'), /src="__BASE__\/google-callback\.js\?v=__CALLBACK__"/)
  assert.match(fs.readFileSync('scripts/build-web.mjs', 'utf8'), /f === 'google-callback\.js' \? callbackScript : f/)
})
