const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const mod = {}
const source = fs.readFileSync('lib/vanish.ts', 'utf8').replace(/^import .*$/m, 'const secureStorage = {}')
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: mod, Set })
const { freshOnes } = mod

test('a refill adds only films that are not in the list or already waiting', () => {
  const f = (id) => ({ id })
  const out = freshOnes([f(1), f(2), f(3), f(4)], [f(1)], [f(3)])
  assert.deepEqual(JSON.parse(JSON.stringify(out)), [{ id: 2 }, { id: 4 }])
  assert.equal(freshOnes([], [f(1)]).length, 0)
})
