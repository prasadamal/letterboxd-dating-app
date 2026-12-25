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
const { trustedProxies, visitorFromGateway } = await import('../lib/visitorAddress.js')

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
    // ...or through a program of their own on Cloudflare (a Worker), whose address is in Cloudflare's list too...
    assert.deepEqual(await times(4, (i) => `198.51.100.${i}, 2a06:98c0:3600::103, 172.68.10.20, 10.17.3.4`), [404, 404, 404, 429])
    // ...and on IPv6.
    assert.deepEqual(await times(4, () => '2401:4900:1c5a:7a::9, 2400:cb00:12::5, 10.17.3.4'), [404, 404, 404, 429])
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('without a proxy in front, the header is not believed', () => {
  assert.equal(trustedProxies(0, { isProduction: true }), false)
  assert.equal(trustedProxies(undefined, { isProduction: false }), false)
})

test('only this machine, private networks and Cloudflare count as proxies', () => {
  const isProxy = trustedProxies(undefined, { isProduction: true })
  for (const address of ['127.0.0.1', '::ffff:127.0.0.1', '::1', '10.17.3.4', '172.16.0.1', '192.168.1.1', '172.68.10.20', '104.27.255.255', '2400:cb00:12::5', '2a06:98c7:ffff::1']) {
    assert.equal(isProxy(address), true, address)
  }
  for (const address of ['49.36.10.1', '::ffff:49.36.10.1', '104.28.0.1', '172.32.0.1', '2401:4900:1c5a:7a::9', '2a06:98c0:3600::103', 'unknown', '']) {
    assert.equal(isProxy(address), false, address)
  }
})

test('as a Supabase function, the visitor is the one Cloudflare names, never a machine in between', async () => {
  const { default: express } = await import('express')
  // What Express's req.ip says for a request with these headers, over a connection from this address.
  const visitor = (headers, { connection = '0.0.0.0', supabase = true } = {}) => {
    const app = express()
    app.set('trust proxy', trustedProxies(1, { isProduction: true, gatewayInFront: supabase }))
    const req = Object.create(express.request)
    req.app = app
    req.headers = { ...headers }
    req.socket = req.connection = { remoteAddress: connection }
    if (supabase) visitorFromGateway(req, {}, () => {})
    return req.ip
  }
  // As Supabase sent them on 25 Dec 2026: through Amazon near the visitor, through Cloudflare to another region.
  for (const machine of ['3.2.51.21', '162.158.79.179', '104.22.104.238']) {
    for (const person of ['49.36.10.2', '2405:201:e000:1::7']) {
      const headers = { 'cf-connecting-ip': person, 'x-forwarded-for': `${person},${person}, ${machine}` }
      assert.equal(visitor(headers), person, machine)
      assert.equal(visitor(headers, { connection: undefined }), person, machine)
      // Headers that pass through as the visitor wrote them change nothing.
      const made = '203.0.113.9'
      assert.equal(visitor({ ...headers, 'x-real-ip': made, 'true-client-ip': made, 'x-client-ip': made, forwarded: `for=${made}` }), person)
    }
  }
  // Two people through the same machine are two people. Without the middleware they would be one.
  const chain = (person) => ({ 'x-forwarded-for': `${person},${person}, 3.2.51.21` })
  assert.notEqual(visitor({ ...chain('49.36.10.2'), 'cf-connecting-ip': '49.36.10.2' }), visitor({ ...chain('49.36.10.3'), 'cf-connecting-ip': '49.36.10.3' }))
  assert.equal(visitor(chain('49.36.10.2')), '3.2.51.21')
  // A header that holds no address is ignored.
  assert.equal(visitor({ 'cf-connecting-ip': 'nobody', 'x-forwarded-for': '49.36.10.2' }), '49.36.10.2')
  // On Render the header is not used: X-Forwarded-For says who it is, and anyone could have written the other.
  assert.equal(visitor({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '49.36.10.2, 172.68.10.20' }, { connection: '10.0.0.7', supabase: false }), '49.36.10.2')
})
