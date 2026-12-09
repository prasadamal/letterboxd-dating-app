import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-signup-gate-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { createApp } = await import('../createApp.js')
const { env } = await import('../config/env.js')
const { supabase } = await import('../supabaseClient.js')

const body = { email: 'victim@example.com', password: 'a-long-password-123', name: 'Mallory', age: 30, country: 'India', datingEnabled: false, termsAccepted: true }

async function withServer(fn) {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('email sign-up is off by default in production and on elsewhere', async () => {
  const { loadEnv } = await import('../config/env.js')
  const keys = ['NODE_ENV', 'PASSWORD_SIGNUP', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'FORCE_DATING_OPEN']
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  try {
    delete process.env.PASSWORD_SIGNUP
    delete process.env.FORCE_DATING_OPEN
    process.env.NODE_ENV = 'production'
    process.env.JWT_SECRET = 'a'.repeat(40)
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(40)
    assert.equal(loadEnv().PASSWORD_SIGNUP, 'off')
    process.env.NODE_ENV = 'test'
    assert.equal(loadEnv().PASSWORD_SIGNUP, 'on')
    process.env.PASSWORD_SIGNUP = 'off'
    assert.equal(loadEnv().PASSWORD_SIGNUP, 'off')
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('closed email sign-up refuses on both API prefixes and never touches the database', async () => {
  const original = supabase.from
  const tables = []
  supabase.from = (table) => {
    tables.push(table)
    return original.call(supabase, table)
  }
  const saved = env.PASSWORD_SIGNUP
  env.PASSWORD_SIGNUP = 'off'
  try {
    await withServer(async (base) => {
      for (const prefix of ['/api', '/api/v1']) {
        const res = await fetch(`${base}${prefix}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        assert.equal(res.status, 403)
        assert.equal((await res.json()).code, 'SIGNUP_CLOSED')
        const options = await fetch(`${base}${prefix}/auth/options`)
        assert.equal(options.status, 200)
        assert.deepEqual(await options.json(), { passwordSignup: false })
      }
    })
    assert.deepEqual(tables, [], 'no account lookup or insert happens while sign-up is closed')
  } finally {
    env.PASSWORD_SIGNUP = saved
    supabase.from = original
  }
})

test('open email sign-up is reported to the website', async () => {
  const saved = env.PASSWORD_SIGNUP
  env.PASSWORD_SIGNUP = 'on'
  try {
    await withServer(async (base) => {
      assert.deepEqual(await (await fetch(`${base}/api/v1/auth/options`)).json(), { passwordSignup: true })
    })
  } finally {
    env.PASSWORD_SIGNUP = saved
  }
})
