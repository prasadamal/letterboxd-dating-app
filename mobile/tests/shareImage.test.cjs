const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

// Sharing a card from the web version (lib/shareImage.web.ts), with a stand-in browser.
const named = (name) => Object.assign(new Error(name), { name })

function browser({ canShare = () => true, share = async () => undefined, capture = async () => Buffer.from('a picture').toString('base64') } = {}) {
  const calls = { shared: [], texts: [], captured: 0 }
  const navigator = { canShare, share: (what) => (calls.shared.push(what), share(calls.shared.length)) }
  const modules = {
    'react-native': { Share: { share: async ({ message }) => void calls.texts.push(message) } },
    'react-native-view-shot': { captureRef: (_view, options) => ((calls.captured += 1), capture(options)) }
  }
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/shareImage.web.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { exports, Error, File, Uint8Array, WeakMap, atob, navigator, require: (name) => modules[name] })
  const card = { current: {} }
  return { calls, share: (about) => exports.shareViewAsImage(card, { text: 'My ten', title: 'Share your daily ten', about }), card }
}

test('the picture itself is shared, as a PNG file and nothing else', async () => {
  const { calls, share } = browser()
  assert.equal(await share(), 'image')
  assert.deepEqual(Object.keys(calls.shared[0]), ['files'], 'no address and no text beside it')
  const [file] = calls.shared[0].files
  assert.deepEqual([file.type, file.name, await file.text()], ['image/png', 'twotickets.png', 'a picture'])
  assert.deepEqual(calls.texts, [])
})

test('closing the share sheet opens nothing else', async () => {
  for (const name of ['AbortError', 'InvalidStateError']) {
    const { calls, share } = browser({ share: async () => { throw named(name) } })
    assert.equal(await share(), 'closed')
    assert.deepEqual([calls.shared.length, calls.texts.length], [1, 0], name)
  }
})

test('when drawing took too long for the browser, the next tap shares the same picture', async () => {
  const { calls, share } = browser({ share: async (time) => { if (time === 1) throw named('NotAllowedError') } })
  assert.equal(await share(), 'again')
  assert.deepEqual(calls.texts, [])
  assert.equal(await share(), 'image')
  assert.deepEqual([calls.captured, calls.shared.length], [1, 2])
})

test('a card that changed between the two taps is drawn again', async () => {
  const { calls, share } = browser({ share: async (time) => { if (time < 3) throw named('NotAllowedError') } })
  assert.equal(await share('letter board'), 'again')
  assert.equal(await share('tickets'), 'again', 'a new picture, which waits for its own second tap')
  assert.equal(await share('tickets'), 'image')
  assert.deepEqual([calls.captured, calls.shared.length, calls.texts.length], [2, 3, 0])
})

test('a browser that never allows it gets the text on the second tap', async () => {
  const { calls, share } = browser({ share: async () => { throw named('NotAllowedError') } })
  assert.equal(await share(), 'again')
  assert.equal(await share(), 'text')
  assert.deepEqual(calls.texts, ['My ten'])
})

test('the text goes out when pictures can’t be shared or made', async () => {
  const none = browser({ canShare: () => false })
  assert.equal(await none.share(), 'text')
  assert.deepEqual([none.calls.captured, none.calls.shared.length, none.calls.texts], [0, 0, ['My ten']])
  // Firefox on a computer has no canShare at all.
  const old = browser({ canShare: null })
  assert.equal(await old.share(), 'text')
  const broken = browser({ capture: async () => { throw new Error('no picture') } })
  assert.equal(await broken.share(), 'text')
  assert.deepEqual([broken.calls.shared.length, broken.calls.texts], [0, ['My ten']])
})
