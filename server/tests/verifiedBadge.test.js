// The Verified badge was given for one photo: a new photo waits to be looked at again, and a photo taken down ends it.
import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-verified-badge-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { saveProfilePhotoRecord } = await import('../services/profileService.js')
const { removeUserPhoto } = await import('../services/moderationService.js')
const { listVerificationRequests } = await import('../services/verificationService.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

const member = '00000000-0000-4000-8000-000000000001'

async function withMember(status, run) {
  const stand = useMemoryDatabase(supabase, {
    users: [{
      id: member, display_name: 'Asha', photo_url: 'https://example.com/old.jpg', country: 'India', bio: 'Hi', prompts: [], deleted_at: null, is_active: true,
      verification_status: status, verified_at: status === 'verified' ? '2026-12-01T00:00:00Z' : null, verification_notes: null
    }],
    profile_photos: [{ user_id: member, url: 'https://example.com/old.jpg' }]
  })
  const storage = Object.getOwnPropertyDescriptor(supabase, 'storage')
  Object.defineProperty(supabase, 'storage', { configurable: true, value: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }) }) } })
  try {
    await run(stand.db)
  } finally {
    stand.restore()
    if (storage) Object.defineProperty(supabase, 'storage', storage)
    else delete supabase.storage
  }
}

test('a new photo on a verified profile: the badge is off, and the request is with the admins again', () =>
  withMember('verified', async (db) => {
    await saveProfilePhotoRecord(member, 'https://example.com/new.jpg')
    const [user] = db.users
    assert.deepEqual([user.photo_url, user.verification_status, user.verified_at], ['https://example.com/new.jpg', 'pending', null])
    assert.deepEqual((await listVerificationRequests()).map((p) => [p.id, p.photoUrl]), [[member, 'https://example.com/new.jpg']])
  }))

test('a new photo changes nothing for someone without the badge', async () => {
  for (const status of ['unverified', 'pending', 'rejected']) {
    await withMember(status, async (db) => {
      await saveProfilePhotoRecord(member, 'https://example.com/new.jpg')
      assert.deepEqual([db.users[0].verification_status, db.users[0].photo_url], [status, 'https://example.com/new.jpg'])
    })
  }
})

test('a photo taken down by a moderator takes the badge with it', () =>
  withMember('verified', async (db) => {
    await removeUserPhoto(member)
    assert.deepEqual([db.users[0].photo_url, db.users[0].verification_status, db.users[0].verified_at], [null, 'unverified', null])
    assert.deepEqual(db.profile_photos, [])
  }))
