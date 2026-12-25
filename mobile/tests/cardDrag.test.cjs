const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/cardDrag.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { cardDrag } = exports_

test('a quick swipe that arrives in one piece counts from where the finger came down', () => {
  const drag = cardDrag()
  drag.take({ dx: 260, dy: 12 }) // the first the card hears of it; from here on React Native counts from zero
  assert.deepEqual({ ...drag.moved({ dx: 0, dy: 0 }) }, { x: 260, y: 12 })
})

test('a slow drag follows the finger, there and back', () => {
  const drag = cardDrag()
  drag.take({ dx: 7, dy: 0 })
  assert.deepEqual({ ...drag.moved({ dx: 93, dy: 4 }) }, { x: 100, y: 4 })
  assert.deepEqual({ ...drag.moved({ dx: -7, dy: 0 }) }, { x: 0, y: 0 })
})

test('each drag starts afresh', () => {
  const drag = cardDrag()
  drag.take({ dx: 200, dy: 0 })
  drag.take({ dx: -8, dy: 1 })
  assert.deepEqual({ ...drag.moved({ dx: -30, dy: 0 }) }, { x: -38, y: 1 })
})
