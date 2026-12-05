import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET ||= 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-only-service-key-not-real'

const { askOrder, chartPage } = await import('../services/filmService.js')

const film = (id, extra) => ({ id, title: `F${id}`, popularity: 80, origin_language: 'English', tags: [], likes: 0, dislikes: 0, notSeen: 0, ...extra })

test('Explore asks first about films people have seen and disagree on', () => {
  const films = [
    film(1, { likes: 95, dislikes: 5 }), // everyone loves it: tells little
    film(2, { likes: 50, dislikes: 50 }), // splits people: tells most
    film(3, { likes: 30, dislikes: 30, notSeen: 400 }), // splits people, but almost nobody has seen it
    film(4, { likes: 70, dislikes: 30 })
  ]
  assert.deepEqual(askOrder(films).map((f) => f.id), [2, 4, 1, 3])
})

test('before anyone votes, famous and divisive films come first; obscure ones last', () => {
  const films = [film(1, { popularity: 40 }), film(2, { popularity: 85 }), film(3, { popularity: 85, tags: ['divisive'] }), film(4, { popularity: 85, tags: ['canon'] })]
  assert.deepEqual(askOrder(films).map((f) => f.id), [3, 2, 4, 1])
  assert.ok(askOrder(films).every((f) => f.rank === null), 'not a chart: no rank numbers')
})

test('pages through the ask order skip answered films without repeats', () => {
  const ordered = askOrder(Array.from({ length: 7 }, (_, i) => film(i + 1, { likes: 10 * i, dislikes: 10 * (6 - i) })))
  const skip = new Set([ordered[0].id])
  const first = chartPage(ordered, { limit: 3, skip })
  const second = chartPage(ordered, { offset: first.nextOffset, limit: 3, skip })
  const ids = [...first.films, ...second.films].map((f) => f.id)
  assert.equal(new Set(ids).size, 6)
  assert.ok(!ids.includes(ordered[0].id))
})
