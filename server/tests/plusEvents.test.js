import test from 'node:test'
import assert from 'node:assert/strict'
import { nextPlusUntil, transferIds } from '../lib/plus.js'

const day = 86400000
const t0 = Date.parse('2026-12-01T00:00:00Z')
const iso = (ms) => new Date(ms).toISOString()

test('a late EXPIRATION for an old subscription does not end Plus that a newer purchase extended', () => {
  const stored = iso(t0 + 30 * day) // renewed / changed product: paid until a month later
  assert.equal(nextPlusUntil({ type: 'EXPIRATION', expiration_at_ms: t0 }, stored), undefined)
})

test('an EXPIRATION for the subscription that set the end date ends Plus', () => {
  assert.equal(nextPlusUntil({ type: 'EXPIRATION', expiration_at_ms: t0 }, iso(t0)), null)
  assert.equal(nextPlusUntil({ type: 'EXPIRATION', expiration_at_ms: t0 }, null), null)
})

test('Plus granted by hand for longer is kept when a store subscription expires', () => {
  assert.equal(nextPlusUntil({ type: 'EXPIRATION', expiration_at_ms: t0 }, iso(t0 + 365 * day)), undefined)
})

test('a late RENEWAL never pulls the end date back', () => {
  assert.equal(nextPlusUntil({ type: 'RENEWAL', expiration_at_ms: t0 + 30 * day }, iso(t0 + 60 * day)), undefined)
  assert.equal(nextPlusUntil({ type: 'RENEWAL', expiration_at_ms: t0 + 60 * day }, iso(t0 + 30 * day)), iso(t0 + 60 * day))
  assert.equal(nextPlusUntil({ type: 'INITIAL_PURCHASE', expiration_at_ms: t0 }, null), iso(t0))
})

test('a refund ends access at the refund time', () => {
  assert.equal(nextPlusUntil({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', expiration_at_ms: t0 }, iso(t0 + 30 * day)), iso(t0))
  assert.equal(nextPlusUntil({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE', expiration_at_ms: t0 }, iso(t0 + 30 * day)), undefined, 'a normal cancel keeps the paid period')
})

test('TRANSFER names who loses and who gets the purchase', () => {
  assert.deepEqual(transferIds({ type: 'TRANSFER', transferred_from: ['a'], transferred_to: ['b'] }), { from: ['a'], to: ['b'] })
  assert.equal(transferIds({ type: 'RENEWAL' }), null)
})
