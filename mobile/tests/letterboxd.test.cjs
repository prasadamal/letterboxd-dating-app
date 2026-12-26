const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const fflate = require('fflate')

function load() {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync('lib/letterboxd.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  vm.runInNewContext(code, { exports, require: (name) => (name === 'fflate' ? fflate : require(name)), Uint8Array, Object, Number, Error })
  return exports
}
const raw = load()
// The module runs in its own realm: copy results out so deepEqual compares plain values.
const plain = (v) => JSON.parse(JSON.stringify(v))
const lb = { parseCsv: (...a) => plain(raw.parseCsv(...a)), readLetterboxdExport: (...a) => plain(raw.readLetterboxdExport(...a)), exportSummary: raw.exportSummary }
const u8 = (s) => fflate.strToU8(s)

test('CSV: quoted commas, doubled quotes, line breaks and a byte-order mark', () => {
  const rows = lb.parseCsv('﻿Date,Name,Year\r\n2024-01-02,"Crouching Tiger, Hidden Dragon",2000\n2024-01-03,"He said ""hi""\nthen left",2001\n')
  assert.deepEqual(rows[1], ['2024-01-02', 'Crouching Tiger, Hidden Dragon', '2000'])
  assert.equal(rows[2][1], 'He said "hi"\nthen left')
  assert.equal(rows.length, 3)
})

test('a Letterboxd ZIP: ratings, likes, diary and watchlist; deleted entries and other files left out', () => {
  const zip = fflate.zipSync({
    'ratings.csv': u8('Date,Name,Year,Letterboxd URI,Rating\n2023-05-01,Drishyam,2013,https://boxd.it/a,4.5\n2023-05-02,Bad Film,2020,https://boxd.it/b,1\n'),
    'likes/films.csv': u8('Date,Name,Year,Letterboxd URI\n2023-05-03,Premam,2015,https://boxd.it/c\n'),
    'diary.csv': u8('Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2023-05-04,Drishyam,2013,https://boxd.it/d,4.5,Yes,"cosy, rainy",2023-05-01\n'),
    'watchlist.csv': u8('Date,Name,Year,Letterboxd URI\n2023-05-05,Kantara,2022,https://boxd.it/e\n'),
    'reviews.csv': u8('Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review\n2023-05-04,Drishyam,2013,x,4.5,,My private review\n'),
    'deleted/ratings.csv': u8('Date,Name,Year,Letterboxd URI,Rating\n2023-01-01,Gone,1999,x,5\n')
  })
  const data = lb.readLetterboxdExport(zip, 'letterboxd-me.zip')
  assert.deepEqual(data.ratings.map((r) => [r.name, r.year, r.rating]), [['Drishyam', 2013, 4.5], ['Bad Film', 2020, 1]])
  assert.deepEqual(data.likes.map((l) => l.name), ['Premam'])
  assert.deepEqual(data.diary, [{ name: 'Drishyam', year: 2013, watchedOn: '2023-05-01', rating: 4.5, rewatch: true }])
  assert.deepEqual(data.watchlist, [{ name: 'Kantara', year: 2022 }])
  assert.ok(!JSON.stringify(data).includes('private review'), 'reviews never leave the phone')
  assert.ok(!JSON.stringify(data).includes('Gone'), 'deleted entries are left out')
  assert.equal(lb.exportSummary(data), '2 ratings · 1 liked films · 1 diary entries · 1 on your watchlist')
})

test('a single CSV is recognised by its columns; anything else is refused with a clear message', () => {
  const data = lb.readLetterboxdExport(u8('Date,Name,Year,Letterboxd URI,Rating\n2023-05-01,Drishyam,2013,x,4\n'), 'ratings.csv')
  assert.equal(data.ratings.length, 1)
  assert.throws(() => lb.readLetterboxdExport(u8('a,b\n1,2\n'), 'notes.csv'), /Letterboxd export/)
})

test('a small ZIP that unpacks to more than any export is refused before it is unpacked', () => {
  const zip = fflate.zipSync({ 'ratings.csv': new Uint8Array(60 * 1024 * 1024), 'diary.csv': u8('Date,Name\n') })
  assert.ok(zip.length < 100_000, 'a few KB to pick')
  assert.throws(() => lb.readLetterboxdExport(zip, 'letterboxd-me.zip'), /too big to be a Letterboxd export/)
})

test('import parts: empty parts start off, switched-off parts are sent empty, nothing on means no import', () => {
  const data = { ratings: [{ name: 'A', year: 2000, rating: 4, date: null }], likes: [], diary: [{ name: 'B', year: 2001, watchedOn: '2024-01-01', rating: null, rewatch: false }], watchlist: [{ name: 'C', year: 2002 }] }
  const parts = plain(raw.defaultParts(data))
  assert.deepEqual(parts, { ratings: true, likes: false, diary: true, watchlist: true })
  const sent = plain(raw.selectParts(data, { ...parts, diary: false }))
  assert.equal(sent.ratings.length, 1)
  assert.deepEqual(sent.diary, [], 'the diary was switched off')
  assert.equal(sent.watchlist.length, 1)
  assert.equal(raw.anyPartOn(data, { ratings: false, likes: true, diary: false, watchlist: false }), false, 'only an empty part is on')
  assert.equal(raw.anyPartOn(data, { ratings: false, likes: false, diary: false, watchlist: true }), true)
})
