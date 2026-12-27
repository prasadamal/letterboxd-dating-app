const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const code = ts.transpileModule(fs.readFileSync('lib/push.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const TOKEN = 'ExpoPushToken[phone]'

/** A phone with someone signed in. `asked` runs while the question about notifications is open, `sending` while the server is told. */
function phone({ asked = () => {}, sending = () => {} } = {}) {
  const store = new Map()
  const state = { signedIn: 'mia', server: [] }
  const signOut = () => { state.toldAtSignOut = store.get('twotickets_push_token') ?? null; state.signedIn = null; store.delete('twotickets_push_token') }
  const session = {
    getAccessToken: async () => state.signedIn,
    secureStorage: { getItem: async (key) => store.get(key) ?? null, setItem: async (key, value) => { store.set(key, value) }, removeItem: async (key) => { store.delete(key) } }
  }
  const apiFetch = async (path, options, as) => {
    if (path === '/notifications/register') await sending({ state, signOut })
    state.server.push([path, state.signedIn ?? as, JSON.parse(options.body)])
  }
  const notifications = {
    setNotificationHandler() {},
    getPermissionsAsync: async () => ({ status: 'undetermined' }),
    requestPermissionsAsync: async () => { await asked({ state, signOut }); return { status: 'granted' } },
    getExpoPushTokenAsync: async () => ({ data: TOKEN })
  }
  const modules = { 'expo-notifications': notifications, 'expo-constants': { expoConfig: { extra: { eas: { projectId: 'p' } } } }, 'react-native': { Platform: { OS: 'ios' } }, './session': session, './api': { apiFetch } }
  const exports = {}
  vm.runInNewContext(code, { exports, require: (name) => modules[name] })
  return { ...exports, state, store }
}

test('a phone is registered for the account on it, and remembers it for the sign-out', async () => {
  const p = phone()
  await p.registerDevicePushToken('mia')
  assert.deepEqual(p.state.server, [['/notifications/register', 'mia', { token: TOKEN, platform: 'ios' }]])
  assert.equal(p.store.get('twotickets_push_token'), TOKEN)
})

test('signing out while the phone asks about notifications leaves the phone unregistered', async () => {
  const p = phone({ asked: ({ signOut }) => signOut() })
  await p.registerDevicePushToken('mia')
  assert.deepEqual(p.state.server, [])
  assert.equal(p.store.size, 0)
})

test('signing out while the registration is on its way takes it back', async () => {
  const p = phone({ sending: ({ signOut }) => signOut() })
  await p.registerDevicePushToken('mia')
  assert.equal(p.state.toldAtSignOut, TOKEN, 'the sign-out itself already knows this phone')
  assert.deepEqual(p.state.server.at(-1), ['/auth/logout', 'mia', { pushToken: TOKEN }], 'and it is said again after the registration')
  assert.equal(p.store.size, 0)
})
