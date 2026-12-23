const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

function load(file, modules = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  vm.runInNewContext(code, { exports, require: (name) => modules[name] })
  return exports
}

test('Settings never asks for anyone under 18, whatever is typed', () => {
  const { ageRange } = load('lib/ageRange.ts')
  const of = (...typed) => ({ ...ageRange(...typed) })
  assert.deepEqual(of('25', '35'), { minAge: 25, maxAge: 35 })
  assert.deepEqual(of('5', '30'), { minAge: 18, maxAge: 30 })
  assert.deepEqual(of('5', '9'), { minAge: 18, maxAge: 18 })
  assert.deepEqual(of('20', '999'), { minAge: 20, maxAge: 100 })
  assert.deepEqual(of('40', '30'), { minAge: 30, maxAge: 40 }, 'typed the wrong way round')
  assert.deepEqual(of('', ''), { minAge: 18, maxAge: 99 })
  assert.deepEqual(of('abc', '0'), { minAge: 18, maxAge: 99 })
})

test('a shared link is only blamed when the server says there is nothing there', () => {
  class ApiError extends Error {
    constructor(status) {
      super('x')
      this.status = status
    }
  }
  const { linkIsBad } = load('lib/linkError.ts', { './api': { ApiError } })
  assert.equal(linkIsBad(new ApiError(404)), true)
  assert.equal(linkIsBad(new ApiError(410)), true)
  // No connection, a server waking up, too many requests: try again.
  assert.equal(linkIsBad(new ApiError(0)), false)
  assert.equal(linkIsBad(new ApiError(503)), false)
  assert.equal(linkIsBad(new ApiError(429)), false)
  assert.equal(linkIsBad(new Error('boom')), false)
})
