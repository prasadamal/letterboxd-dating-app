const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

// Sharing a card from the web version (lib/shareImage.web.ts), with a stand-in browser.
const named = (name) => Object.assign(new Error(name), { name })

class HTMLElement {}
const noImages = () => []

function browser({ canShare = () => true, share = async () => undefined, card = { current: { querySelectorAll: noImages } }, capture = async () => Buffer.from('a picture').toString('base64') } = {}) {
  const calls = { shared: [], texts: [], captured: 0 }
  const navigator = { canShare, share: (what) => (calls.shared.push(what), share(calls.shared.length)) }
  const modules = {
    'react-native': { Share: { share: async ({ message }) => void calls.texts.push(message) } },
    'react-native-view-shot': { captureRef: (_view, options) => ((calls.captured += 1), capture(options)) }
  }
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/shareImage.web.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { exports, Error, File, Uint8Array, WeakMap, HTMLElement, atob, navigator, getComputedStyle: (element) => element.now, require: (name) => modules[name] })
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

test('a sheet that slid in stands still while its picture is drawn, and can move again afterwards', async () => {
  const page = { now: { animationName: 'none' }, style: { animationDuration: '' }, parentElement: null }
  const sheet = { now: { animationName: 'slide' }, style: { animationDuration: '' }, parentElement: page }
  const card = { current: { querySelectorAll: noImages, parentElement: { now: { animationName: 'none' }, style: { animationDuration: '' }, parentElement: sheet } } }
  const during = []
  const capture = async () => { during.push(sheet.style.animationDuration, page.style.animationDuration); return Buffer.from('a picture').toString('base64') }
  assert.equal(await browser({ card, capture }).share(), 'image')
  assert.deepEqual(during, ['0s', ''], 'only what moves is touched')
  assert.equal(sheet.style.animationDuration, '')
  assert.equal(await browser({ card, capture: async () => { throw new Error('no canvas') } }).share(), 'text')
  assert.equal(sheet.style.animationDuration, '', 'also after a picture that failed')
})

test('an image is drawn from its whole file, unless its box cuts it, and is put back afterwards', async () => {
  const image = (width, height, boxWidth, boxHeight, backgroundImage = 'url(mark.png)') => {
    const box = Object.assign(new HTMLElement(), { now: { backgroundImage }, style: { visibility: '' }, offsetWidth: boxWidth, offsetHeight: boxHeight })
    return { naturalWidth: width, naturalHeight: height, previousElementSibling: box, style: { opacity: '', zIndex: '' } }
  }
  const mark = image(480, 440, 24, 22)
  const face = image(900, 1600, 60, 60)
  const others = [image(0, 0, 24, 22), image(480, 440, 24, 22, 'none'), { ...image(480, 440, 24, 22), previousElementSibling: null }]
  const card = { current: { querySelectorAll: () => [mark, face, ...others] } }
  const looks = () => [mark, face].map((one) => [one.style.opacity, one.style.zIndex, one.previousElementSibling.style.visibility].join())
  let during
  const capture = async () => { during = [...looks(), ...others.map((one) => one.style.opacity)]; return Buffer.from('a picture').toString('base64') }
  assert.equal(await browser({ card, capture }).share(), 'image')
  assert.deepEqual(during, ['1,0,hidden', ',,', '', '', ''])
  assert.deepEqual(looks(), [',,', ',,'])
  assert.equal(await browser({ card, capture: async () => { throw new Error('no canvas') } }).share(), 'text')
  assert.deepEqual(looks(), [',,', ',,'], 'also after a picture that failed')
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
