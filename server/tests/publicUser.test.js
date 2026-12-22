import test from 'node:test'
import assert from 'node:assert/strict'

process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-service-role-key-000000'
process.env.JWT_SECRET ||= 'test-jwt-secret-0000000000'

const { mapPublicUser, mapUserRow } = await import('../db.js')

test('profiles shown to other members never include private fields', () => {
  const row = {
    id: '6f1c0b0e-0000-4000-8000-000000000001',
    email: 'private@example.com',
    display_name: 'Anna',
    referral_code: 'REELABC123',
    discovery_prefs: { minAge: 25 },
    profile_completion: 80,
    verification_status: 'pending',
    verification_notes: 'id scan',
    photo_url: null
  }
  const pub = mapPublicUser(row)
  const json = JSON.stringify(pub)
  for (const secret of ['private@example.com', 'REELABC123', 'id scan']) assert.ok(!json.includes(secret), secret)
  for (const key of ['email', 'referral_code', 'discovery_prefs', 'profile_completion', 'matchmaking_enabled']) {
    assert.ok(!(key in pub), key)
  }
  assert.equal(pub.verification_status, 'unverified')
  // No photo means no picture address: the app draws initials, and no outside avatar service is told about a member.
  assert.equal(pub.avatar_url, null)
  assert.equal(pub.age, null)
})

test('an account without an age says so instead of showing a made-up one', () => {
  const row = { id: '6f1c0b0e-0000-4000-8000-000000000002', email: 'a@example.com', display_name: 'Anna', age: null }
  assert.equal(mapUserRow(row).age, null, 'Settings asks for the age only when it is missing')
  assert.equal(mapUserRow({ ...row, age: 31 }).age, 31)
  assert.equal(mapUserRow(row).avatar_url, null)
})
