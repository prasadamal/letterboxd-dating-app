const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/meetState.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { meetState, nextLine } = exports_

const asha = { dating_enabled: true, gender: 'female', age: 27 }
const closed = { datingLaunched: false, datingCountries: null, inDatingCountry: true }
const open = { ...closed, datingLaunched: true }

test('before it opens: count me in, then you’re in', () => {
  assert.equal(meetState({ ...asha, dating_enabled: false }, closed), 'join')
  assert.equal(meetState(asha, closed), 'waiting')
  // Older accounts are switched on without having said who they are, and the server doesn't count them.
  for (const missing of [{ gender: null }, { age: null }]) assert.equal(meetState({ ...asha, ...missing }, closed), 'join')
})

test('once open: a deck for whoever switched it on, a way in for everyone else', () => {
  assert.equal(meetState(asha, open), 'open')
  assert.equal(meetState({ ...asha, dating_enabled: false }, open), 'off')
})

test('nobody gets a deck before the server says it is open', () => {
  for (const status of [null, undefined, {}, closed]) assert.notEqual(meetState(asha, status), 'open')
})

test('opening in other countries first is said, and only when the server names them', () => {
  assert.equal(meetState(asha, { ...closed, datingCountries: ['India'], inDatingCountry: false }), 'elsewhere')
  assert.equal(meetState(asha, { ...closed, inDatingCountry: false }), 'waiting')
})

test('the next person is named with the best reason, in whole sentences', () => {
  assert.equal(nextLine({ name: 'Meera', reasons: ['You both can’t stand The Notebook', 'Another'] }), 'Meera is next. You both can’t stand The Notebook.')
  assert.equal(nextLine({ name: 'Meera', reasons: [] }), 'Meera is next.')
  assert.equal(nextLine({ name: 'Meera' }), 'Meera is next.')
})
