const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const mod = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/outDate.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: mod })

test('when a film comes out, as exactly as anybody has said', () => {
  const say = (on) => mod.outLabel({ on })
  assert.equal(say('2027-04-14'), 'Out 14 April 2027')
  assert.equal(say('2027-12-03'), 'Out 3 December 2027')
  assert.equal(say('2027-05'), 'Coming in May 2027')
  assert.equal(say('2028'), 'Coming in 2028')
  assert.equal(say(null), 'Not out yet')
  // A server of the future may send more than this app knows.
  assert.equal(say('soon'), 'Not out yet')
  assert.equal(say('2027-13'), 'Coming in 2027')
})
