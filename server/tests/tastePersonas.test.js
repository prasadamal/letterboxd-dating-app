import test from 'node:test'
import assert from 'node:assert/strict'
import { movieCatalog } from '../movieCatalog.js'
import { enrichFilm } from '../lib/films/filmFeatures.js'
import { seededRandom } from '../lib/films/dailyPicker.js'
import { compareTaste } from '../lib/tasteMatch.js'

// Kinds of fans the taste profile has to tell apart, and connect, with no cinema favoured: a Marvel-only
// fan who never watches subtitled films, a Nolan-only fan, a Rajinikanth fan, a world-cinema fan and a
// Korean-cinema fan. Each fan answers a different random handful of films, so two fans of the same kind
// rarely rate the same titles: they have to meet through the profile (franchise, director, star, cinema).
const films = movieCatalog.map(enrichFilm)
const marvelTitles = [
  ['Iron Man', 2008], ['The Avengers', 2012], ['Captain America: The Winter Soldier', 2014], ['Guardians of the Galaxy', 2014],
  ['Black Panther', 2018], ['Avengers: Infinity War', 2018], ['Avengers: Endgame', 2019], ['Spider-Man: No Way Home', 2021],
  ['Doctor Strange', 2016], ['Thor: Ragnarok', 2017]
]
let nextId = 9_000_000
const marvel = marvelTitles.map(([title, year]) =>
  movieCatalog.find((f) => f.title === title && f.year === year) || { id: (nextId += 1), title, year, origin_language: 'English', genres: ['Action', 'Sci-Fi'], popularity: 78, tags: [] }
).map(enrichFilm)
const pools = {
  marvel,
  nolan: films.filter((f) => f.director === 'Christopher Nolan'),
  rajini: films.filter((f) => f.stars.includes('Rajinikanth')),
  world: films.filter((f) => ['Japanese', 'French', 'Spanish', 'Mandarin', 'Italian', 'Persian'].includes(f.language)),
  korean: films.filter((f) => f.language === 'Korean'),
  english: films.filter((f) => f.language === 'English' && !f.family && f.director !== 'Christopher Nolan')
}

// What each kind of fan does with a film from each pool: love, hate, skip (haven't seen), or a number:
// the chance they liked it (they have seen it).
const KINDS = {
  marvel: { marvel: 'love', nolan: 0.7, rajini: 'skip', world: 'skip', korean: 'skip', english: 0.5 },
  nolan: { marvel: 0.6, nolan: 'love', rajini: 'skip', world: 'skip', korean: 'skip', english: 0.5 },
  rajini: { marvel: 'skip', nolan: 'skip', rajini: 'love', world: 'skip', korean: 'skip', english: 'skip' },
  world: { marvel: 'hate', nolan: 0.6, rajini: 'skip', world: 'love', korean: 'love', english: 0.5 },
  korean: { marvel: 'skip', nolan: 0.6, rajini: 'skip', world: 0.5, korean: 'love', english: 'skip' }
}

function makeFan(kind, n) {
  const rng = seededRandom(`persona:${kind}:${n}`)
  const fan = { id: `${kind}-${n}`, kind, love: new Set(), hate: new Set(), skip: new Set(), films: new Map(), titles: new Map() }
  for (const [pool, how] of Object.entries(KINDS[kind])) {
    const list = [...pools[pool]].sort(() => rng() - 0.5).slice(0, 4)
    for (const film of list) {
      fan.films.set(film.id, film)
      fan.titles.set(film.id, film.title)
      const answer = typeof how === 'number' ? (rng() < how ? 'love' : 'hate') : how
      fan[answer].add(film.id)
    }
  }
  return fan
}

const fans = Object.keys(KINDS).flatMap((kind) => Array.from({ length: 6 }, (_, n) => makeFan(kind, n)))
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length
const avgScore = (a, b) => mean(fans.filter((x) => x.kind === a).flatMap((x) => fans.filter((y) => y.kind === b && y !== x).map((y) => compareTaste(x, y).score)))

test('every pool has films, so the check means something', () => {
  for (const [name, pool] of Object.entries(pools)) assert.ok(pool.length >= 4, `${name}: ${pool.length}`)
})

test('each kind of fan matches best with their own kind, whatever cinema it is', () => {
  for (const kind of Object.keys(KINDS)) {
    const own = avgScore(kind, kind)
    for (const other of Object.keys(KINDS)) {
      if (other === kind) continue
      assert.ok(own > avgScore(kind, other), `${kind}: own ${own.toFixed(1)} vs ${other} ${avgScore(kind, other).toFixed(1)}`)
    }
  }
})

test('taste connects across kinds: a Marvel fan is closer to a Nolan fan than to a world-cinema fan who dislikes Marvel', () => {
  assert.ok(avgScore('marvel', 'nolan') > avgScore('marvel', 'world'))
})

test('the reasons name what two fans share: the franchise, the director, the star, the cinema', () => {
  const reasonsOf = (kind) => compareTaste(fans.find((f) => f.id === `${kind}-0`), fans.find((f) => f.id === `${kind}-1`)).reasons.join(' | ')
  assert.match(reasonsOf('marvel'), /Marvel/)
  assert.match(reasonsOf('nolan'), /Nolan/)
  assert.match(reasonsOf('rajini'), /Rajinikanth|Tamil/)
  assert.match(reasonsOf('korean'), /Korean/)
})

test('nobody is shut out: every pair still gets a score, and different tastes sit near the middle, not at zero', () => {
  for (const a of fans) {
    for (const b of fans) {
      if (a === b) continue
      const { score } = compareTaste(a, b)
      assert.ok(score >= 15 && score <= 99, `${a.id} ↔ ${b.id}: ${score}`)
    }
  }
})

if (process.env.PRINT_PERSONAS) {
  const kinds = Object.keys(KINDS)
  console.log(['', ...kinds].map((k) => k.padEnd(8)).join(''))
  for (const a of kinds) console.log([a, ...kinds.map((b) => avgScore(a, b).toFixed(0))].map((k) => String(k).padEnd(8)).join(''))
  console.log(compareTaste(fans[0], fans[1]).reasons, compareTaste(fans[12], fans[13]).reasons)
}
