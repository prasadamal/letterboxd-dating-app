import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const { supabase } = await import('../supabaseClient.js')
const { coreCatalog } = await import('../movieCatalog.js')
const { getTasteStats } = await import('../services/filmService.js')
const { getAnswers } = await import('../services/answersService.js')
const { getPersonalityBadges, withPersonalities } = await import('../services/personalityService.js')

const id = (title) => coreCatalog.find((f) => f.title === title).id
const NOLAN = ['Inception', 'Interstellar', 'The Prestige', 'Memento', 'Tenet', 'Dunkirk'].map(id)
const OTHERS = ['Titanic', 'Joker', 'La La Land', 'The Notebook'].map(id)
const rate = (user, films, rating, rated_at = '2026-12-02T10:00:00Z') => films.map((movie_id) => ({ user_id: user, movie_id, rating, rated_at }))

const db = {
  movies: coreCatalog,
  movie_rating_stats: [],
  daily_sets: [{ day: '2026-12-01', movie_ids: [NOLAN[2], OTHERS[0]] }],
  user_ratings: [
    ...rate('fan', NOLAN.slice(2), 'love'),
    ...rate('fan', [id('Parasite')], 'skip'),
    ...rate('fan', [id('Toy Story')], 'meh'),
    // Half a day of answers and no picks: too few.
    ...rate('new', OTHERS, 'love'),
    // Sixty films seen: the second step up.
    ...rate('regular', coreCatalog.slice(0, 60).map((f) => f.id), 'love')
  ],
  users: [
    { id: 'fan', top_movie_ids: NOLAN.slice(0, 2), hated_movie_ids: OTHERS.slice(0, 2), favorite_movie_id: NOLAN[0] },
    { id: 'new', top_movie_ids: [], hated_movie_ids: [], favorite_movie_id: null },
    { id: 'regular', top_movie_ids: [], hated_movie_ids: [], favorite_movie_id: null }
  ]
}
const broken = new Set()
const asked = []
supabase.from = (table) => {
  asked.push(table)
  const tests = []
  let range = null
  const builder = {
    select() { return builder },
    eq(key, value) { tests.push((row) => row[key] === value); return builder },
    in(key, values) { tests.push((row) => values.includes(row[key])); return builder },
    not() { return builder },
    order() { return builder },
    range(a, b) { range = [a, b]; return builder },
    then(resolve) {
      if (broken.has(table)) return resolve({ data: null, error: new Error(`${table} is down`) })
      const rows = (db[table] || []).filter((row) => tests.every((t) => t(row)))
      return resolve({ data: range ? rows.slice(range[0], range[1] + 1) : rows, error: null })
    }
  }
  return builder
}

test('without the list of daily sets, personalities still work', async () => {
  broken.add('daily_sets')
  assert.equal((await getPersonalityBadges(['fan'])).get('fan').name, 'Nolan Devotee')
  broken.delete('daily_sets')
})

test('answers come with their films, the four picks, and whether the daily ten showed them', async () => {
  const people = await getAnswers(['fan', 'new', 'nobody'])
  const fan = people.get('fan')
  assert.deepEqual(fan.picks.loved.map((f) => f.title), ['Inception', 'Interstellar'])
  assert.deepEqual(fan.picks.hated.map((f) => f.title), ['Titanic', 'Joker'])
  assert.equal(fan.films.find((f) => f.id === NOLAN[2]).shown, true, 'answered the morning after')
  assert.equal(fan.films.find((f) => f.id === NOLAN[3]).shown, false)
  assert.deepEqual(people.get('nobody'), { rows: [], films: [], picks: { loved: [], hated: [] } })
})

test('the daily sets are read once for everybody', async () => {
  asked.length = 0
  await Promise.all([getPersonalityBadges(['fan']), getPersonalityBadges(['new'])])
  assert.equal(asked.filter((t) => t === 'daily_sets').length, 0, 'kept from before')
})

test('the badge others see has the level once there is one, and no number of films', async () => {
  const badges = await getPersonalityBadges(['fan', 'new', 'regular'])
  assert.deepEqual(Object.keys(badges.get('fan')).sort(), ['colors', 'emoji', 'key', 'level', 'name', 'stamps'])
  assert.equal(badges.get('fan').level, null, 'nothing to show at the first level')
  assert.equal(badges.get('new'), null, 'still a Fresh Reel')
  assert.deepEqual(badges.get('regular').level, { key: 'front-row', name: 'Front Row', emoji: '🎟️', finish: 'silver' })
  // Stamps others see: at most three, name, mark and tier only, never counts.
  const stamps = badges.get('regular').stamps
  assert.ok(stamps.length > 0 && stamps.length <= 3)
  assert.ok(stamps.every((s) => Object.keys(s).sort().join() === 'glyph,key,name,tier' && s.tier))
  const [person, stranger] = await withPersonalities([{ id: 'regular', name: 'R' }, { id: undefined, name: 'S' }])
  assert.deepEqual(person.personality, badges.get('regular'))
  assert.equal(stranger.personality, null)
})

test('the member\'s own stats carry the level, the way to the next one and the favourites it opened', async () => {
  const fan = await getTasteStats('fan')
  assert.equal(fan.personality.name, 'Nolan Devotee')
  assert.equal(fan.level.count, 5, 'four liked and one so-so; not seen does not count')
  assert.equal(fan.level.next.left, 20)
  assert.deepEqual(fan.favourites, [])
  const regular = await getTasteStats('regular')
  assert.equal(regular.level.name, 'Front Row')
  assert.deepEqual(regular.favourites.map((f) => f.key), ['decade', 'gem'])
  assert.ok(regular.favourites.every((f) => typeof f.value === 'string' && f.value))
  assert.ok(regular.stamps.some((s) => s.tier), 'sixty films seen hold some stamps')
  assert.deepEqual(regular.stampPins, [])
  assert.ok(regular.shownStamps.length <= 3)
})
