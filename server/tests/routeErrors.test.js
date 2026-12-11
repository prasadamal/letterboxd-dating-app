import test from 'node:test'
import assert from 'node:assert/strict'
import { memberError, sendFailure } from '../lib/routeErrors.js'

function fakeRes() {
  return { statusCode: 0, body: null, status(code) { this.statusCode = code; return this }, json(body) { this.body = body; return this } }
}

test('a message meant for the member is a 400 with its text', () => {
  const res = sendFailure(fakeRes(), new Error('Invalid referral code'), 'Could not apply that referral code')
  assert.equal(res.statusCode, 400)
  assert.deepEqual(res.body, { message: 'Invalid referral code' })
  const undo = Object.assign(new Error('Nothing to undo'), { code: 'NO_SWIPE' })
  assert.deepEqual(sendFailure(fakeRes(), undo, 'x').body, { message: 'Nothing to undo', code: 'NO_SWIPE' })
})

test('a database error never reaches the member: a 500 with a general message', () => {
  const original = console.error
  console.error = () => {}
  try {
    // The shape supabase-js gives a PostgREST error, with row values in its text.
    const dbError = Object.assign(new Error('duplicate key value violates unique constraint "swipes_pkey"'), {
      code: '23505',
      details: 'Key (user_id, target_id)=(aaa, bbb) already exists.',
      hint: null
    })
    assert.equal(memberError(dbError), false)
    const res = sendFailure(fakeRes(), dbError, 'Could not save swipe')
    assert.equal(res.statusCode, 500)
    assert.deepEqual(res.body, { message: 'Could not save swipe' })
    assert.equal(sendFailure(fakeRes(), { message: 'plain object' }, 'Could not undo swipe').statusCode, 500)
  } finally {
    console.error = original
  }
})
