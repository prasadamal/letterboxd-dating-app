const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/posterSize.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { posterAt } = exports_

const OURS = 'https://api.example.com/functions/v1/api/v1/posters/tt0111161.jpg?s=Ab_-123456789012&w=500'
const width = (points, ratio) => Number(posterAt(OURS, points, ratio).split('&w=')[1])

test('each place asks for a picture that is sharp on this screen, and no bigger', () => {
  assert.equal(width(44, 3), 185, 'a row in a list on an iPhone')
  assert.equal(width(72, 3), 342)
  assert.equal(width(355, 3), 780, 'the card of the day')
  assert.equal(width(420, 1), 500, 'the same on a computer')
  assert.equal(width(600, 4), 780, 'the largest there is')
  for (const points of [30, 44, 64, 96, 130, 180, 260]) for (const ratio of [1, 2, 2.625, 3, 3.5]) {
    const needed = Math.min(points * ratio * 0.9, 780)
    assert.ok(width(points, ratio) >= needed, `${points} points at ${ratio}`)
  }
})

test('only our own addresses are changed, and only their width', () => {
  assert.equal(posterAt(OURS, 355, 3), OURS.replace('&w=500', '&w=780'))
  assert.equal(posterAt(OURS.replace('tt0111161', 'f3010'), 355, 3), OURS.replace('tt0111161', 'f3010').replace('&w=500', '&w=780'))
  for (const other of ['https://upload.wikimedia.org/x/500px-a.jpg', 'https://api.example.com/api/v1/posters/tt0111161.jpg?s=Ab_-123456789012', `${OURS}&x=1`]) assert.equal(posterAt(other, 44, 3), other)
})
