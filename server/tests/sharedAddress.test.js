import test from 'node:test'
import assert from 'node:assert/strict'

// The live server's own limits (nothing set here), and no Google or database: only "too many requests" matters.
process.env.NODE_ENV = 'production'
process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.JWT_REFRESH_SECRET = 'test-only-refresh-secret-for-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
for (const name of ['GOOGLE_CLIENT_IDS', 'RATE_LIMIT_MAX', 'RATE_LIMIT_USER_MAX', 'AUTH_RATE_LIMIT_MAX', 'AUTH_IP_RATE_LIMIT_MAX']) process.env[name] = ''

const { default: jwt } = await import('jsonwebtoken')
const { createApp } = await import('../createApp.js')

// A college's Wi-Fi or a mobile carrier puts hundreds of people behind one address.
test('a whole class on one address can join with Google and answer one shared challenge', async () => {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const post = async (address, path, body) =>
    (await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `${address}, 172.68.10.20, 10.17.3.4` },
      body: JSON.stringify(body)
    })).status
  const refused = async (people, ask) => {
    const answers = []
    for (let i = 0; i < people; i++) answers.push(await ask(i))
    return answers.filter((status) => status === 429).length
  }
  const join = (address, person) => post(address, '/auth/google', { idToken: jwt.sign({ sub: `google-${person}` }, 'not-google') })
  const answer = (address, person) => post(address, '/public/challenges/no-such-link/answers', { name: `Friend ${person}`, answers: {} })
  try {
    assert.equal(await refused(300, (i) => join('49.36.1.1', i)), 0)
    // One Google account that keeps trying is stopped, and so is a call without one.
    assert.equal(await refused(45, () => join('49.36.1.2', 'same')), 5)
    assert.equal(await refused(45, () => post('49.36.1.3', '/auth/google', { idToken: 'not a token' })), 5)

    assert.equal(await refused(100, (i) => answer('49.36.1.4', i)), 0)
    assert.equal(await answer('49.36.1.4', 'one more'), 429)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('a member who taps without a pause for 15 minutes is not stopped', async () => {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const headers = { Authorization: `Bearer ${jwt.sign({ id: 'busy-member', authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' })}` }
  try {
    // Two requests a second for 15 minutes.
    let refused = 0
    for (let i = 0; i < 1800; i++) refused += (await fetch(`http://127.0.0.1:${server.address().port}/api/v1/no-such-thing`, { headers })).status === 429
    assert.equal(refused, 0)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
