const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exported = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/safeLink.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exported, decodeURIComponent })
const { safeSystemPath } = exported
test('links the app can read open their screen, unchanged', () => {
  for (const link of ['/c/AbC123', 'twotickets://c/AbC123?from=story', '/film/42?title=Caf%C3%A9+Society', '/u/100%25', '/'])
    assert.equal(safeSystemPath(link), link)
})
test('broken or endless links open the first screen instead of an error', () => {
  for (const link of ['/c/%E0%A4%A', 'twotickets://c/%', '/film/1?title=100%', '/c/a#%zz', '', '/c/' + 'a'.repeat(3000)]) assert.equal(safeSystemPath(link), '/')
})
