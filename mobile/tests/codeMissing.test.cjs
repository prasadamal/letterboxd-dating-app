const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const vm = require('node:vm')

const code = fs.readFileSync('public/register-sw.js', 'utf8')

/** The web version's page, as far as public/register-sw.js needs it. `tab` is what this browser tab remembers. */
function openPage(tab) {
  const listeners = { error: [], load: [] }
  const page = { reloads: 0, said: null, button: null, window: { addEventListener: (type, run) => listeners[type]?.push(run) } }
  const line = {
    setAttribute() {},
    set textContent(words) { page.said = words },
    parentNode: { appendChild(button) { page.button = button } }
  }
  const splash = { removeAttribute() {}, querySelector: (which) => (which === '.tt-slow' ? line : { style: {} }) }
  vm.runInNewContext(code, {
    window: page.window,
    document: { getElementById: () => splash, createElement: () => ({ setAttribute() {}, addEventListener() {} }) },
    navigator: {},
    location: { reload: () => { page.reloads += 1 } },
    sessionStorage: { getItem: (key) => tab[key] ?? null, setItem: (key, value) => { tab[key] = value }, removeItem: (key) => { delete tab[key] } },
    setTimeout: (run) => run()
  })
  page.scriptFails = () => listeners.error.forEach((run) => run({ target: { tagName: 'SCRIPT', src: 'https://ariyoo.app/twotickets/_expo/static/js/web/entry-1.js' } }))
  page.loaded = () => listeners.load.forEach((run) => run())
  return page
}

test('the app’s code doesn’t arrive: the page opens again once, and the second time it says so', () => {
  const tab = {}
  const first = openPage(tab)
  first.scriptFails()
  first.loaded()
  assert.equal(first.reloads, 1)
  assert.equal(first.said, null)

  const second = openPage(tab)
  second.scriptFails()
  second.loaded()
  assert.equal(second.reloads, 0)
  assert.equal(second.said, 'TwoTickets couldn’t open. Check your internet connection.')
  assert.equal(second.button.textContent, 'Try again')
})

test('Firefox reports the missing code before the page listens: the same happens once the page has loaded', () => {
  const tab = {}
  const first = openPage(tab)
  first.loaded()
  assert.equal(first.reloads, 1)

  const second = openPage(tab)
  second.loaded()
  assert.equal(second.reloads, 0)
  assert.equal(second.said, 'TwoTickets couldn’t open. Check your internet connection.')
})

test('an app that opened is left alone, and later gets its own second try', () => {
  const tab = {}
  openPage(tab).loaded()
  const opened = openPage(tab)
  opened.window.__r = () => {} // the app's code leaves this behind
  opened.loaded()
  assert.equal(opened.reloads, 0)
  assert.equal(opened.said, null)
  assert.deepEqual(tab, {})
})
