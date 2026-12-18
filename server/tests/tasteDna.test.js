import test from 'node:test'
import assert from 'node:assert/strict'
import { movieCatalog } from '../movieCatalog.js'
import { enrichFilm } from '../lib/films/filmFeatures.js'
import { tasteDna } from '../lib/tasteDna.js'

const rows = (filter, rating, n = 6) => movieCatalog.filter((f) => filter(enrichFilm(f))).slice(0, n).map((f) => ({ rating, ...f }))
const marvel = [['Iron Man', 2008], ['The Avengers', 2012], ['Thor: Ragnarok', 2017], ['Black Panther', 2018], ['Avengers: Endgame', 2019]].map(
  ([title, year], i) => ({ rating: 'love', id: 9_100_000 + i, title, year, origin_language: 'English', genres: ['Action'], popularity: 80, tags: [] })
)

test('a Marvel-only fan: anchored on Marvel, big-screen entertainers, rarely watches subtitled cinemas', () => {
  const dna = tasteDna([...marvel, ...rows((f) => f.language === 'Korean', 'skip', 4), ...rows((f) => f.language === 'French', 'skip', 4)])
  assert.equal(dna.anchors[0].name, 'Marvel')
  assert.equal(dna.anchors[0].kind, 'family')
  assert.equal(dna.style.label, 'Big-screen entertainers')
  assert.equal(dna.range.label, 'Focused')
  assert.deepEqual(new Set(dna.rarelyWatches), new Set(['Korean cinema', 'French cinema']))
})

test('a Nolan fan: anchored on the director', () => {
  const dna = tasteDna(rows((f) => f.director === 'Christopher Nolan', 'love', 8))
  assert.equal(dna.anchors[0].name, 'Christopher Nolan')
})

test('a regional star-film fan: anchored on the star and the cinema; a mass film counts as an entertainer', () => {
  const dna = tasteDna(rows((f) => f.stars[0] === 'Rajinikanth', 'love', 6))
  const names = dna.anchors.map((a) => a.name)
  assert.ok(names.includes('Rajinikanth') && names.includes('Tamil'), names.join(', '))
  assert.equal(dna.style.label, 'Big-screen entertainers')
})

test('a world-cinema fan: an explorer across cinemas, none of them home', () => {
  const dna = tasteDna(['Korean', 'Japanese', 'French', 'Spanish', 'Hindi', 'Persian'].flatMap((l) => rows((f) => f.language === l, 'love', 2)))
  assert.equal(dna.range.label, 'Explorer')
  assert.ok(dna.range.cinemas >= 5)
})

test('a pick that was also rated counts once; dislikes become "can’t stand"', () => {
  const nolan = rows((f) => f.director === 'Christopher Nolan', 'hate', 2)
  const picked = rows((f) => f.stars[0] === 'Rajinikanth', 'love', 1)
  const dna = tasteDna([...nolan, ...picked], { loved: picked, hated: [nolan[0]] })
  assert.ok(dna.cantStand.includes('Christopher Nolan'))
  assert.equal(dna.rated, 3)
})
