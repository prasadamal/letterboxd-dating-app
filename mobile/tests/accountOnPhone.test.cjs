const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const load = (file, modules) => {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { exports, require: (name) => modules[name], JSON, Date, localStorage: modules.localStorage, window: modules.window, process: { env: {} } })
  return exports
}

/** The phone's files, by address. */
function files(start = {}) {
  const kept = new Map(Object.entries(start))
  const at = (path) => (typeof path === 'string' ? path : path.uri)
  class File {
    constructor(...parts) { this.uri = parts.map(at).join('') }
    get name() { return this.uri.split('/').pop() }
    get exists() { return kept.has(this.uri) }
    write(text) { kept.set(this.uri, text) }
    text() { return Promise.resolve(kept.get(this.uri)) }
    delete() { if (!kept.delete(this.uri)) throw new Error('no such file') }
  }
  const folder = (uri) => ({ uri, list: () => [...kept.keys()].filter((key) => key.startsWith(uri)).map((key) => new File(key)) })
  return { kept, module: { File, Paths: { document: folder('file:///app/files/'), cache: folder('file:///app/cache/') } } }
}

test('the picker’s copy of an export goes once it has been read; the member’s own file stays', () => {
  const disk = files({ 'file:///app/cache/DocumentPicker/1.zip': 'PK', 'file:///sdcard/Download/letterboxd.zip': 'PK' })
  const { forgetPickedCopy } = load('lib/pickedFile.ts', { 'expo-file-system': disk.module })
  forgetPickedCopy('file:///app/cache/DocumentPicker/1.zip')
  forgetPickedCopy('file:///sdcard/Download/letterboxd.zip')
  forgetPickedCopy('content://downloads/7')
  forgetPickedCopy('file:///app/cache/DocumentPicker/gone.zip')
  assert.deepEqual([...disk.kept.keys()], ['file:///sdcard/Download/letterboxd.zip'])
})

test('the imported films go with the account, also when it is no longer known whose they were', async () => {
  const disk = files({ 'file:///app/files/twotickets_top10_2026.json': '{}' })
  const importedFilms = { readSaved: (saved) => saved }
  const open = () => load('lib/lastImport.ts', { 'expo-file-system': disk.module, './importedFilms': importedFilms })
  open().saveLastImport('mia', [])
  open().saveLastImport('ben', [])
  // The app opens again and finds its sign-in ended: it has loaded no account.
  const app = open()
  app.forgetLastImport()
  assert.deepEqual([...disk.kept.keys()], ['file:///app/files/twotickets_top10_2026.json'])
  assert.equal(await app.loadLastImport('mia'), null)
})

test('one thing that cannot be cleaned up does not keep the rest, or the sign-out, from going on', async () => {
  const done = []
  const { forgetAccountOnPhone } = load('lib/accountOnPhone.ts', {
    './lastImport': { forgetLastImport: () => done.push('imported films') },
    './topTen/keep': { forgetGame: () => done.push('game') },
    './filmListDraft': { forgetDraft: () => done.push('film list') },
    './push': { clearRegisteredPushToken: async () => { throw new Error('key store') } },
    './googleAuth': { forgetGoogleAccount: async () => { done.push('Google') } }
  })
  await forgetAccountOnPhone()
  assert.deepEqual(done, ['imported films', 'game', 'film list', 'Google'])
})

test('in a browser, a trip to Google’s page that never came back is forgotten with its sign-up answers', async () => {
  const kept = new Map([['twotickets_google_redirect', '{"draft":{"name":"Mia","dob":"2000-01-01"}}'], ['twotickets_google_result', '{}'], ['twotickets_session', '{}']])
  const { forgetGoogleAccount } = load('lib/googleAuth.web.ts', { './installApp': { isStandalone: () => false }, localStorage: { getItem: (key) => kept.get(key) ?? null, removeItem: (key) => kept.delete(key) } })
  await forgetGoogleAccount()
  assert.deepEqual([...kept.keys()], ['twotickets_session'])
})
