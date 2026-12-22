const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function load(os, size) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/screenSize.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  vm.runInNewContext(code, { exports, require: () => ({ Platform: { OS: os }, useWindowDimensions: () => size }) })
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

test('screens never size themselves from the browser window', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  const direct = [...walk('app'), ...walk('components'), ...walk('lib')].filter(
    (f) => /\.tsx?$/.test(f) && f !== path.join('lib', 'screenSize.ts') && /useWindowDimensions\(|Dimensions\.get\(/.test(fs.readFileSync(f, 'utf8'))
  )
  assert.deepEqual(direct, [], 'use useScreenSize from lib/screenSize')
})
