// One TwoTickets at a time (lib/newestWindow.tsx). Real React and expo-router's own list of page changes; the windows and
// React Native are stand-ins.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const vm = require('node:vm')
const React = require('react')

const h = React.createElement
const RootTagContext = React.createContext(0)
const phone = { os: 'android', provider: undefined }
const reactNative = { Platform: { get OS() { return phone.os } }, RootTagContext, AppRegistry: { setWrapperComponentProvider: (p) => { phone.provider = p } } }

function load(file, modules, globals = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } })
  const exports = {}
  vm.runInNewContext(outputText, { exports, require: (name) => { if (!(name in modules)) throw new Error(`${file} asks for ${name}`); return modules[name] }, ...globals })
  return exports
}
const router = path.join(path.dirname(require.resolve('expo-router/package.json')), 'build')
const pageChanges = load(path.join(router, 'global-state/routingQueue.js'), { './getNavigationAction': {} })
const { useImperativeApiEmitter } = load(path.join(router, 'imperative-api.js'), { react: React, './global-state/router': {}, './global-state/routing': pageChanges })
const { NewestWindow, oneWindowAtATime } = load('lib/newestWindow.tsx', { react: React, 'react-native': reactNative }, { __DEV__: false })

/** The windows whose app runs, and where each page change went. */
const running = new Set()
let went = []
/** TwoTickets, as far as it matters here: a page frame that takes page changes, and a first page that sends people on once it knows who they are. */
function App({ window }) {
  useImperativeApiEmitter(React.useRef({ dispatch: (to) => went.push({ window, to }) }))
  React.useEffect(() => {
    running.add(window)
    return () => { running.delete(window) }
  }, [window])
  return h(FirstPage, { window })
}
function FirstPage({ window }) {
  const [known, setKnown] = React.useState(false)
  React.useEffect(() => { Promise.resolve().then(() => setKnown(true)) }, [])
  React.useEffect(() => {
    if (known) pageChanges.routingQueue.add({ type: 'REPLACE', from: window })
  }, [known, window])
  return null
}
const firstPageOf = (window) => went.filter((change) => change.to.from === window).map((change) => change.window)

/** React does its work in its own time, as on a phone: which window gets a page change depends on that. */
const settled = async () => { for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done)) }
const onAPhone = (then) => async () => {
  globalThis.window = {}
  const { createRoot } = require('react-dom/client')
  const opened = []
  went = []
  try {
    await then(async (number, Wrapper) => {
      // Nothing here draws anything, so React only needs a place to hang it on.
      const page = { addEventListener() {}, defaultView: { document: {}, HTMLIFrameElement: class {} } }
      const root = createRoot({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page, addEventListener() {} })
      opened.push(root)
      root.render(h(RootTagContext.Provider, { value: number }, h(Wrapper, null, h(App, { window: number }))))
      await settled()
    })
  } finally {
    for (const root of opened) root.unmount()
    await settled()
    delete globalThis.window
  }
}

test('why it is needed: a window that is never ended takes the page changes of the one on the screen', onAPhone(async (open) => {
  await open(1, React.Fragment)
  await open(11, React.Fragment)
  assert.deepEqual([...running], [1, 11])
  assert.deepEqual(firstPageOf(11), [1])
}))

test('the app ends in an older window as soon as a newer one is there, and the newer one gets its own page changes', onAPhone(async (open) => {
  await open(21, NewestWindow)
  assert.deepEqual([...running], [21])
  for (const next of [31, 41]) {
    await open(next, NewestWindow)
    assert.deepEqual([...running], [next])
    assert.deepEqual(firstPageOf(next), [next])
  }
  // An older one that starts late does not start the app.
  await open(35, NewestWindow)
  assert.deepEqual([...running], [41])
}))

test('every window of the app gets it on Android; nothing is wrapped on an iPhone, in a browser or while developing', () => {
  oneWindowAtATime()
  assert.equal(phone.provider(), NewestWindow)
  phone.provider = undefined
  for (const os of ['ios', 'web']) {
    phone.os = os
    oneWindowAtATime()
  }
  phone.os = 'android'
  load('lib/newestWindow.tsx', { react: React, 'react-native': reactNative }, { __DEV__: true }).oneWindowAtATime()
  assert.equal(phone.provider, undefined)
})

test('the app starts through it', () => {
  const { main } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  const start = fs.readFileSync(main, 'utf8')
  assert.ok(start.indexOf('oneWindowAtATime()') > 0 && start.indexOf('oneWindowAtATime()') < start.indexOf("require('expo-router/entry')"))
})
