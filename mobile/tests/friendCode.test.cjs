const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')
const vm = require('node:vm')

const lib = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/friendCode.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: lib })
const { friendCodeFrom } = lib

test('a pasted invitation leaves only the code', () => {
  assert.equal(friendCodeFrom('Add me on TwoTickets with code TTAB23CD45 and see how our film taste matches 🎬 https://ariyoo.app/twotickets/'), 'TTAB23CD45')
  assert.equal(friendCodeFrom('https://ariyoo.app/twotickets/c/ttab23cd45'), 'TTAB23CD45')
  assert.equal(friendCodeFrom('with code REELASHA42!'), 'REELASHA42')
})

test('typing is left alone, and nothing longer than a code can be goes to the server', () => {
  for (const typed of ['', 'T', 'TTAB', 'ttab23cd45', ' TTAB23CD45 ']) assert.equal(friendCodeFrom(typed), typed)
  assert.equal(friendCodeFrom('x'.repeat(500)).length, 32)
})
