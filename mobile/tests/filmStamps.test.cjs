const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

const lib = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/filmStamps.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: lib })

const korean = { key: 'cinema:Korean', group: 'cinemas', name: 'Korean', glyph: '한', tier: 'bronze', count: 24, at: 10, next: { tier: 'silver', at: 25, left: 1 } }

test('the way to the next tier, in words and in percent', () => {
  assert.equal(lib.stampNextLine(korean), '1 more Korean film for Silver')
  assert.equal(Math.round(lib.stampProgress(korean)), 93)
  assert.equal(lib.stampProgress({ ...korean, next: null }), 100)
  assert.equal(lib.stampTitle(korean), 'Korean Bronze')
  assert.equal(lib.stampTitle({ ...korean, tier: null }), 'Korean')
  assert.equal(lib.stampCount(korean), '24 Korean films')
  const nolan = { ...korean, key: 'director:Christopher Nolan', group: 'directors', name: 'Christopher Nolan', count: 4, at: 3, next: { tier: 'silver', at: 5, left: 1 } }
  assert.equal(lib.stampNextLine(nolan), '1 more Christopher Nolan film for Silver')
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
  // Who directed it, and whether it is a hidden gem, only the server knows: it is asked again.
  for (const key of ['director:Christopher Nolan', 'gems', 'genres', 'decades']) assert.equal(lib.countsFor({ ...korean, key }, { year: 2010 }), true)
  assert.equal(lib.countsFor({ ...korean, key: 'streak' }, { year: 2010 }), false)
})

test('the line above the films: a stamp is earned only when it left its way to that tier; Undo takes it back', () => {
  const nolan = { ...korean, key: 'director:Christopher Nolan', name: 'Christopher Nolan', next: { tier: 'bronze', at: 3, left: 2 } }
  const near = (...stamps) => ({ stamp: stamps[0] || null, near: stamps.map((s) => ({ key: s.key, tier: s.next.tier })) })
  const line = { stamp: korean, earned: null }
  const say = (l) => `${l.stamp.key} ${l.earned}`
  assert.equal(say(lib.stampLineAfter(line, near(nolan))), 'cinema:Korean silver')
  assert.equal(say(lib.stampLineAfter(line, near())), 'cinema:Korean silver')
  // Another one is closest now, but Korean is still one film away: nothing was earned.
  assert.equal(say(lib.stampLineAfter(line, near(nolan, korean))), 'director:Christopher Nolan null')
  // Two films away before: it can't have been earned with one.
  assert.equal(say(lib.stampLineAfter({ stamp: nolan, earned: null }, near(korean))), 'cinema:Korean null')
  const earned = { stamp: korean, earned: 'silver' }
  assert.equal(say(lib.stampLineAfter(earned, near(korean))), 'cinema:Korean null', 'taken back')
  assert.equal(say(lib.stampLineAfter(earned, near(nolan))), 'director:Christopher Nolan null', 'the next answer moves on')
  assert.equal(say(lib.stampLineAfter(earned, near())), 'cinema:Korean silver', 'the line keeps its place')
  // A server that doesn't say which are close: never a false "earned".
  assert.equal(say(lib.stampLineAfter(line, { stamp: null })), 'cinema:Korean null')
})
