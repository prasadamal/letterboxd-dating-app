import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'
const { createApp, corsOrigin, WEB_APP_ORIGINS } = await import('../createApp.js')

test('production allows the ariyoo.app web version and CLIENT_URL, nothing else', () => {
  assert.deepEqual(corsOrigin({ isProduction: true, clientUrl: undefined }), WEB_APP_ORIGINS)
  assert.deepEqual(corsOrigin({ isProduction: true, clientUrl: 'https://example.com/' }), [...WEB_APP_ORIGINS, 'https://example.com'])
  assert.equal(corsOrigin({ isProduction: false, clientUrl: undefined }), '*')
})

test('with the production list, ariyoo.app gets a CORS answer and another site does not', async () => {
  const express = (await import('express')).default
  const cors = (await import('cors')).default
  const app = express()
  app.use(cors({ origin: corsOrigin({ isProduction: true, clientUrl: undefined }), credentials: true }))
  app.get('/x', (_req, res) => res.json({ ok: true }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const preflight = await fetch(`${base}/x`, { method: 'OPTIONS', headers: { Origin: 'https://ariyoo.app', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } })
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://ariyoo.app')
    const other = await fetch(`${base}/x`, { headers: { Origin: 'https://evil.example' } })
    assert.equal(other.headers.get('access-control-allow-origin'), null)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})

test('the app answers a browser request from ariyoo.app', async () => {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const ok = await fetch(`${base}/api/v1/health/live`, { headers: { Origin: 'https://ariyoo.app' } })
    assert.equal(ok.status, 200)
    assert.ok(ok.headers.get('access-control-allow-origin'))
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})
