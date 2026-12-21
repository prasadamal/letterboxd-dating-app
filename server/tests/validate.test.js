import test from 'node:test'
import assert from 'node:assert/strict'
import { signupSchema, loginSchema, swipeSchema } from '../middleware/validate.js'

test('signup schema rejects weak password', () => {
  const result = signupSchema.safeParse({
    email: 'a@b.com',
    password: 'short',
    name: 'Maya',
    age: 25,
    country: 'India',
    gender: 'female',
    termsAccepted: true
  })
  assert.equal(result.success, false)
})

test('signup schema accepts valid payload', () => {
  const result = signupSchema.safeParse({
    email: 'maya@example.com',
    password: '12345678',
    name: 'Maya',
    age: 25,
    country: 'India',
    gender: 'female',
    termsAccepted: true
  })
  assert.equal(result.success, true)
})

test('login schema requires email', () => {
  const result = loginSchema.safeParse({ email: 'not-an-email', password: 'x' })
  assert.equal(result.success, false)
})

test('swipe schema validates action', () => {
  const result = swipeSchema.safeParse({
    targetId: '00000000-0000-4000-8000-000000000001',
    action: 'like'
  })
  assert.equal(result.success, true)
})

test('Google sign-up needs a name, an age of 18+ and the terms; country is optional', async () => {
  const { googleSignInSchema } = await import('../middleware/validate.js')
  const idToken = 'x'.repeat(40)
  // The sign-up sends datingEnabled: false (dates are turned on later, in Settings).
  const base = { name: 'Amal', age: 24, termsAccepted: true, datingEnabled: false }
  assert.equal(googleSignInSchema.safeParse({ idToken, profile: base }).success, true)
  assert.equal(googleSignInSchema.safeParse({ idToken, profile: { ...base, name: 'A' } }).success, false, 'a name')
  assert.equal(googleSignInSchema.safeParse({ idToken, profile: { name: 'Amal', age: 24, datingEnabled: false } }).success, false, 'the terms')
  assert.equal(googleSignInSchema.safeParse({ idToken, profile: { ...base, age: 16 } }).success, false, '18+')
  assert.equal(googleSignInSchema.safeParse({ idToken, profile: { name: 'Amal', termsAccepted: true, datingEnabled: false } }).success, false, 'an age')
  // Signing in to an existing account sends no profile.
  assert.equal(googleSignInSchema.safeParse({ idToken }).success, true)
  // Older apps still send the full wizard.
  assert.equal(googleSignInSchema.safeParse({ idToken, profile: { name: 'Amal', age: 30, country: 'Brazil', termsAccepted: true, datingEnabled: false } }).success, true)
})
