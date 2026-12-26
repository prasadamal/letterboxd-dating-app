// A like only goes to people the member's own deck could show, and a refusal never says why.
import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-who-can-be-liked-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
process.env.DATING_COUNTRIES = 'India'
delete process.env.FORCE_DATING_OPEN
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { signToken } = await import('../middleware/auth.js')
const { getLikesYou, recordSwipe } = await import('../datingService.js')
const { invalidatePlatformStatus } = await import('../platformService.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

const id = (n) => `00000000-0000-4000-8000-00000000000${n}`
const ASHA = id(1), BEN = id(2)
const person = (userId, fields) => ({
  id: userId, email: `${userId}@example.com`, display_name: 'Someone', bio: 'Hello', prompts: [], hobbies: [], city: 'Kochi', country: 'India', age: 30,
  photo_url: 'https://example.com/a.jpg', email_verified_at: '2026-12-01', is_active: true, deleted_at: null, auth_version: 0,
  dating_enabled: true, matchmaking_enabled: true, plus_until: '2099-01-01T00:00:00Z', ...fields
})

async function withPeople(her, him, run, { blocks = [], swipes = [] } = {}) {
  const stand = useMemoryDatabase(supabase, {
    platform_settings: [{ id: 1, male_target: 50, female_target: 50, country_target: 150, open_countries: [], dating_launched_at: '2026-12-01', dating_closed_by_admin: false }],
    users: [person(ASHA, { gender: 'female', interested_in: ['male'], ...her }), person(BEN, { gender: 'male', interested_in: ['female'], ...him })],
    blocks, user_swipes: swipes
  })
  invalidatePlatformStatus()
  try {
    return await run(stand)
  } finally {
    stand.restore()
  }
}

const NOT_AVAILABLE = /^This person isn’t available right now\.$/
const CANT_BE_MET = {
  'has not said their age': { age: null },
  'is under 18': { age: 17 },
  'has a profile that is paused or not finished': { matchmaking_enabled: false },
  'is not dating': { dating_enabled: false },
  'would like to meet someone else': { interested_in: ['male'] },
  'lives in another country': { country: 'Kenya' },
  'is suspended': { is_active: false },
  'left': { deleted_at: '2026-12-20' }
}

test('two people who like each other match', () =>
  withPeople({}, {}, async ({ db }) => {
    assert.deepEqual(await recordSwipe(ASHA, BEN, 'like'), { ok: true, matched: false, matchId: null })
    assert.equal((await recordSwipe(BEN, ASHA, 'like')).matched, true)
    assert.equal(db.matches.length, 1)
  }))

for (const [who, fields] of Object.entries(CANT_BE_MET)) {
  test(`someone who ${who} can't be liked, in the same words as everyone else who can't`, () =>
    withPeople({}, fields, async ({ db }) => {
      await assert.rejects(recordSwipe(ASHA, BEN, 'like'), { message: NOT_AVAILABLE })
      assert.deepEqual(db.user_swipes, [])
    }))

  test(`a like from someone who ${who} is neither shown nor counted`, () =>
    withPeople({}, fields, async () => {
      const likes = await getLikesYou(ASHA)
      assert.deepEqual([likes.count, likes.profiles], [0, []])
    }, { swipes: [{ id: 's', swiper_id: BEN, target_id: ASHA, action: 'like', created_at: '2026-12-20' }] }))
}

test('someone who blocked this member, and an id nobody has, get that answer too', async () => {
  await withPeople({}, {}, () => assert.rejects(recordSwipe(ASHA, BEN, 'like'), { message: NOT_AVAILABLE }), { blocks: [{ blocker_id: BEN, blocked_id: ASHA }] })
  await withPeople({}, {}, () => assert.rejects(recordSwipe(ASHA, id(9), 'like'), { message: NOT_AVAILABLE }))
})

test('a like that can be returned is shown', () =>
  withPeople({}, {}, async () => {
    const likes = await getLikesYou(ASHA)
    assert.deepEqual([likes.count, likes.profiles.map((p) => p.id)], [1, [BEN]])
  }, { swipes: [{ id: 's', swiper_id: BEN, target_id: ASHA, action: 'like', created_at: '2026-12-20' }] }))

test('over the network: 400 for the other person (the app shows the next one), 403 when your own age is missing', async () => {
  for (const [her, him, status, said] of [[{}, { dating_enabled: false }, 400, NOT_AVAILABLE], [{ age: null }, {}, 403, /Add your age/]]) {
    await withPeople(her, him, async () => {
      const server = createApp().listen(0, '127.0.0.1')
      await new Promise((resolve) => server.once('listening', resolve))
      try {
        const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/dating/swipe`, {
          method: 'POST', body: JSON.stringify({ targetId: BEN, action: 'like' }),
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signToken({ id: ASHA, authVersion: 0 })}` }
        })
        assert.equal(res.status, status)
        assert.match((await res.json()).message, said)
      } finally {
        await new Promise((resolve) => server.close(resolve))
      }
    })
  }
})
