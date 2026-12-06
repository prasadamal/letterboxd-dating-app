import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const { canonicalCountry, countryAllowed, parseCountryList, sameCountry } = await import('../lib/regionLaunch.js')
const { datingAccess } = await import('../platformService.js')
const { env } = await import('../config/env.js')

const india = parseCountryList('India')
const closed = { datingLaunched: false }
const launched = { datingLaunched: true }

test('People is India-only by default', () => {
  assert.equal(env.DATING_COUNTRIES, 'India')
  assert.deepEqual(india.names, ['India'])
})

test('other names for India count as India; nothing else does', () => {
  for (const name of ['India', ' india ', 'INDIA', 'Bharat', 'Republic of India', 'IN']) assert.equal(countryAllowed(name, india), true, name)
  for (const name of ['Indonesia', 'United Kingdom', '', null, undefined]) assert.equal(countryAllowed(name, india), false, String(name))
  assert.equal(canonicalCountry('Bharat'), 'india')
  assert.equal(sameCountry('Bharat', 'india'), true)
})

test('outside India: never open, even after the global launch or an admin opening their country', () => {
  const uk = { country: 'United Kingdom' }
  assert.deepEqual(datingAccess(launched, uk, true, india), { datingLaunched: false, regionOnly: true, datingCountries: ['India'], inDatingCountry: false })
  assert.equal(datingAccess(closed, { country: '' }, false, india).datingLaunched, false, 'no country')
})

test('in India: opens with the global launch or when India opens, and decks stay within India', () => {
  const me = { country: 'India' }
  assert.equal(datingAccess(closed, me, false, india).datingLaunched, false, 'coming soon until it opens')
  assert.deepEqual(datingAccess(closed, me, true, india), { datingLaunched: true, regionOnly: true, datingCountries: ['India'], inDatingCountry: true })
  assert.equal(datingAccess(launched, me, false, india).regionOnly, true, 'still India-only after the global launch')
})

test('"*" lifts the limit: the earlier country-by-country rules apply', () => {
  const anywhere = parseCountryList('*')
  assert.equal(anywhere, null)
  assert.deepEqual(datingAccess(launched, { country: 'Kenya' }, false, anywhere), { datingLaunched: true, regionOnly: false, datingCountries: null, inDatingCountry: true })
  assert.equal(datingAccess(closed, { country: 'Kenya' }, true, anywhere).regionOnly, true)
  assert.deepEqual(parseCountryList('India, Sri  Lanka').names, ['India', 'Sri Lanka'])
})
