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
  assert.deepEqual(JSON.parse(JSON.stringify(pickSuggestions('loved', rated, starter, [6]).map((x) => x.id))), [1, 3, 5])
  assert.deepEqual(JSON.parse(JSON.stringify(pickSuggestions('hated', rated, starter, []).map((x) => x.id))), [2, 3, 5, 6, 1])
  const many = Array.from({ length: 40 }, (_, i) => f(100 + i))
  assert.equal(pickSuggestions('loved', [], many, []).length, SUGGESTIONS)
})
