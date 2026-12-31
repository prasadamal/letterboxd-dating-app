import test from 'node:test'
import assert from 'node:assert/strict'
import { DECK_MIX, seriesPlaces } from '../config/deckMix.js'
import { films2026 } from '../data/catalog2026.js'
import { EDITORIAL_COUNT, editorialPicks, NEW_PLACES } from '../lib/films/starterPicks.js'

test('the deck mix is global, with half series as far as the catalogue has them', () => {
  assert.equal(DECK_MIX.home, null)
  assert.equal(seriesPlaces(15, 0), 0, 'no series in the catalogue: every place is a film')
  assert.equal(seriesPlaces(15, 100), 8)
  assert.equal(seriesPlaces(10, 3), 3, 'never more than the catalogue can fill')
  assert.equal(seriesPlaces(10, 100, 0), 0)
})

test('fifteen editorial picks, none already answered, the same for the same seed and new on shuffle', () => {
  const first = editorialPicks('member:0')
  assert.equal(first.length, EDITORIAL_COUNT)
  assert.equal(new Set(first.map((f) => f.id)).size, EDITORIAL_COUNT)
  assert.deepEqual(editorialPicks('member:0').map((f) => f.id), first.map((f) => f.id))
  const answered = new Set(first.slice(0, 5).map((f) => f.id))
  const after = editorialPicks('member:0', answered)
  assert.ok(after.every((f) => !answered.has(f.id)), 'answered films are left out')
  const shuffled = editorialPicks('member:1')
  assert.notDeepEqual(shuffled.map((f) => f.id), first.map((f) => f.id))
})

test('a global mix: more than one region and both modern films and classics over a few shuffles', () => {
  const picks = [0, 1, 2].flatMap((n) => editorialPicks(`mix:${n}`))
  const languages = new Set(picks.map((f) => f.origin_language))
  assert.ok(languages.size >= 5, `languages: ${[...languages].join(', ')}`)
  assert.ok(picks.some((f) => f.year < 1980) && picks.some((f) => f.year >= 2010))
})

test('new films: one on top and two further down, others on each shuffle, and none once they are all answered', () => {
  const ids = new Set(films2026.map((f) => f.id))
  const places = (picks) => picks.flatMap((f, i) => (ids.has(f.id) ? [i] : []))
  const shown = new Set()
  for (let n = 0; n < 40; n += 1) {
    const picks = editorialPicks(`new:${n}`)
    assert.equal(picks.length, EDITORIAL_COUNT)
    assert.equal(new Set(picks.map((f) => f.id)).size, EDITORIAL_COUNT)
    assert.deepEqual(places(picks), [0, 5, 10])
    for (const f of picks) if (ids.has(f.id)) shown.add(f.id)
  }
  assert.equal(shown.size, films2026.length, 'every new film comes up')

  const left = films2026.slice(0, NEW_PLACES - 1).map((f) => f.id)
  const most = editorialPicks('new:0', new Set([...ids].filter((id) => !left.includes(id))))
  assert.deepEqual(most.filter((f) => ids.has(f.id)).map((f) => f.id).sort(), [...left].sort())
  assert.equal(most.length, EDITORIAL_COUNT)
  const none = editorialPicks('new:0', ids)
  assert.equal(none.length, EDITORIAL_COUNT)
  assert.deepEqual(places(none), [])
})
