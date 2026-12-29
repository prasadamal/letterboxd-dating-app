const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const mod = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/pickSuggestions.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: mod, Set })
const { pickSuggestions, SUGGESTIONS } = mod

test('top four suggestions: your own ratings first, then well-known films, never one already picked', () => {
  const f = (id) => ({ id, title: `Film ${id}` })
  const rated = [{ rating: 'love', film: f(1) }, { rating: 'hate', film: f(2) }, { rating: 'love', film: f(3) }, { rating: 'meh', film: f(4) }]
  const starter = [f(3), f(5), f(6), f(1)]
  assert.deepEqual(JSON.parse(JSON.stringify(pickSuggestions('loved', [], rated, starter, [6]).map((x) => x.id))), [1, 3, 5])
  assert.deepEqual(JSON.parse(JSON.stringify(pickSuggestions('hated', [], rated, starter, []).map((x) => x.id))), [2, 3, 5, 6, 1])
  const many = Array.from({ length: 40 }, (_, i) => f(100 + i))
  assert.equal(pickSuggestions('loved', [], [], many, []).length, SUGGESTIONS)
})

test('films with the most stars in the diary come first for a loved one, those with the fewest for one you can’t stand', () => {
  const f = (id) => ({ id, title: `Film ${id}` })
  const diary = [{ stars: 7, film: f(1) }, { stars: null, film: f(2) }, { stars: 10, film: f(3) }, { stars: 2, film: f(4) }, { stars: 10, film: f(5) }, { stars: 6, film: f(6) }, { stars: 4, film: f(7) }]
  const rated = [{ rating: 'love', film: f(8) }, { rating: 'hate', film: f(9) }]
  assert.deepEqual(JSON.parse(JSON.stringify(pickSuggestions('loved', diary, rated, [], []).map((x) => x.id))), [3, 5, 1, 8])
  assert.deepEqual(JSON.parse(JSON.stringify(pickSuggestions('hated', diary, rated, [], []).map((x) => x.id))), [4, 7, 9])
})
