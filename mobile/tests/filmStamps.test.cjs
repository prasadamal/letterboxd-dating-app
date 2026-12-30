const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const lib = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/filmStamps.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: lib })

const korean = { key: 'cinema:Korean', group: 'cinemas', name: 'Korean', glyph: '한', tier: 'bronze', count: 24, at: 10, next: { tier: 'silver', at: 25, left: 1 } }

test('the way to the next tier, in words and in percent', () => {
  assert.equal(lib.stampNextLine(korean), '1 more Korean film for Korean Silver')
  assert.equal(Math.round(lib.stampProgress(korean)), 93)
  assert.equal(lib.stampProgress({ ...korean, next: null }), 100)
  assert.equal(lib.stampTitle(korean), 'Korean Bronze')
  assert.equal(lib.stampTitle({ ...korean, tier: null }), 'Korean')
  assert.equal(lib.stampCount(korean), '24 Korean films')
  const nolan = { ...korean, key: 'director:Christopher Nolan', group: 'directors', name: 'Christopher Nolan', count: 4, at: 3, next: { tier: 'silver', at: 5, left: 1 } }
  assert.equal(lib.stampNextLine(nolan), '1 more film by Christopher Nolan for Christopher Nolan Silver')
  const streak = { ...korean, key: 'streak', group: 'habits', name: 'Daily Streak', count: 23, at: 7, next: { tier: 'silver', at: 30, left: 7 } }
  assert.equal(lib.stampNextLine(streak), '7 more days for Daily Streak Silver')
})

test('the book groups stamps, held ones first', () => {
  const locked = { ...korean, key: 'cinema:French', name: 'French', tier: null }
  const groups = lib.stampGroups([locked, korean, { ...korean, key: 'streak', group: 'habits' }])
  assert.equal(groups.map((g) => g.group).join(), 'cinemas,habits')
  assert.equal(groups[0].stamps.map((s) => s.key).join(), 'cinema:Korean,cinema:French')
})

test('which films move a stamp', () => {
  assert.equal(lib.countsFor(korean, { origin_language: 'Korean' }), true)
  assert.equal(lib.countsFor(korean, { origin_language: 'Japanese' }), false)
  assert.equal(lib.countsFor({ ...korean, key: 'genre:Horror', name: 'Horror' }, { genres: ['Horror'] }), true)
  assert.equal(lib.countsFor({ ...korean, key: 'classics' }, { year: 1957 }), true)
  assert.equal(lib.countsFor({ ...korean, key: 'director:Christopher Nolan' }, { year: 2010 }), false)
})
