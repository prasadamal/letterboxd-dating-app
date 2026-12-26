import test from 'node:test'
import assert from 'node:assert/strict'
import { STARTER_COUNT, TASTE_GENRES, TASTE_LANGUAGES, tastePicks } from '../lib/films/starterPicks.js'

const top = (taste, n = 10) => tastePicks(taste).slice(0, n)
const languages = (films) => [...new Set(films.map((f) => f.origin_language))].sort()

test('every language has a top ten of its own films, and every genre one from several cinemas', () => {
  for (const language of TASTE_LANGUAGES) {
    const films = top({ languages: [language] })
    assert.equal(films.length, 10, language)
    if (language === 'World') assert.ok(films.every((f) => !TASTE_LANGUAGES.includes(f.origin_language)) && languages(films).length > 3)
    else assert.deepEqual(languages(films), [language])
    assert.equal(new Set(films.map((f) => f.id)).size, 10, 'no film twice')
  }
  for (const genre of TASTE_GENRES) {
    const films = top({ genres: [genre] })
    assert.ok(films.every((f) => f.genres.includes(genre)), genre)
    assert.ok(languages(films).length >= 3, `${genre}: ${languages(films)}`)
  }
})

test('chosen languages take turns, so each is in the first ones shown', () => {
  assert.deepEqual(languages(top({ languages: ['Marathi', 'Hindi', 'Korean'] }, 3)), ['Hindi', 'Korean', 'Marathi'])
})

test('one film per franchise comes before its sequels', () => {
  const families = top({ languages: ['Malayalam'] }).map((f) => f.family).filter(Boolean)
  assert.equal(new Set(families).size, families.length)
})

test('a genre a language has few films of: those first, then its other films', () => {
  const films = top({ languages: ['Kannada'], genres: ['Horror'] })
  assert.ok(films[0].genres.includes('Horror'))
  assert.deepEqual(languages(films), ['Kannada'])
  assert.equal(films.length, 10)
})

test('the next ones for each page, and from the start again after the last', () => {
  const ids = (page) => tastePicks({ languages: ['Marathi'], page }).map((f) => f.id)
  const seen = new Set()
  let page = 0
  for (; page < 50 && !seen.has(ids(page)[0]); page += 1) ids(page).forEach((id) => seen.add(id))
  assert.ok(page < 50)
  assert.deepEqual(ids(page), ids(0))
  assert.equal(tastePicks({ languages: ['Hindi'] }).length, STARTER_COUNT)
})
