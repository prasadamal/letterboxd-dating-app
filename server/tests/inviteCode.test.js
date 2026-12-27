import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-invite-code-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { applyReferralCode } = await import('../datingService.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

async function withMembers(run) {
  const member = (id, referral_code, fields) => ({ id, referral_code, referred_by: null, is_active: true, deleted_at: null, ...fields })
  const stand = useMemoryDatabase(supabase, { users: [member('new', 'TTNEW'), member('ann', 'TTANN'), member('bob', 'TTBOB'), member('out', 'TTOUT', { is_active: false })] })
  try {
    await run(stand.db.users[0])
  } finally {
    stand.restore()
  }
}

test('whoever invited someone stays the one who did: a second code is refused', () =>
  withMembers(async (me) => {
    await applyReferralCode('new', ' ttann ')
    assert.equal(me.referred_by, 'ann')
    await assert.rejects(applyReferralCode('new', 'TTBOB'), /already used an invite code/)
    assert.equal(me.referred_by, 'ann')
  }))

test('your own code, a wrong one and a suspended member’s are not accepted', () =>
  withMembers(async (me) => {
    await assert.rejects(applyReferralCode('new', 'TTNEW'), /your own code/)
    await assert.rejects(applyReferralCode('new', 'NOPE'), /Invalid referral code/)
    await assert.rejects(applyReferralCode('new', 'TTOUT'), /Invalid referral code/)
    assert.equal(me.referred_by, null)
  }))
