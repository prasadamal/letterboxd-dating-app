const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/peopleArea.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { inPeopleArea, PEOPLE_COUNTRIES } = exports_

test('People starts in India, and the signup wording agrees with the server', () => {
  assert.deepEqual([...PEOPLE_COUNTRIES], ['India'])
  for (const c of ['India', ' india', 'Bharat', 'Republic of India']) assert.equal(inPeopleArea(c), true, c)
  for (const c of ['Indonesia', 'United States', 'Germany']) assert.equal(inPeopleArea(c), false, c)
})

test('not typed yet, or no limit: nobody is told "not here" early', () => {
  assert.equal(inPeopleArea(''), true)
  assert.equal(inPeopleArea('Kenya', null), true)
})
