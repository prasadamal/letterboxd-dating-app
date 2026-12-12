// TwoTickets Plus entitlement. Active while users.plus_until is in the future.

export function isPlusActive(user, now = Date.now()) {
  const until = user?.plus_until ? Date.parse(user.plus_until) : NaN
  return Number.isFinite(until) && until > now
}

export function plusSummary(user, now = Date.now()) {
  const active = isPlusActive(user, now)
  return { active, until: active ? new Date(Date.parse(user.plus_until)).toISOString() : null }
}

// RevenueCat webhook events → new plus_until (ISO string), null to end Plus now, or undefined to leave it.
// Docs: https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields
const GRANTING = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT'])

export function plusUntilFromRevenueCat(event) {
  if (!event?.type) return undefined
  if (GRANTING.has(event.type)) {
    const ms = Number(event.expiration_at_ms)
    // Lifetime purchases have no expiry.
    return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : '9999-12-31T00:00:00.000Z'
  }
  if (event.type === 'EXPIRATION') return null
  // CANCELLATION / BILLING_ISSUE: access continues until the paid period ends; EXPIRATION follows.
  return undefined
}

// RevenueCat can deliver events late and out of order, and Plus can also be granted by hand in admin.
// So an event never shortens Plus that something else has extended: a late renewal can't pull the end
// date back, and an EXPIRATION only ends Plus that runs out no later than the subscription it is about.
// A refund (CANCELLATION for CUSTOMER_SUPPORT) is the exception: it ends access at the refund time.
const SLACK_MS = 60_000

export function nextPlusUntil(event, storedIso, now = Date.now()) {
  if (!event?.type) return undefined
  const stored = storedIso ? Date.parse(storedIso) : NaN
  const hasStored = Number.isFinite(stored)
  const eventExpiry = Number(event.expiration_at_ms)

  if (event.type === 'CANCELLATION' && event.cancel_reason === 'CUSTOMER_SUPPORT') {
    return Number.isFinite(eventExpiry) && eventExpiry > 0 ? new Date(eventExpiry).toISOString() : new Date(now).toISOString()
  }
  if (event.type === 'EXPIRATION') {
    const ended = Number.isFinite(eventExpiry) && eventExpiry > 0 ? eventExpiry : Number(event.event_timestamp_ms) || now
    if (hasStored && stored > ended + SLACK_MS) return undefined
    return null
  }
  const granted = plusUntilFromRevenueCat(event)
  if (granted === undefined || granted === null) return granted
  if (hasStored && stored >= Date.parse(granted)) return undefined
  return granted
}

/** TRANSFER moves a purchase between app user ids: the ids that lose it and the ids that get it. */
export function transferIds(event) {
  if (event?.type !== 'TRANSFER') return null
  const list = (v) => (Array.isArray(v) ? v.map(String) : [])
  return { from: list(event.transferred_from), to: list(event.transferred_to) }
}
