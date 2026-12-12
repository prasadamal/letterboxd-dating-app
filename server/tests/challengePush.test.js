import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-sweep-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { shouldNotifyOwner, CHALLENGE_PUSHES_PER_HOUR } = await import('../services/challengeService.js')

const owner = '00000000-0000-4000-8000-000000000001'
const responder = '00000000-0000-4000-8000-000000000002'

function stub({ blocked = false, recent = 1 }) {
  const original = supabase.from
  supabase.from = (table) => {
    const result = () => (table === 'blocks' ? { data: blocked ? [{ blocker_id: owner }] : [], error: null } : { data: null, count: recent, error: null })
    return {
      select() { return this },
      or() { return this },
      eq() { return this },
      gte() { return this },
      limit() { return this },
      then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject) }
    }
  }
  return () => { supabase.from = original }
}

test('no push to the owner from someone either side has blocked', async () => {
  const restore = stub({ blocked: true })
  try {
    assert.equal(await shouldNotifyOwner('CODE', owner, responder), false)
  } finally {
    restore()
  }
})

test('pushes for one challenge stop after a few an hour', async () => {
  let restore = stub({ recent: 1 })
  try {
    assert.equal(await shouldNotifyOwner('CODE', owner, null), true, 'an anonymous first answer notifies')
  } finally {
    restore()
  }
  restore = stub({ recent: CHALLENGE_PUSHES_PER_HOUR + 1 })
  try {
    assert.equal(await shouldNotifyOwner('CODE', owner, responder), false)
  } finally {
    restore()
  }
})
