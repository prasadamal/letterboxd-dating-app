const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/signupAge.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { ageProblem } = exports_

test('sign-up age: 18 to 100 passes, under 18 is told it is 18+, nonsense asks again', () => {
  assert.equal(ageProblem('18'), '')
  assert.equal(ageProblem(' 42 '), '')
  assert.equal(ageProblem('100'), '')
  assert.equal(ageProblem('17'), 'TwoTickets is for people 18 and over.')
  assert.equal(ageProblem(''), 'Add your age.')
  assert.equal(ageProblem('0'), 'Enter your age in years.')
  assert.equal(ageProblem('140'), 'Enter your age in years.')
})
