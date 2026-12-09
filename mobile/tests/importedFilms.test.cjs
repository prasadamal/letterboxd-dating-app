const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const m = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/importedFilms.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText, { exports: m, Number, Array })
const plain = (v) => JSON.parse(JSON.stringify(v))

const film = (id, answer, extra = {}) => ({
  id, title: `Film ${id}`, year: 2000, answer, stars: null, liked: false, watchedOn: null, onWatchlist: false,
  added: { answer: false, diary: 0, watchlist: false }, ...extra
})
const films = [
  film(1, 'love', { stars: 9, added: { answer: true, diary: 1, watchlist: false } }),
  film(2, 'hate', { stars: 2 }),
  film(3, 'meh', { onWatchlist: true }),
  film(4, null, { added: { answer: false, diary: 0, watchlist: true }, onWatchlist: true })
]

test('filters and their counts', () => {
  assert.deepEqual(plain(m.filterCounts(films)), { all: 4, love: 1, hate: 1, meh: 1, skip: 0, none: 1, new: 2 })
  assert.deepEqual(films.filter((f) => m.matchesFilter(f, 'new')).map((f) => f.id), [1, 4])
})

test('labels: Letterboxd half stars and answers', () => {
  assert.equal(m.starsText(9), '★★★★½')
  assert.equal(m.starsText(2), '★')
  assert.equal(m.starsText(null), '')
  assert.equal(m.answerLabel(null), 'Not rated')
  assert.equal(m.answerLabel('hate'), 'Didn’t like')
  assert.equal(m.answerLabel('meh'), 'So-so')
  assert.equal(m.answerLabel('skip'), 'Not seen', 'older imports saved 2½–3★ as not seen')
  assert.deepEqual(plain(m.ANSWERS.map((a) => a.key)), ['love', 'meh', 'hate'], 'imported films were all watched')
})

test('a new answer changes one row; any seen answer leaves the watchlist, "haven\'t seen it" keeps it', () => {
  const liked = m.withAnswer(films, 3, 'love')
  assert.deepEqual([liked[2].answer, liked[2].onWatchlist], ['love', false])
  assert.equal(liked[0], films[0], 'other rows are untouched')
  const skipped = m.withAnswer(films, 4, 'skip')
  assert.deepEqual([skipped[3].answer, skipped[3].onWatchlist], ['skip', true])
  const soSo = m.withAnswer(films, 4, 'meh')
  assert.deepEqual([soSo[3].answer, soSo[3].onWatchlist], ['meh', false], 'seen it, so-so is seen')
  assert.equal(films[2].answer, 'meh', 'the old list is not changed')
})

test('a saved import is shown only to the account that ran it; bad rows are dropped', () => {
  const saved = { owner: 'a', savedAt: '2026-12-08T10:00:00Z', films: [films[0], { id: 'x' }, null] }
  assert.equal(m.readSaved(saved, 'b'), null, 'another account')
  assert.equal(m.readSaved(saved, null), null, 'signed out')
  assert.equal(m.readSaved({ owner: 'a' }, 'a'), null, 'malformed')
  assert.deepEqual(plain(m.readSaved(saved, 'a')).films.map((f) => f.id), [1])
})
