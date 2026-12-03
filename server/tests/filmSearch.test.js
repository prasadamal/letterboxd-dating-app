import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildPeopleIndex, fold, matchGenre, matchLanguage, matchPeople, mergeResults, peopleFilms } from '../lib/filmSearch.js'
import { filmFacts } from '../data/filmFacts.js'

const wikidata = JSON.parse(fs.readFileSync(new URL('../data/wikidataFacts.json', import.meta.url), 'utf8')).films
const index = buildPeopleIndex(wikidata, filmFacts)

test('search finds films by director, with why it matched', () => {
  const films = peopleFilms(matchPeople('nolan', index))
  assert.ok(films.size >= 8, `Nolan films: ${films.size}`)
  assert.equal(films.get('Interstellar|2014'), 'Directed by Christopher Nolan')
  assert.equal(films.get('Dunkirk|2017'), 'Directed by Christopher Nolan')
})

test('search finds films by actor from the start of any part of their name', () => {
  const films = peopleFilms(matchPeople('fahadh', index))
  assert.equal(films.get('Kumbalangi Nights|2019'), 'With Fahadh Faasil')
  assert.ok(peopleFilms(matchPeople('faasil', index)).has('Joji|2021'))
  // Two words narrow it to the whole name.
  assert.ok(peopleFilms(matchPeople('bong joon', index)).has('Parasite|2019'))
})

test('a director is named as the director even when also in the cast', () => {
  const people = buildPeopleIndex({ 'Film|2020': { directors: ['Ann Maker'], cast: ['Ann Maker', 'Bo Star'] } }, {})
  assert.equal(peopleFilms(matchPeople('maker', people)).get('Film|2020'), 'Directed by Ann Maker')
  assert.equal(peopleFilms(matchPeople('star', people)).get('Film|2020'), 'With Bo Star')
})

test('short or unmatched terms find no people', () => {
  assert.deepEqual(matchPeople('no', index), [])
  assert.deepEqual(matchPeople('zzzqx', index), [])
  assert.deepEqual(matchPeople('nolan', null), [])
})

test('languages and genres match by name or their first letters', () => {
  const languages = new Set(['English', 'Malayalam', 'Korean', 'Hindi', 'Tamil'])
  assert.equal(matchLanguage('mal', languages), 'Malayalam')
  assert.equal(matchLanguage('KOREAN', languages), 'Korean')
  assert.equal(matchLanguage('ma', languages), null, 'two letters are too few')
  assert.equal(matchLanguage('xyz', languages), null)
  const genres = new Set(['Drama', 'Horror', 'Sci-Fi', 'Romance', 'Animation'])
  assert.equal(matchGenre('horror', genres), 'Horror')
  assert.equal(matchGenre('sci-fi', genres), 'Sci-Fi')
  assert.equal(matchGenre('science fiction', genres), 'Sci-Fi')
  assert.equal(matchGenre('rom', genres), 'Romance')
  assert.equal(matchGenre('anime', genres), 'Animation')
  assert.equal(matchGenre('dr', genres), null)
})

test('results list titles first, then people, genre and language, each film once', () => {
  const film = (id) => ({ id })
  const merged = mergeResults([
    [{ film: film(1), note: null }],
    [{ film: film(2), note: 'Directed by X' }, { film: film(1), note: 'With Y' }],
    [{ film: film(3), note: null }],
    [{ film: film(2), note: null }, { film: film(4), note: null }]
  ])
  assert.deepEqual(merged.map((m) => m.film.id), [1, 2, 3, 4])
  assert.equal(merged[0].note, null, 'a title match keeps its own (no) note')
  assert.equal(merged[1].note, 'Directed by X')
  assert.equal(mergeResults([[{ film: film(1) }, { film: film(2) }, { film: film(3) }]], 2).length, 2)
})

test('accents and case never stop a match', () => {
  assert.equal(fold('Amélie'), 'amelie')
  const people = buildPeopleIndex({ 'Amélie|2001': { directors: ['Jean-Pierre Jeunet'], cast: ['Audrey Tautou'] } }, {})
  assert.ok(peopleFilms(matchPeople('jeunet', people)).has('Amélie|2001'))
  assert.ok(peopleFilms(matchPeople('pierre', people)).has('Amélie|2001'))
})
