import test from 'node:test'
import assert from 'node:assert/strict'
import { starterPicks, STARTER_COUNT } from '../lib/films/starterPicks.js'
import { languageGroup } from '../lib/films/filmFeatures.js'

test('a full, global grid: every region, no cinema holding most of it', () => {
  for (const seed of ['a', 'b', 'c', 'user-42:0']) {
    const films = starterPicks(seed)
    assert.equal(films.length, STARTER_COUNT)
    assert.equal(new Set(films.map((f) => f.id)).size, films.length)
    const regions = new Map()
    for (const f of films) regions.set(languageGroup(f.origin_language), (regions.get(languageGroup(f.origin_language)) || 0) + 1)
    assert.ok(regions.size >= 6, [...regions.keys()].join(', '))
    for (const [region, n] of regions) assert.ok(n <= 11, `${region}: ${n}`)
    const languages = new Map()
    for (const f of films) languages.set(f.origin_language, (languages.get(f.origin_language) || 0) + 1)
    for (const [language, n] of languages) if (language !== 'English') assert.ok(n <= 5, `${language}: ${n}`)
  }
})

test('random per person and per shuffle, but the same for the same seed', () => {
  const ids = (seed) => starterPicks(seed).map((f) => f.id).join(',')
  assert.equal(ids('x:0'), ids('x:0'))
  assert.notEqual(ids('x:0'), ids('x:1'))
  assert.notEqual(ids('x:0'), ids('y:0'))
})

test('no director or franchise twice', () => {
  const films = starterPicks('z')
  const directors = films.map((f) => f.director).filter(Boolean)
  const families = films.map((f) => f.family).filter(Boolean)
  assert.equal(new Set(directors).size, directors.length)
  assert.equal(new Set(families).size, families.length)
})

test('every kind of film fan finds a film of theirs among the first ones shown', async () => {
  const { FAN_LANES } = await import('../lib/films/starterPicks.js')
  const { enrichFilm } = await import('../lib/films/filmFeatures.js')
  const { movieCatalog } = await import('../movieCatalog.js')
  const byId = new Map(movieCatalog.map((f) => [f.id, enrichFilm(f)]))
  const lanes = Object.keys(FAN_LANES)
  for (const seed of ['a', 'b', 'c', 'user-42:0', 'user-42:1', 'user-7:3']) {
    // The first screen of the list (about a dozen films) covers every lane: Marvel, Nolan, Rajinikanth,
    // a drama, anime, horror, romance, Korean, world, classic and action fans all see one of theirs.
    const firstScreen = starterPicks(seed).slice(0, lanes.length).map((f) => byId.get(f.id))
    for (const lane of lanes) assert.ok(firstScreen.some((f) => FAN_LANES[lane](f)), `${seed}: no film for the ${lane} fan`)
  }
})
