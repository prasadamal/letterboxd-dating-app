const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const mod = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/credits.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: mod })
const lines = (credits) => [...mod.creditLines(credits)]

test('who makes a film, in two short lines, and only what is known', () => {
  assert.deepEqual(lines({ cast: ['Ranbir Kapoor', 'Alia Bhatt'], directors: ['Sanjay Leela Bhansali'], music: [] }), ['With Ranbir Kapoor, Alia Bhatt', 'Directed by Sanjay Leela Bhansali'])
  assert.deepEqual(lines({ cast: [], directors: ['A', 'B'], music: ['C'] }), ['Directed by A & B · Music by C'])
  assert.deepEqual(lines({ cast: ['A'], directors: [], music: [] }), ['With A'])
  for (const none of [undefined, null, { cast: [], directors: [], music: [] }]) assert.deepEqual(lines(none), [])
})

test('why a search found the film is said once', () => {
  const credits = { cast: ['Mohanlal'], directors: ['Lijo Jose Pellissery'], music: [] }
  assert.equal(mod.extraNote('With Mohanlal', credits), null)
  assert.equal(mod.extraNote('Directed by Lijo Jose Pellissery', credits), null)
  assert.equal(mod.extraNote('With Lena', credits), 'With Lena')
  assert.equal(mod.extraNote('With Lena', undefined), 'With Lena')
  assert.equal(mod.extraNote(undefined, credits), null)
})
