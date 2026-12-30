import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { ARCHETYPES, MIN_RATED, answeredFromDailyTen, filmFavourites, filmPersonality, personalityBadge } from '../lib/filmPersonality.js'
import { focusWords } from '../lib/personalityNames.js'
import { coreCatalog } from '../movieCatalog.js'
import { evaluate } from '../scripts/evaluatePersonality.js'

// A small fake catalog keeps the baselines predictable: 10% romance, 20% Indian, 40% drama…
const baselines = {
  romantic: 0.1, thrill: 0.15, horror: 0.06, scifi: 0.1, animation: 0.1, feelgood: 0.1, action: 0.1,
  drama: 0.3, docs: 0.03, canon: 0.15, gems: 0.26
}
const film = (rating, genres, extra = {}) => ({ rating, genres, origin_language: 'English', year: 2010, popularity: 70, tags: [], ...extra })
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i))

test('fewer than MIN_RATED likes and dislikes is a Fresh Reel with progress', () => {
  const p = filmPersonality(many(MIN_RATED - 1, () => film('love', ['Romance'])), { baselines })
  assert.equal(p.key, 'fresh')
  assert.equal(p.ready, false)
  assert.deepEqual(p.progress, { rated: MIN_RATED - 1, needed: MIN_RATED })
  assert.equal(personalityBadge(p), null)
})

test("haven't-seen answers never count", () => {
  const rated = [...many(5, () => film('love', ['Romance'])), ...many(10, () => film('skip', ['Horror']))]
  assert.equal(filmPersonality(rated, { baselines }).key, 'fresh')
})

test('a distinctive genre beats a common one', () => {
  // 40% romance (4x what is usual) vs 60% drama (2x what is usual), and nothing else that stands out.
  const rated = [
    ...many(8, () => film('love', ['Romance', 'Drama'])),
    ...many(4, () => film('love', ['Drama'])),
    ...many(8, (i) => film('love', [['Sci-Fi', 'Action', 'Thriller', 'Comedy'][i % 4]])),
    ...many(4, () => film('hate', ['Horror']))
  ]
  const p = filmPersonality(rated, { baselines })
  assert.equal(p.key, 'romantic')
  assert.equal(p.name, ARCHETYPES.romantic.name)
  assert.ok(p.ready)
})

test('one cinema makes a Cinema Loyalist, whichever cinema it is; subtitles across languages make a World Cinema Nomad', () => {
  for (const language of ['Malayalam', 'Korean', 'Spanish']) {
    const loyal = filmPersonality(many(10, (i) => film(i < 8 ? 'love' : 'hate', ['Drama'], { origin_language: language })), { baselines })
    assert.equal(loyal.key, 'language')
    assert.equal(loyal.name, `${language} Cinema Loyalist`)
  }
  const genres = ['Drama', 'Comedy', 'Romance', 'Thriller']
  const world = filmPersonality(
    many(12, (i) => film(i < 11 ? 'love' : 'hate', [genres[i % 4]], { origin_language: ['Korean', 'Hindi', 'French'][i % 3] })),
    { baselines }
  )
  assert.equal(world.key, 'world')
})

test('a franchise, a director or a star can be the whole personality', () => {
  const titled = (titles, extra = {}) => titles.map(([title, year]) => film('love', ['Action'], { title, year, ...extra }))
  const marvel = filmPersonality(
    [...titled([['Iron Man', 2008], ['The Avengers', 2012], ['Thor: Ragnarok', 2017], ['Black Panther', 2018], ['Avengers: Endgame', 2019]]), ...many(4, () => film('hate', ['Drama'], { origin_language: 'Korean' }))],
    { baselines }
  )
  assert.equal(marvel.key, 'family')
  assert.equal(marvel.name, 'Marvel Faithful')
  const nolan = filmPersonality(titled([['Inception', 2010], ['Interstellar', 2014], ['The Prestige', 2006], ['Memento', 2000], ['Tenet', 2020], ['Dunkirk', 2017], ['Oppenheimer', 2023], ['The Dark Knight', 2008]]), { baselines })
  assert.equal(nolan.key, 'director')
  assert.equal(nolan.name, 'Nolan Devotee')
})

test('a common signal needs real lift: a casual mix is a Genre Hopper', () => {
  const genres = ['Comedy', 'Horror', 'Action', 'Romance', 'Sci-Fi']
  const rated = many(12, (i) => film(i < 10 ? 'love' : 'hate', [genres[i % 5]], { origin_language: i % 3 ? 'English' : 'Korean' }))
  assert.equal(filmPersonality(rated, { baselines }).key, 'eclectic')
})

test('traits: picky or generous, a second strong signal, and film buffs', () => {
  const picky = filmPersonality([...many(3, () => film('love', ['Horror'])), ...many(7, () => film('hate', ['Comedy']))], { baselines })
  assert.equal(picky.key, 'horror')
  assert.ok(picky.traits.includes('Tough critic 🧐'))

  const buff = filmPersonality(
    many(120, (i) => film(i < 110 ? 'love' : 'hate', i % 2 ? ['Horror'] : ['Thriller'], { tags: i % 4 === 0 ? ['underseen'] : [] })),
    { baselines }
  )
  assert.ok(buff.traits.includes('Easy to please 🍿'))
  assert.ok(buff.traits.includes('Film buff 🎓'))
  assert.ok(buff.traits.length <= 3)
})

test('Science Fiction and Sci-Fi are the same genre', () => {
  const rated = many(10, (i) => film(i < 9 ? 'love' : 'hate', [i % 2 ? 'Science Fiction' : 'Sci-Fi']))
  assert.equal(filmPersonality(rated, { baselines }).key, 'scifi')
})

// Films of the real catalog, by title.
const byTitle = new Map(coreCatalog.map((f) => [f.title, f]))
const real = (rating, ...titles) =>
  titles.map((title) => {
    assert.ok(byTitle.has(title), `${title} is in the catalog`)
    return { ...byTitle.get(title), rating }
  })
const MIXED = real('hate', 'Titanic', 'Joker', 'La La Land', 'The Notebook')

test('two genres that are about equally strong share a name', () => {
  const rated = [...many(4, () => film('love', ['Romance'])), ...many(4, () => film('love', ['Comedy'])), ...many(2, () => film('hate', ['Horror']))]
  assert.equal(filmPersonality(rated, { baselines }).name, 'Rom-Com Regular')
})

test('two directors\' fans are not the same personality', () => {
  const nolan = filmPersonality([...real('love', 'Inception', 'Interstellar', 'The Prestige', 'Memento', 'Tenet', 'Dunkirk', 'Oppenheimer'), ...MIXED])
  const tarantino = filmPersonality([...real('love', 'Pulp Fiction', 'Kill Bill: Volume 1', 'Django Unchained', 'Inglourious Basterds', 'Reservoir Dogs', 'The Hateful Eight'), ...MIXED])
  assert.equal(nolan.name, 'Nolan Devotee')
  assert.equal(tarantino.name, 'Tarantino Devotee')
  assert.notEqual(personalityBadge(nolan).key, personalityBadge(tarantino).key)
})

test('a name asks for evidence: films everyone likes make nobody a fan of their genre', () => {
  const p = filmPersonality(real('love', 'Inception', 'Titanic', 'Joker', 'Toy Story', '3 Idiots', 'Parasite', 'The Godfather', 'Interstellar', 'Dangal'))
  assert.ok(['crowd', 'eclectic', 'optimist'].includes(p.key), p.name)
})

test('what they dislike counts: half of the horror films passed on is no Fright Night Regular', () => {
  const horror = (rating, n) => many(n, () => film(rating, ['Horror']))
  const rest = many(8, (i) => film('love', [['Comedy', 'Sci-Fi', 'Romance', 'Action'][i % 4]]))
  assert.equal(filmPersonality([...horror('love', 5), ...rest], { baselines }).key, 'horror')
  assert.notEqual(filmPersonality([...horror('love', 5), ...horror('hate', 9), ...rest], { baselines }).key, 'horror')
})

test('the four sign-up picks count, once each and more than an ordinary answer', () => {
  const picks = { loved: real('love', 'Inception', 'Interstellar'), hated: real('hate', 'Titanic', 'The Notebook') }
  const answers = [...real('love', 'Memento', 'Toy Story'), ...real('hate', 'Joker', 'La La Land')]
  assert.equal(filmPersonality(answers).ready, false, 'four answers alone are too few')
  const p = filmPersonality(answers, { picks })
  assert.ok(p.ready, 'with the four picks there are eight')
  assert.equal(p.name, 'Nolan Devotee')
  // Rating a picked film as well doesn't count it twice.
  assert.equal(filmPersonality(real('love', 'Inception', 'Interstellar', 'Memento'), { picks }).progress.rated, 5)
})

test('films from the daily ten are compared with what everyone was shown', () => {
  // Ten thrillers in a row is the app's choice; liking them all is not much of a sign. Looking them up is.
  const shown = (isShown) => [...many(6, () => film('love', ['Thriller'], { shown: isShown })), ...many(3, () => film('hate', ['Thriller'], { shown: isShown }))]
  assert.equal(filmPersonality(shown(false), { baselines }).key, 'thrill')
  assert.notEqual(filmPersonality(shown(true), { baselines }).key, 'thrill')
})

test('a film was from the daily ten on its day, and just after the films changed', () => {
  const sets = new Map([['2026-12-01', new Set([5, 6])]])
  assert.equal(answeredFromDailyTen(sets, 5, '2026-12-01T09:00:00Z'), true)
  assert.equal(answeredFromDailyTen(sets, 5, '2026-12-02T00:04:00Z'), true)
  assert.equal(answeredFromDailyTen(sets, 5, '2026-12-04T00:04:00Z'), false)
  assert.equal(answeredFromDailyTen(sets, 7, '2026-12-01T09:00:00Z'), false)
  assert.equal(answeredFromDailyTen(sets, 5, null), false)
})

test('Indian films in several languages are Pan-Indian, not world cinema', () => {
  const p = filmPersonality(real('love', '3 Idiots', 'Dangal', 'Lagaan', 'Drishyam', 'Premam', 'Vikram', 'Baahubali: The Beginning', 'RRR', 'Kumbalangi Nights', 'Super Deluxe'))
  assert.equal(p.name, 'Pan-Indian Film Fan')
})

test('people are called by the name they are known by', () => {
  assert.equal(focusWords('director', 'Bong Joon-ho').name, 'Bong Joon-ho Devotee')
  assert.equal(focusWords('director', 'Mani Ratnam').name, 'Mani Ratnam Devotee')
  assert.equal(focusWords('director', 'Christopher Nolan').name, 'Nolan Devotee')
  assert.notEqual(focusWords('director', 'Wes Anderson').name, focusWords('director', 'Paul Thomas Anderson').name)
})

test('every name is complete, different and short enough for a phone', () => {
  const names = Object.values(ARCHETYPES)
  assert.equal(new Set(names.map((a) => a.name)).size, names.length)
  for (const a of names) {
    assert.ok(a.name && a.tagline && a.emoji, JSON.stringify(a))
    assert.equal(a.colors.length, 2)
    assert.ok(a.colors.every((c) => /^#[0-9A-F]{6}$/i.test(c)), a.name)
    assert.ok(a.name.length <= 28, a.name)
    assert.ok(a.tagline.length <= 90, a.tagline)
    assert.ok(!/—/.test(a.tagline))
  }
})

test('only emoji that phones from 2017 can draw (two older exceptions stay)', () => {
  const NEWER = [[0x1f90c, 0x1f90f], [0x1f91f, 0x1f91f], [0x1f928, 0x1f92f], [0x1f931, 0x1f932], [0x1f93f, 0x1f93f], [0x1f94c, 0x1f94f], [0x1f95f, 0x1f97f], [0x1f992, 0x1f9bf], [0x1f9c1, 0x1faff]]
  for (const file of ['personalityNames.js', 'filmPersonality.js', 'filmLevel.js']) {
    const newer = [...readFileSync(new URL(`../lib/${file}`, import.meta.url), 'utf8')].filter((c) => !'🦸🧐'.includes(c) && NEWER.some(([a, b]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b))
    assert.deepEqual(newer, [], file)
  }
})

test('favourites: what they like more than most, and the least-known film they like', () => {
  const rated = [...real('love', 'Inception', 'Interstellar', 'The Prestige', 'Memento', 'Kumbalangi Nights', 'Joji'), ...MIXED]
  const { director, gem } = filmFavourites(rated)
  assert.equal(director, 'Christopher Nolan')
  assert.equal(gem, 'Joji')
  assert.deepEqual(filmFavourites([]), { decade: null, star: null, director: null, gem: null })
})

test('names are true far more often than before, for simulated fans whose real taste is known', () => {
  const { v1, now } = evaluate({ fans: 250, sizes: [10, 30], seed: 'test' })
  for (const [size, least] of [[10, 0.45], [30, 0.5]]) {
    const named = (r) => r[size].fans - r[size].general
    const right = (r) => r[size].true / named(r)
    assert.ok(right(now) >= least, `after ${size} films ${Math.round(100 * right(now))}% of names are true`)
    assert.ok(right(now) > right(v1) + 0.25)
    assert.ok(now[size].names.size >= 30, `${now[size].names.size} different names`)
    assert.ok(Math.max(...now[size].names.values()) <= 0.35 * now[size].fans)
  }
})
