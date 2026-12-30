const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/topFour.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
}).outputText, { exports: exports_ })
const { togglePick, removePick, nextKind, nextQuestion, undoLast, topFourComplete, pickedAs, topFourBody, needsTopFour, replacePick, rowsLayout, EMPTY_TOP_FOUR } = exports_

const film = (id) => ({ id, title: `Film ${id}` })

test('two loved, then two can’t-stand, then complete', () => {
  let picks = EMPTY_TOP_FOUR
  assert.equal(nextKind(picks), 'loved')
  picks = togglePick(picks, 'loved', film(1)).picks
  picks = togglePick(picks, 'loved', film(2)).picks
  assert.equal(nextKind(picks), 'hated')
  assert.equal(togglePick(picks, 'loved', film(3)).result, 'full')
  picks = togglePick(picks, 'hated', film(4)).picks
  assert.equal(topFourComplete(picks), false)
  picks = togglePick(picks, 'hated', film(5)).picks
  assert.equal(topFourComplete(picks), true)
  assert.deepEqual(JSON.parse(JSON.stringify(topFourBody(picks))), { loved: [1, 2], hated: [4, 5] })
})

test('tapping a chosen film takes it out; a film moves between lists, never in both', () => {
  let picks = togglePick(EMPTY_TOP_FOUR, 'loved', film(1)).picks
  const again = togglePick(picks, 'loved', film(1))
  assert.equal(again.result, 'removed')
  assert.equal(again.picks.loved.length, 0)
  const moved = togglePick(picks, 'hated', film(1))
  assert.equal(moved.result, 'moved')
  assert.equal(pickedAs(moved.picks, 1), 'hated')
  assert.equal(moved.picks.loved.length, 0)
  picks = removePick(moved.picks, 'hated', 0)
  assert.equal(pickedAs(picks, 1), null)
})

test('the top-four step shows for an account with no picks at all', () => {
  assert.equal(needsTopFour({ topFilms: [], hatedFilms: [] }), true)
  assert.equal(needsTopFour({}), true)
  assert.equal(needsTopFour({ topFilms: [film(1)], hatedFilms: [] }), false)
  assert.equal(needsTopFour(null), false)
})

test('one question per screen: love, love, can’t stand, can’t stand, then done; Back undoes the last pick', () => {
  let picks = EMPTY_TOP_FOUR
  const asked = []
  for (const id of [1, 2, 3, 4]) {
    const q = nextQuestion(picks)
    asked.push([q.step, q.kind, q.title])
    picks = togglePick(picks, q.kind, film(id)).picks
  }
  assert.deepEqual(asked, [
    [1, 'loved', 'A film you love'],
    [2, 'loved', 'Another film you love'],
    [3, 'hated', 'A film you can’t stand'],
    [4, 'hated', 'Another film you can’t stand']
  ])
  assert.equal(nextQuestion(picks), null)
  picks = undoLast(picks)
  assert.deepEqual(JSON.parse(JSON.stringify(topFourBody(picks))), { loved: [1, 2], hated: [3] })
  picks = undoLast(undoLast(undoLast(picks)))
  assert.equal(nextQuestion(picks).step, 1)
  assert.equal(undoLast(picks), picks)
})

test('the four fit the space they get: no page scroll, on a small phone or a big one', () => {
  for (const [w, h] of [[272, 200], [327, 300], [342, 420], [342, 600], [512, 700]]) {
    const { stacked, poster } = rowsLayout(w, h)
    assert.ok(poster > 40, `${w}x${h}: posters too small (${poster})`)
    const used = stacked ? 10 + 2 * (22 + 8 + 34 + poster * 1.45) : 22 + 8 + 34 + poster * 1.45
    assert.ok(used <= h + 1, `${w}x${h}: needs ${used}`)
    const across = stacked ? 2 * poster + 10 : 4 * poster + 3 * 10 + 12
    assert.ok(across <= w + 1, `${w}x${h}: ${across} wide`)
  }
  // Short space: the four go side by side; tall space: two rows. Never bigger than 140.
  assert.equal(rowsLayout(342, 200).stacked, false)
  assert.equal(rowsLayout(342, 700).stacked, true)
  assert.ok(rowsLayout(2000, 2000).poster <= 140)
  assert.equal(rowsLayout(0, 0).poster, 0)
})

test('one of the four can be changed in its place, never into a film that is already there', () => {
  const four = { loved: [film(1), film(2)], hated: [film(3), film(4)] }
  const changed = replacePick(four, 'loved', 0, film(9))
  assert.deepEqual(JSON.parse(JSON.stringify(topFourBody(changed))), { loved: [9, 2], hated: [3, 4] })
  assert.equal(topFourComplete(changed), true)
  assert.equal(replacePick(four, 'loved', 0, film(4)), four)
  assert.equal(replacePick(four, 'hated', 5, film(9)), four)
})
