import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-push-ticket-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { summarisePushTickets } = await import('../services/notificationService.js')

const tokens = ['ExpoPushToken[a]', 'ExpoPushToken[b]', 'ExpoPushToken[c]']

test('only tickets Expo accepted count as delivered', () => {
  const reply = { data: [{ status: 'ok', id: '1' }, { status: 'ok', id: '2' }, { status: 'ok', id: '3' }] }
  assert.deepEqual(summarisePushTickets(tokens, reply), { delivered: 3, failed: 0, errors: {}, dead: [] })
})

test('a missing FCM key reads as failures by code, not as delivered', () => {
  const credentials = { status: 'error', message: 'Unable to retrieve the FCM server key', details: { error: 'InvalidCredentials' } }
  const summary = summarisePushTickets(tokens, { data: [credentials, credentials, { status: 'ok', id: '3' }] })
  assert.deepEqual(summary, { delivered: 1, failed: 2, errors: { InvalidCredentials: 2 }, dead: [] })
  assert.equal(JSON.stringify(summary.errors).includes('ExpoPushToken'), false)
})

test('uninstalled phones are listed for removal; missing tickets are failures', () => {
  const gone = { status: 'error', details: { error: 'DeviceNotRegistered' } }
  assert.deepEqual(summarisePushTickets(tokens, { data: [{ status: 'ok' }, gone] }), {
    delivered: 1,
    failed: 2,
    errors: { DeviceNotRegistered: 1, NoTicket: 1 },
    dead: ['ExpoPushToken[b]']
  })
})

test('a request-level error fails every token and removes none', () => {
  const reply = { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', message: 'mixed projects' }] }
  assert.deepEqual(summarisePushTickets(tokens, reply), { delivered: 0, failed: 3, errors: { PUSH_TOO_MANY_EXPERIENCE_IDS: 1 }, dead: [] })
})
