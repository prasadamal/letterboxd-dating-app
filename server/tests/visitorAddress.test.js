import test from 'node:test'
import assert from 'node:assert/strict'

// The live server's settings (render.yaml), with a small allowance so the test is quick.
process.env.NODE_ENV = 'production'
process.env.TRUST_PROXY = '1'
process.env.RATE_LIMIT_MAX = '3'
process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.JWT_REFRESH_SECRET = 'test-only-refresh-secret-for-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const { createApp } = await import('../createApp.js')
const { trustedProxies } = await import('../lib/visitorAddress.js')

test('behind Render and Cloudflare every visitor has their own allowance', async () => {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const url = `http://127.0.0.1:${server.address().port}/api/v1/no-such-thing`
  const ask = async (forwardedFor) => (await fetch(url, { headers: { 'X-Forwarded-For': forwardedFor } })).status
  const times = async (n, forwardedFor) => { const out = []; for (let i = 0; i < n; i++) out.push(await ask(forwardedFor(i))); return out }
  try {
    // Twenty people who each ask once, all through the same Cloudflare and Render addresses.
    assert.deepEqual(await times(20, (i) => `49.36.10.${i + 1}, 172.68.10.20, 10.17.3.4`), Array(20).fill(404))
    // One person who asks too often is stopped, whichever proxies the requests come through...
    assert.deepEqual(await times(4, (i) => `49.36.99.99, 172.68.10.${i}, 10.17.3.${i}`), [404, 404, 404, 429])
    // ...also when they write another address into the header every time...
    assert.deepEqual(await times(4, (i) => `203.0.113.${i}, 49.36.98.98, 172.68.10.20, 10.17.3.4`), [404, 404, 404, 429])
    // ...and on IPv6.
    assert.deepEqual(await times(4, () => '2401:4900:1c5a:7a::9, 2400:cb00:12::5, 10.17.3.4'), [404, 404, 404, 429])
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('without a proxy in front, the header is not believed', () => {
  assert.equal(trustedProxies(0, { isProduction: true }), false)
  assert.equal(trustedProxies(undefined, { isProduction: false }), false)
  assert.ok(Array.isArray(trustedProxies(undefined, { isProduction: true })))
})
