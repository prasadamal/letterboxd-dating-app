import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-taste-card-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { createApp } = await import('../createApp.js')
const { supabase } = await import('../supabaseClient.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

test('a public taste card is gone the moment its owner hides it: nothing on the way may keep a copy', async () => {
  const stand = useMemoryDatabase(supabase, {
    users: [{ id: '00000000-0000-4000-8000-000000000001', display_name: 'Asha', referral_code: 'TTASHA2222', taste_card_public: true, deleted_at: null, is_active: true, prompts: [], streak_best: 0, top_movie_ids: [], hated_movie_ids: [] }]
  })
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const look = () => fetch(`http://127.0.0.1:${server.address().port}/api/v1/public/taste/TTASHA2222`)
  try {
    const shown = await look()
    assert.equal(shown.status, 200)
    assert.equal(shown.headers.get('cache-control'), 'no-store')
    stand.db.users[0].taste_card_public = false
    assert.equal((await look()).status, 404)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    stand.restore()
  }
})
