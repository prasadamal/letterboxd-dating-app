const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const read = (file) => fs.readFileSync(file, 'utf8')
const code = ts.transpileModule(read('lib/googleAuth.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

/** The app's Google sign-in on a phone whose Google window answers like this. */
function phone(answer, { playServices = async () => true } = {}) {
  const reported = []
  const library = {
    GoogleSignin: { configure() {}, hasPlayServices: playServices, signOut: async () => null, signIn: answer },
    isErrorWithCode: (err) => Boolean(err && err.code),
    statusCodes: { SIGN_IN_CANCELLED: '12501', IN_PROGRESS: 'ASYNC_OP_IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE' }
  }
  const modules = {
    'react-native': { Platform: { OS: 'android' } },
    './errorReports': { reportClientError: (...what) => reported.push(what.join(' ')) },
    '@react-native-google-signin/google-signin': library
  }
  const exports = {}
  vm.runInNewContext(code, { exports, require: (name) => modules[name], console: { warn() {} }, process: { env: { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '1-test.apps.googleusercontent.com' } } })
  return { ...exports, reported }
}
const fails = (code, message = '') => async () => { throw Object.assign(new Error(message), { code }) }
const messageOf = async (app) => app.getGoogleIdToken().then(() => assert.fail('signed in'), (err) => err.message)

test('a signed-in member gets their token', async () => {
  assert.equal(await phone(async () => ({ type: 'success', data: { idToken: 'token' } })).getGoogleIdToken(), 'token')
})

test("Google's window closing is no error, and what the screens then say leads to the web version", async () => {
  for (const answer of [async () => ({ type: 'cancelled', data: null }), fails('12501')]) {
    const app = phone(answer)
    assert.equal(await app.getGoogleIdToken(), null)
    assert.match(app.GOOGLE_CLOSED_MESSAGE, /closed before you were signed in/)
    assert.equal(app.webVersionHelps(app.GOOGLE_CLOSED_MESSAGE), true)
  }
})

test('whatever else Google refuses, the web version is offered', async () => {
  const answers = {
    'isn’t set up for this version': fails('10', 'DEVELOPER_ERROR'),
    'Google couldn’t sign you in': fails('12500'),
    'Google couldn’t sign you in. Try again': async () => ({ type: 'success', data: { idToken: null } })
  }
  for (const [says, answer] of Object.entries(answers)) {
    const app = phone(answer)
    const message = await messageOf(app)
    assert.ok(message.includes(says), message)
    assert.equal(app.webVersionHelps(message), true, message)
  }
  const old = phone(async () => null, { playServices: fails('PLAY_SERVICES_NOT_AVAILABLE') })
  const message = await messageOf(old)
  assert.match(message, /Google Play services/)
  assert.equal(old.webVersionHelps(message), true)
})

test('offline, the web version would not work either', async () => {
  const app = phone(fails('7'))
  const message = await messageOf(app)
  assert.match(message, /^No connection/)
  assert.equal(app.webVersionHelps(message), false)
  assert.equal(app.webVersionHelps(''), false)
})

test('log-in and sign-up say when Google closed, and link to the web version', () => {
  for (const page of ['login', 'signup']) {
    const screen = read(`app/${page}.tsx`)
    assert.match(screen, /if \(!idToken\) return setError\(GOOGLE_CLOSED_MESSAGE\)/, page)
    assert.ok(screen.includes(`{webVersionHelps(error) && <WebVersionLink page="${page}" />}`), page)
  }
})

test('the phone and the web version export the same things: a missing one is undefined on the web', () => {
  const names = (file) => [...read(file).matchAll(/^export (?:async )?(?:const|function|class) (\w+)/gm)].map((m) => m[1]).sort()
  assert.deepEqual(names('lib/googleAuth.web.ts'), names('lib/googleAuth.ts'))
})
