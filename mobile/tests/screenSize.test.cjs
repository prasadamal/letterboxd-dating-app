const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function load(os, size, whole = 0) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/screenSize.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  vm.runInNewContext(code, { exports, require: (name) => (name === './wholeScreen' ? { wholeHeight: () => whole } : { Platform: { OS: os }, useWindowDimensions: () => size }) })
  return exports
}

test('on a computer the app is as wide as its column, not the window', () => {
  const { useScreenSize } = load('web', { width: 1440, height: 900, fontScale: 1.5 })
  assert.deepEqual({ ...useScreenSize() }, { width: 478, height: 900, fontScale: 1.5 }, 'and it passes on the text size')
})

test('a phone, in the browser or the app, uses its whole width', () => {
  assert.equal(load('web', { width: 390, height: 800 }).useScreenSize().width, 390)
  assert.equal(load('web', { width: 599, height: 800 }).useScreenSize().width, 599)
  // The Android and iPhone apps have no column, tablets included.
  assert.equal(load('android', { width: 800, height: 1280 }).useScreenSize().width, 800)
  assert.equal(load('ios', { width: 1024, height: 1366 }).useScreenSize().width, 1024)
})

test('the column in public/index.html is the one the screens reckon with', () => {
  const { WEB_COLUMN_FROM, WEB_COLUMN_WIDTH } = load('web', { width: 0, height: 0 })
  const css = fs.readFileSync('public/index.html', 'utf8').match(/@media \(min-width: (\d+)px\) \{\s*html \{([^}]*)\}\s*body \{([^}]*)\}/)
  assert.ok(css, 'the column rule')
  assert.equal(Number(css[1]), WEB_COLUMN_FROM)
  const max = Number(css[3].match(/max-width: (\d+)px/)[1])
  const lines = [...css[3].matchAll(/border-(?:left|right): (\d+)px/g)].reduce((sum, m) => sum + Number(m[1]), 0)
  assert.match(css[3], /box-sizing: border-box/)
  assert.equal(max - lines, WEB_COLUMN_WIDTH)
  // Without this, only the window's edges cut what leaves the column.
  assert.match(css[2], /overflow: hidden/)
})

// An iPhone 16 Pro, opened from the Home Screen: the page is told 812 of the screen's 874 points.
const PRO = { width: 402, height: 812, fullHeight: 874, clock: 62, screenWidth: 402, screenHeight: 874 }

test('an iPhone’s Home Screen app gets the strip iOS leaves out at the bottom', () => {
  const { wholeScreenHeight } = load('web', PRO)
  assert.equal(wholeScreenHeight(PRO), 874)
  // Phones whose clock strip is a little lower than the edge they keep free.
  assert.equal(wholeScreenHeight({ width: 393, height: 798, fullHeight: 852, clock: 59, screenWidth: 393, screenHeight: 852 }), 852)
  assert.equal(wholeScreenHeight({ width: 390, height: 797, fullHeight: 844, clock: 47, screenWidth: 390, screenHeight: 844 }), 844)
  assert.equal(load('web', PRO, 874).useScreenSize().height, 874, 'screens reckon with the whole height')
})

test('the strip is never added twice: an iPhone that corrects itself later has the same screen', () => {
  const right = { ...PRO, height: 874 }
  assert.equal(load('web', right).wholeScreenHeight(right), 874)
  // Known to be 874 tall, whatever the page says meanwhile.
  assert.equal(load('web', right, 874).useScreenSize().height, 874)
  assert.equal(load('web', PRO, 874).useScreenSize().height, 874)
  // An open keyboard leaves less, and that is what screens get.
  assert.equal(load('web', { ...PRO, height: 538 }, 874).useScreenSize().height, 538)
  assert.equal(load('web', { ...PRO, height: 812 }, 0).useScreenSize().height, 812, 'nothing known: the page’s own word')
})

test('where it isn’t sure that the app has the whole screen, the page’s own height counts', () => {
  const { wholeScreenHeight } = load('web', PRO)
  const cases = {
    'a page taller than the screen': { height: 936 },
    'a page below the clock (no strip behind it)': { clock: 0 },
    'a browser that says the full screen is 812 too: what lies below may not be drawn': { fullHeight: 812 },
    'an open keyboard': { height: 476 },
    'on its side': { width: 874, height: 402, clock: 0 },
    'a window beside another app on an iPad': { width: 507, height: 1335, fullHeight: 1366, clock: 24, screenWidth: 1024, screenHeight: 1366 }
  }
  for (const [what, page] of Object.entries(cases)) assert.equal(wholeScreenHeight({ ...PRO, ...page }), 0, what)
})

test('the menu bar stands lower on an iPhone, and stays clear of Android’s own bar', () => {
  const { menuBarGap } = load('web', PRO)
  assert.equal(menuBarGap(34, true), 26)
  assert.equal(menuBarGap(0, true), 14, 'an iPhone with a home button')
  assert.equal(menuBarGap(48, false), 52, 'three buttons')
  assert.equal(menuBarGap(24, false), 28, 'the gesture line')
  assert.equal(menuBarGap(0, false), 14)
})

test('screens never size themselves from the browser window', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  const direct = [...walk('app'), ...walk('components'), ...walk('lib')].filter(
    (f) => /\.tsx?$/.test(f) && f !== path.join('lib', 'screenSize.ts') && /useWindowDimensions\(|Dimensions\.get\(/.test(fs.readFileSync(f, 'utf8'))
  )
  assert.deepEqual(direct, [], 'use useScreenSize from lib/screenSize')
})
