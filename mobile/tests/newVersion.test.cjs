// "A new version is ready. Restart" (components/NewVersionLine.tsx): when the app looks for one, when it offers it, and
// what a restart inside the app must not open a second time.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const vm = require('node:vm')

function load(file, modules = {}, globals = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } })
  const exports = {}
  vm.runInNewContext(outputText, { exports, require: (name) => { if (!(name in modules)) throw new Error(`${file} asks for ${name}`); return modules[name] }, ...globals })
  return exports
}
const rules = load('lib/newVersionRules.ts')
const HOUR = 60 * 60 * 1000

test('an app that comes back to the front looks for a new version once an hour at most', () => {
  assert.equal(rules.timeToAsk(1_000, 1_000 + HOUR - 1), false)
  assert.equal(rules.timeToAsk(1_000, 1_000 + HOUR), true)
  // The clock was set back meanwhile: how long ago it was isn't known, so ask.
  assert.equal(rules.timeToAsk(5 * HOUR, HOUR), true)
})

test('a version that broke at its start on this phone is not offered again; any other one is', () => {
  assert.equal(rules.runsHere({ isAvailable: false, reason: 'updatePreviouslyFailed' }), false)
  assert.equal(rules.runsHere({ isAvailable: true }), true)
  assert.equal(rules.runsHere({ isAvailable: false, reason: 'noUpdateAvailableOnServer' }), true)
})

test('a version made for a build with other phone code is not offered', () => {
  assert.equal(rules.fitsBuild({ runtimeVersion: 'aaa' }, 'aaa'), true)
  assert.equal(rules.fitsBuild({ runtimeVersion: 'bbb' }, 'aaa'), false)
  // Not said by one side: the phone itself decides what it runs.
  assert.equal(rules.fitsBuild({}, 'aaa'), true)
  assert.equal(rules.fitsBuild(undefined, 'aaa'), true)
  assert.equal(rules.fitsBuild({ runtimeVersion: 'aaa' }, null), true)
})

test('the version that is running already is not offered', () => {
  assert.equal(rules.runsAlready('4BBAD411-ea0f', '4bbad411-ea0f'), true)
  assert.equal(rules.runsAlready('8c2ef058-d57a', '4bbad411-ea0f'), false)
  assert.equal(rules.runsAlready('8c2ef058-d57a', null), false)
  assert.equal(rules.runsAlready(undefined, null), false)
})

test('the reason for a version that broke is still called that in expo-updates', () => {
  const types = fs.readFileSync(require.resolve('expo-updates/package.json').replace('package.json', 'build/Updates.types.d.ts'), 'utf8')
  assert.match(types, /UPDATE_PREVIOUSLY_FAILED = "updatePreviouslyFailed"/)
})

function link(restartCount) {
  const timers = []
  const native = restartCount === undefined ? null : { initialContext: { restartCount } }
  const { linkWasOpened } = load('lib/oldLink.ts', { expo: { requireOptionalNativeModule: () => native } }, { setTimeout: (run, ms) => timers.push({ run, ms }) })
  return { linkWasOpened, timers }
}

test('after a restart inside the app, the link that opened it is not opened again; a later one is', () => {
  const { linkWasOpened, timers } = link(1)
  assert.equal(linkWasOpened(), true)
  assert.equal(timers.length, 1)
  assert.ok(timers[0].ms <= 10_000)
  timers[0].run()
  assert.equal(linkWasOpened(), false)
})

test('a normal start opens its link, also where updates are off', () => {
  assert.equal(link(0).linkWasOpened(), false)
  assert.equal(link(undefined).linkWasOpened(), false)
})

test('a restarted app goes to the start page before anything else reads the old link', () => {
  const calls = []
  const intent = (opened) => load('app/+native-intent.tsx', {
    '../lib/oldLink': { linkWasOpened: () => opened },
    '../lib/safeLink': { safeSystemPath: (path) => path, withoutWebsite: (path) => path.replace('https://ariyoo.app/twotickets', '') || '/' },
    '../lib/googleBrowser': { isGoogleReturn: (path) => path.includes('google'), noteGoogleReturn: () => calls.push('note'), reopenFromGoogle: async () => { calls.push('reopen'); return 'login' } }
  })
  assert.equal(intent(true).redirectSystemPath({ path: '/c/ABC', initial: true }), '/')
  assert.equal(intent(true).redirectSystemPath({ path: 'twotickets://google', initial: true }), '/')
  assert.deepEqual(calls, [])
  assert.equal(intent(true).redirectSystemPath({ path: '/c/NEW', initial: false }), '/c/NEW')
  assert.equal(intent(false).redirectSystemPath({ path: '/c/ABC', initial: true }), '/c/ABC')
})

test('a shared web link opens its screen; one without a screen leaves an open app where it is', () => {
  const { redirectSystemPath } = load('app/+native-intent.tsx', {
    '../lib/oldLink': { linkWasOpened: () => false },
    '../lib/safeLink': { safeSystemPath: (path) => path, withoutWebsite: (path) => path.replace('https://ariyoo.app/twotickets', '') || '/' },
    '../lib/googleBrowser': { isGoogleReturn: () => false }
  })
  const web = 'https://ariyoo.app/twotickets'
  for (const initial of [true, false]) assert.equal(redirectSystemPath({ path: `${web}/c/?code=ABC`, initial }), '/c/?code=ABC')
  assert.equal(redirectSystemPath({ path: web, initial: true }), '/')
  for (const path of [web, `${web}/`, `${web}/?from=story`]) assert.equal(redirectSystemPath({ path, initial: false }), null)
  assert.equal(redirectSystemPath({ path: '/', initial: false }), '/')
})

test('a line above the film stands there only where the film keeps its room', () => {
  // Without the bars at the top and the bottom: a usual phone, a cheaper one, an older small one.
  assert.equal(rules.roomForLine(850, 1), true)
  assert.equal(rules.roomForLine(752, 1), true)
  assert.equal(rules.roomForLine(752, 1.3), true)
  assert.equal(rules.roomForLine(616, 1), false)
  assert.equal(rules.roomForLine(616, 1.3), false)
  assert.equal(rules.roomForLine(752, 2), false)
})

test('the line stands on Today and on the welcome page, and nowhere a text can be half-written', () => {
  const pages = []
  const look = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? look(`${dir}/${e.name}`) : /NewVersionLine/.test(fs.readFileSync(`${dir}/${e.name}`, 'utf8')) && pages.push(`${dir}/${e.name}`)))
  look('app')
  assert.deepEqual(pages.sort(), ['app/(tabs)/home.tsx', 'app/welcome.tsx'])
})
