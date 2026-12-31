import test from 'node:test'
import assert from 'node:assert/strict'
import { DECK_MIX, seriesPlaces } from '../config/deckMix.js'
import { films2026, leadFilm } from '../data/catalog2026.js'
import { EDITORIAL_COUNT, editorialPicks, NEW_PLACES } from '../lib/films/starterPicks.js'

test('the deck mix is global, with half series as far as the catalogue has them', () => {
  assert.equal(DECK_MIX.home, null)
  assert.equal(seriesPlaces(15, 0), 0, 'no series in the catalogue: every place is a film')
  assert.equal(seriesPlaces(15, 100), 8)
  assert.equal(seriesPlaces(10, 3), 3, 'never more than the catalogue can fill')
  assert.equal(seriesPlaces(10, 100, 0), 0)
})

test('fifteen editorial picks, none already answered, the same for the same seed and new on shuffle', () => {
  const first = editorialPicks('member')
  assert.equal(first.length, EDITORIAL_COUNT)
  assert.equal(new Set(first.map((f) => f.id)).size, EDITORIAL_COUNT)
  assert.deepEqual(editorialPicks('member').map((f) => f.id), first.map((f) => f.id))
  const answered = new Set(first.slice(0, 5).map((f) => f.id))
  const after = editorialPicks('member', answered)
  assert.ok(after.every((f) => !answered.has(f.id)), 'answered films are left out')
  const shuffled = editorialPicks('member', new Set(), { shuffle: 1 })
  assert.notDeepEqual(shuffled.map((f) => f.id), first.map((f) => f.id))
})

test('a global mix: more than one region and both modern films and classics over a few shuffles', () => {
  const picks = [0, 1, 2].flatMap((n) => editorialPicks('mix', new Set(), { shuffle: n }))
  const languages = new Set(picks.map((f) => f.origin_language))
  assert.ok(languages.size >= 5, `languages: ${[...languages].join(', ')}`)
  assert.ok(picks.some((f) => f.year < 1980) && picks.some((f) => f.year >= 2010))
})

test('new films: one on top and two further down, others on each shuffle, and none once they are all answered', () => {
  const ids = new Set(films2026.map((f) => f.id))
  const places = (picks) => picks.flatMap((f, i) => (ids.has(f.id) ? [i] : []))
  const shown = new Set()
  const mixes = Math.ceil(films2026.length / NEW_PLACES)
  for (let n = 0; n < mixes; n += 1) {
    const picks = editorialPicks('new', new Set(), { shuffle: n })
    assert.equal(picks.length, EDITORIAL_COUNT)
    assert.equal(new Set(picks.map((f) => f.id)).size, EDITORIAL_COUNT)
    assert.deepEqual(places(picks), [0, 5, 10])
    for (const f of picks) if (ids.has(f.id)) shown.add(f.id)
  }
  assert.equal(shown.size, films2026.length, 'every new film comes up within a few shuffles')

  const left = films2026.slice(0, NEW_PLACES - 1).map((f) => f.id)
  const most = editorialPicks('new', new Set([...ids].filter((id) => !left.includes(id))))
  assert.deepEqual(most.filter((f) => ids.has(f.id)).map((f) => f.id).sort(), [...left].sort())
  assert.equal(most.length, EDITORIAL_COUNT)
  const none = editorialPicks('new', ids)
  assert.equal(none.length, EDITORIAL_COUNT)
  assert.deepEqual(places(none), [])
})

test('Explore opens with the film people talk about now, for everyone, until they have answered it', () => {
  const lead = films2026.find((f) => f.id === leadFilm)
  assert.equal(lead?.title, 'Irandu Vaanam')
  const after = new Set()
  for (let n = 0; n < 30; n += 1) {
    assert.equal(editorialPicks(`member${n}`)[0].id, leadFilm)
    assert.notEqual(editorialPicks(`member${n}`, new Set(), { shuffle: 1 })[0].id, leadFilm, 'a shuffle brings another')
    const next = editorialPicks(`member${n}`, new Set([leadFilm]))
    assert.ok(next.every((f) => f.id !== leadFilm))
    after.add(next[0].id)
  }
  assert.ok(after.size > 5, 'then each member has an order of their own')
  // Shuffles far apart (the app asks for spare films with 500 and more) still give whole mixes.
  for (const shuffle of [500, 501, 1000]) assert.equal(new Set(editorialPicks('member', new Set(), { shuffle }).map((f) => f.id)).size, EDITORIAL_COUNT)
})
