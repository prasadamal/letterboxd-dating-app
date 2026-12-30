const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const read = (file) => fs.readFileSync(file, 'utf8')
const compile = (file) => ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function load(file, modules, globals = {}) {
  const exports = {}
  vm.runInNewContext(compile(file), { exports, require: (name) => modules[name], setTimeout, clearTimeout, ...globals })
  return exports
}

/**
 * The app's Google sign-in on a phone whose Google window answers like `answer`, and whose browser comes back like
 * `browser(url)`: 'closed', or what Google put on the link that opens the app ({ id_token } or { error }).
 */
function phone(answer, { os = 'android', playServices = async () => true, browser = () => ({ id_token: 'browser-token' }), store = new Map() } = {}) {
  const reported = []
  const opened = []
  const listeners = {}
  const crypto = require('node:crypto')
  const back = {
    ...load('lib/googleBrowser.ts', {
      'expo-crypto': {
        getRandomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
        digestStringAsync: async (_, text) => crypto.createHash('sha256').update(text).digest('hex')
      },
      'expo-web-browser': {
        openAuthSessionAsync: async (url) => {
          const asked = Object.fromEntries(new URL(url).searchParams)
          opened.push({ url, ...asked })
          const result = await browser(asked, listeners)
          if (result === 'closed') return { type: 'dismiss' }
          return { type: 'success', url: `twotickets://google-callback?${new URLSearchParams({ state: asked.state, ...result })}` }
        }
      },
      './profileOptions': { WEB_URL: 'https://ariyoo.app/twotickets' },
      './session': { secureStorage: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => void store.set(k, v), removeItem: async (k) => void store.delete(k) } }
    }, { process: { env: {} } })
  }
  const library = {
    GoogleSignin: { configure() {}, hasPlayServices: playServices, signOut: async () => null, signIn: answer },
    isErrorWithCode: (err) => Boolean(err && err.code),
    statusCodes: { SIGN_IN_CANCELLED: '12501', IN_PROGRESS: 'ASYNC_OP_IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE' }
  }
  const app = load('lib/googleAuth.ts', {
    'react-native': { Platform: { OS: os } },
    './errorReports': { reportClientError: (...what) => reported.push(what.join(' ')) },
    './googleBrowser': back,
    '@react-native-google-signin/google-signin': library
  }, { console: { warn() {} }, process: { env: { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '1-test.apps.googleusercontent.com' } } })
  return { ...app, back, reported, opened, listeners, store }
}
const fails = (code, message = '') => async () => { throw Object.assign(new Error(message), { code }) }
const messageOf = async (app) => app.getGoogleIdToken().then(() => assert.fail('signed in'), (err) => err.message)
const plain = (value) => JSON.parse(JSON.stringify(value))

test('a signed-in member gets their token, and no browser opens', async () => {
  const app = phone(async () => ({ type: 'success', data: { idToken: 'token' } }))
  assert.equal(await app.getGoogleIdToken(), 'token')
  assert.deepEqual(plain(app.googleCredentials('token')), { idToken: 'token' })
  assert.equal(app.opened.length, 0)
})

test('whatever Google’s window refuses, Google opens in the browser by itself and signs in', async () => {
  const refusals = {
    'signing key not registered (code 10)': [fails('10', 'DEVELOPER_ERROR')],
    'code 12500': [fails('12500')],
    'no token': [async () => ({ type: 'success', data: { idToken: null } })],
    'old Play services': [async () => null, { playServices: fails('PLAY_SERVICES_NOT_AVAILABLE') }],
    'the library is broken': [async () => { throw new Error('no such module') }]
  }
  for (const [why, [answer, more]] of Object.entries(refusals)) {
    const app = phone(answer, more)
    assert.equal(await app.getGoogleIdToken({ purpose: 'signup' }), 'browser-token', why)
    assert.equal(app.opened[0].redirect_uri, 'https://ariyoo.app/twotickets/google-callback.html', why)
    assert.equal(app.store.size, 0, 'nothing is left on the phone')
    // The next try goes straight to the browser.
    await app.getGoogleIdToken()
    assert.equal(app.reported.filter((line) => line.startsWith('google-sign-in code')).length <= 1, true, why)
  }
})

test('our server gets the secret Google never saw, only its fingerprint', async () => {
  const app = phone(fails('10'))
  const token = await app.getGoogleIdToken()
  const { idToken, secret } = app.googleCredentials(token)
  assert.equal(idToken, 'browser-token')
  assert.match(secret, /^[0-9a-f]{64}$/)
  assert.equal(app.opened[0].nonce, `app.${require('node:crypto').createHash('sha256').update(secret).digest('hex')}`)
  assert.ok(!app.opened[0].url.includes(secret))
  assert.deepEqual(plain(app.googleCredentials('another token')), { idToken: 'another token' })
})

test("Google's window closing is no error; the next try goes through the browser", async () => {
  for (const answer of [async () => ({ type: 'cancelled', data: null }), fails('12501')]) {
    const app = phone(answer)
    assert.equal(await app.getGoogleIdToken(), null)
    assert.match(app.GOOGLE_CLOSED_MESSAGE, /closed before you were signed in/)
    assert.equal(app.opened.length, 0)
    assert.equal(await app.getGoogleIdToken(), 'browser-token')
  }
})

test('the browser closed, or backing out on Google’s page, is no error; a refusal there is', async () => {
  assert.equal(await phone(fails('10'), { browser: () => 'closed' }).getGoogleIdToken(), null)
  assert.equal(await phone(fails('10'), { browser: () => ({ error: 'access_denied' }) }).getGoogleIdToken(), null)
  assert.match(await messageOf(phone(fails('10'), { browser: () => ({ error: 'server_error' }) })), /couldn’t sign you in/)
})

test('an answer that arrives as the browser closes still counts; one for another trip never does', async () => {
  let app
  app = phone(fails('10'), { browser: ({ state }) => { setTimeout(() => app.back.noteGoogleReturn(`twotickets://google-callback?state=${state}&id_token=late`), 50); return 'closed' } })
  assert.equal(await app.getGoogleIdToken(), 'late')
  app = phone(fails('10'), { browser: () => { app.back.noteGoogleReturn('twotickets://google-callback?state=app.00&id_token=planted'); return 'closed' } })
  assert.equal(await app.getGoogleIdToken(), null)
})

test('Android closed the app while the browser was open: the link reopens the page with its answers', async () => {
  const store = new Map()
  let link
  const before = phone(fails('10'), { store, browser: ({ state }) => { link = `twotickets://google-callback?state=${state}&id_token=kept`; return new Promise(() => {}) } })
  before.getGoogleIdToken({ purpose: 'signup', draft: { name: 'Asha', age: '27' } })
  while (!link) await new Promise((resolve) => setTimeout(resolve, 5))
  const after = phone(fails('10'), { store })
  assert.equal(await after.back.reopenFromGoogle(link), 'signup')
  assert.equal(after.googleRedirectWaiting('login'), false)
  assert.equal(after.googleRedirectWaiting('signup'), true)
  assert.equal(after.googleRedirectDraft('signup').name, 'Asha')
  assert.equal(await after.getGoogleIdToken({ purpose: 'signup' }), 'kept')
  assert.equal(after.googleRedirectWaiting('signup'), false)
  assert.match(after.googleCredentials('kept').secret, /^[0-9a-f]{64}$/)
  // The same link again, or somebody else's, opens nothing.
  assert.equal(await phone(fails('10'), { store }).back.reopenFromGoogle(link), null)
})

test('offline, it says so and opens nothing', async () => {
  const app = phone(fails('7'))
  assert.match(await messageOf(app), /^No connection/)
  assert.equal(app.opened.length, 0)
})

test('sign-in and sign-up say when Google closed, and nothing in the app sends people to the web version', () => {
  assert.match(read('components/GoogleSignIn.tsx'), /if \(!idToken\) return setError\(GOOGLE_CLOSED_MESSAGE\)/)
  assert.match(read('app/signup.tsx'), /if \(!token\) return setError\(GOOGLE_CLOSED_MESSAGE\)/)
  for (const file of ['components/GoogleSignIn.tsx', 'app/welcome.tsx', 'components/SignInHelp.tsx', 'app/signup.tsx']) assert.doesNotMatch(read(file), /web version<|Open the web version/i, file)
  assert.doesNotMatch(read('lib/googleAuth.ts'), /use the web version/i)
})

test('one button for everyone: new people don’t choose their Google account twice, and nothing opens the password form by itself', () => {
  const { noteNewMember, newMember, forgetNewMember } = load('lib/newMember.ts', {})
  assert.equal(newMember(), null)
  for (const [google, first] of [['Asha Menon', 'Asha'], ['  Asha ', 'Asha'], ['A. Menon', ''], ['A Menon', ''], ['', ''], [undefined, ''], [null, '']]) {
    noteNewMember('token', google)
    assert.deepEqual(plain(newMember()), { via: 'google', idToken: 'token', firstName: first }, String(google))
  }
  forgetNewMember()
  assert.equal(newMember(), null)

  const welcome = read('app/welcome.tsx')
  assert.match(welcome, /<GoogleSignIn \/>/)
  assert.doesNotMatch(welcome, /Let’s go|Log in|Create an account/)
  assert.doesNotMatch(read('app/signup.tsx'), /I already have an account/)
  // No page of its own for signing in: the log-in address leads to the welcome screen.
  assert.match(read('app/login.tsx'), /return <Redirect href="\/welcome" \/>/)
  const help = read('components/SignInHelp.tsx')
  assert.equal(help.match(/setTester\(true\)/g).length, 1, 'only the Tester login button opens the form')
  assert.match(help, /title="Tester login"[^>]*onPress=\{\(\) => setTester\(true\)\}/)
})

test('the callback page hands an answer meant for the app to the app, and no other', () => {
  const run = (hash) => {
    const went = []
    const added = []
    const el = { textContent: '', parentNode: { appendChild: (node) => added.push(node) } }
    vm.runInNewContext(read('public/google-callback.js'), {
      URLSearchParams, encodeURIComponent,
      location: { hash, pathname: '/twotickets/google-callback.html', origin: 'https://ariyoo.app', replace: (to) => went.push(to) },
      history: { replaceState() {} }, localStorage: { getItem: () => null, setItem() {} },
      window: { opener: null, close() {} }, document: { getElementById: () => el, createElement: () => ({}) },
      BroadcastChannel: class { postMessage() {} close() {} }, setTimeout() {}
    })
    return { went, added }
  }
  const app = run('#state=app.0f&id_token=a.b.c')
  assert.deepEqual(app.went, ['twotickets://google-callback?state=app.0f&id_token=a.b.c'])
  assert.equal(app.added[0].href, app.went[0], 'and a button for browsers that wait for a tap')
  assert.deepEqual(run('#state=0f&id_token=a.b.c').went, [], 'the web version keeps its own')
})

test('the phone and the web version export the same things: a missing one is undefined on the web', () => {
  const names = (file) => [...read(file).matchAll(/^export (?:async )?(?:const|function|class) (\w+)/gm)].map((m) => m[1]).sort()
  assert.deepEqual(names('lib/googleAuth.web.ts'), names('lib/googleAuth.ts'))
})

test('the iPhone goes straight to Google’s page, and Google’s library stays out of that app', async () => {
  const library = async () => assert.fail('Google’s own window on an iPhone')
  const app = phone(library, { os: 'ios', playServices: library })
  assert.equal(await app.getGoogleIdToken(), 'browser-token')
  assert.equal(app.googleCredentials('browser-token').secret.length, 64)
  assert.deepEqual(app.reported, [], 'nothing went wrong, so nothing is reported')
  await app.forgetGoogleAccount()
  assert.equal(require('../react-native.config.js').dependencies['@react-native-google-signin/google-signin'].platforms.ios, null)
})
