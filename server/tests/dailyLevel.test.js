import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET ||= 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-only-service-key-not-real'

const { supabase } = await import('../supabaseClient.js')
const { coreCatalog } = await import('../movieCatalog.js')
const { getDailyResults } = await import('../services/dailyService.js')

const NOW = new Date('2026-12-30T18:00:00Z')
const today = coreCatalog.slice(0, 10).map((f) => f.id)
const rate = (films, rating, rated_at) => films.map((movie_id) => ({ user_id: 'fan', movie_id, rating, rated_at }))
const db = {
  movies: coreCatalog,
  movie_rating_stats: [],
  daily_batches: [{ user_id: 'fan', day: '2026-12-30', seq: 0, movie_ids: today }],
  users: [{ id: 'fan', streak_current: 3, streak_best: 3, streak_last_day: '2026-12-30', streak_freeze_day: null }],
  user_ratings: [
    ...rate(coreCatalog.slice(10, 28).map((f) => f.id), 'love', '2026-12-28T10:00:00Z'),
    ...rate(coreCatalog.slice(28, 40).map((f) => f.id), 'skip', '2026-12-28T10:00:00Z'),
    ...rate(today.slice(0, 6), 'hate', '2026-12-30T10:00:00Z'),
    ...rate(today.slice(6, 8), 'meh', '2026-12-30T10:00:00Z'),
    ...rate(today.slice(8), 'skip', '2026-12-30T10:00:00Z')
  ]
}
let countFails = false
supabase.from = (table) => {
  const tests = []
  let range = null
  let one = false
  let counting = false
  const builder = {
    select(_, options) { counting = Boolean(options?.head && options.count === 'exact'); return builder },
    eq(key, value) { tests.push((row) => row[key] === value); return builder },
    gte(key, value) { tests.push((row) => row[key] >= value); return builder },
    in(key, values) { tests.push((row) => values.includes(row[key])); return builder },
    order() { return builder },
    range(a, b) { range = [a, b]; return builder },
    maybeSingle() { one = true; return builder },
    then(resolve) {
      const rows = (db[table] || []).filter((row) => tests.every((t) => t(row)))
      if (counting) return resolve(countFails ? { data: null, count: null, error: new Error('too busy') } : { data: null, count: rows.length, error: null })
      return resolve({ data: one ? rows[0] || null : range ? rows.slice(range[0], range[1] + 1) : rows, error: null })
    }
  }
  return builder
}

test('the day\'s results say the film level and how far the next one is; not seen does not count', async () => {
  const results = await getDailyResults('fan', NOW)
  assert.equal(results.played, 10)
  assert.equal(results.complete, true)
  assert.equal(results.level.name, 'Regular')
  assert.equal(results.level.count, 26, '18 from before and 8 of today\'s, without the 14 not seen')
  assert.equal(results.level.next.left, 24)
})

test('when the count can\'t be read, the results are there without a level', async () => {
  countFails = true
  const results = await getDailyResults('fan', NOW)
  countFails = false
  assert.equal(results.level, null)
  assert.equal(results.played, 10)
  assert.equal(results.streak.current, 3)
})
