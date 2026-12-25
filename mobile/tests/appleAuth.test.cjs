const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const read = (file) => fs.readFileSync(file, 'utf8')
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]))

/** The app's Apple sign-in on an iPhone whose sheet answers like `sheet(what was asked)`. */
function iphone(sheet, now = { ms: Date.now() }) {
  const reported = []
  const asked = []
  const exports = {}
  const modules = {
    'expo-crypto': {
      getRandomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
      CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
      digestStringAsync: async (_, text) => crypto.createHash('sha256').update(text).digest('hex')
    },
    'expo-apple-authentication': { AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 }, signInAsync: async (options) => (asked.push(options), sheet(options)) },
    './errorReports': { reportClientError: (...what) => reported.push(what.join(' ')) }
  }
  const { outputText } = ts.transpileModule(read('lib/appleAuth.ios.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  vm.runInNewContext(outputText, { exports, require: (name) => modules[name], Date: { now: () => now.ms } })
  return { ...exports, reported, asked, now }
}
const refuses = (code) => () => { throw Object.assign(new Error('no'), { code }) }

test('Apple gets only the fingerprint of the secret that goes to our server', async () => {
  const app = iphone(() => ({ identityToken: 'apple-token', fullName: { givenName: ' Mia ', familyName: 'Lang' } }))
  const signIn = await app.askApple()
  assert.equal(signIn.idToken, 'apple-token')
  assert.equal(signIn.name, 'Mia', 'the first name, as sign-up asks for it')
  assert.equal(signIn.secret.length, 64)
  assert.equal(app.asked[0].nonce, crypto.createHash('sha256').update(signIn.secret).digest('hex'))
  assert.notEqual((await app.askApple()).secret, signIn.secret, 'a new one every time')
})

test('closing Apple’s sheet is no error; anything else is said in plain words and reported without details', async () => {
  const closed = iphone(refuses('ERR_REQUEST_CANCELED'))
  assert.equal(await closed.askApple(), null)
  assert.deepEqual(closed.reported, [])
  const failed = iphone(refuses('ERR_REQUEST_FAILED'))
  await assert.rejects(failed.askApple(), /Apple couldn’t sign you in\. Try again\./)
  assert.deepEqual(failed.reported, ['apple-sign-in code ERR_REQUEST_FAILED'])
  await assert.rejects(iphone(() => ({ identityToken: null })).askApple(), /Try again/)
})

test('someone new keeps Apple’s answer for the sign-up: once, and only while it is still good', async () => {
  const app = iphone(() => ({ identityToken: 'apple-token', fullName: { givenName: 'Mia' } }))
  const signIn = await app.askApple()
  app.keepForSignup(signIn)
  assert.equal(app.takeForSignup(), signIn)
  assert.equal(app.takeForSignup(), null, 'the next person on this phone starts from nothing')
  assert.equal(app.stillGood(signIn), true)
  app.now.ms += 9 * 60_000
  assert.equal(app.stillGood(signIn), false)
  assert.equal(app.stillGood(null), false)
})

test('before deleting: a code, nothing if the member closed the sheet, and never a dead end', async () => {
  assert.equal(await iphone(() => ({ authorizationCode: 'c1' })).appleGoodbyeCode(), 'c1')
  assert.equal(await iphone(refuses('ERR_REQUEST_CANCELED')).appleGoodbyeCode(), null)
  assert.equal(await iphone(refuses('ERR_REQUEST_FAILED')).appleGoodbyeCode(), '', 'the deletion goes ahead without it')
})

test('wherever the app offers Google, the iPhone offers Apple above it (App Store guideline 4.8)', () => {
  for (const page of ['login', 'signup']) {
    const screen = read(`app/${page}.tsx`)
    assert.ok(screen.includes('<AppleButton') && screen.indexOf('<AppleButton') < screen.lastIndexOf('Continue with Google'), page)
  }
  assert.equal(JSON.parse(read('app.json')).expo.ios.usesAppleSignIn, true, 'the app may use it')
})

// Two files for one module: what one has, the other must have too, or a screen breaks on one kind of phone only.
test('Android and the web have the same names as the iPhone, and none of Apple’s library', () => {
  const names = (file) => [...read(file).matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]).sort()
  assert.deepEqual(names('lib/appleAuth.ts'), names('lib/appleAuth.ios.ts'))
  assert.deepEqual(names('components/AppleButton.tsx'), names('components/AppleButton.ios.tsx'))
  const users = [...files('app'), ...files('components'), ...files('lib')].filter((file) => /['"]expo-apple-authentication['"]/.test(read(file)))
  assert.deepEqual(users.sort(), ['components/AppleButton.ios.tsx', 'lib/appleAuth.ios.ts'])
})

// Nor may the iPhone app name other phones or their stores (guideline 2.3.10). Notes in the code may.
test('no screen names another kind of phone or its store', () => {
  for (const file of [...files('app'), ...files('components')].filter((name) => name.endsWith('.tsx') && !name.endsWith('.web.tsx'))) {
    const { outputText } = ts.transpileModule(read(file), { compilerOptions: { removeComments: true, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } })
    assert.doesNotMatch(outputText, /\bAndroid\b|Google Play|Play Store/, file)
  }
})

// Apple refuses an upload that uses these without saying why (node_modules/**/PrivacyInfo.xcprivacy).
test('the privacy manifest covers what the libraries declare', () => {
  const declared = new Map(JSON.parse(read('app.json')).expo.ios.privacyManifests.NSPrivacyAccessedAPITypes.map((t) => [t.NSPrivacyAccessedAPIType, t.NSPrivacyAccessedAPITypeReasons]))
  const manifests = fs.readdirSync('node_modules').filter((name) => /^(expo|react-native)/.test(name)).flatMap((name) => files(`node_modules/${name}`)).filter((file) => file.endsWith('/PrivacyInfo.xcprivacy'))
  assert.ok(manifests.length > 5, 'the libraries’ own lists were found')
  for (const file of manifests) {
    for (const [, kind, reasons] of read(file).matchAll(/<string>(NSPrivacyAccessedAPICategory\w+)<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([\s\S]*?)<\/array>/g)) {
      for (const [, reason] of reasons.matchAll(/<string>([\w.]+)<\/string>/g)) assert.ok(declared.get(kind)?.includes(reason), `${file}: ${kind} ${reason}`)
    }
  }
})
