import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-launch-numbers-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
process.env.ADMIN_API_KEY = 'isolated-launch-numbers-admin-key-0123456789'
delete process.env.FORCE_DATING_OPEN
const { createApp } = await import('../createApp.js')
const { signToken } = await import('../middleware/auth.js')
const { supabase } = await import('../supabaseClient.js')

const member = '00000000-0000-4000-8000-000000000001'
const settings = {
  id: 1, male_target: 50, female_target: 50, country_target: 150, open_countries: ['Kenya'], dating_launched_at: null, dating_closed_by_admin: false
}
const user = { id: member, email: 'anna@example.com', display_name: 'Anna', is_active: true, country: 'India', city: 'India', gender: 'female', auth_version: 0 }

supabase.from = (table) => {
  const one = { platform_settings: settings, users: user }[table] ?? null
  // Three people here want to meet someone; that is what must not get out.
  const query = {
    maybeSingle: async () => ({ data: one, error: null }),
    single: async () => ({ data: one, error: null }),
    then: (resolve, reject) => Promise.resolve({ data: [], count: 3, error: null }).then(resolve, reject)
  }
  for (const step of ['select', 'eq', 'neq', 'in', 'or', 'is', 'not', 'gt', 'gte', 'lt', 'lte', 'ilike', 'order', 'limit', 'range', 'insert', 'upsert', 'update', 'delete']) query[step] = () => query
  return query
}
supabase.rpc = async () => ({ data: null, error: null })

test('how many men and women want to meet people is told to the admin page only', async () => {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const get = async (path, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, { headers })
    assert.equal(response.status, 200, path)
    return response.json()
  }
  const signedIn = { Authorization: `Bearer ${signToken({ id: member })}` }
  try {
    assert.deepEqual(await get('/platform/status'), { datingLaunched: false, datingLaunchedAt: null })

    const mine = {
      datingLaunched: false, datingLaunchedAt: null, globalLaunched: false, regionOnly: false,
      datingCountries: null, inDatingCountry: true, country: { name: 'India', open: false }
    }
    assert.deepEqual(await get('/platform/status/me', signedIn), { ...mine, hasMatches: true })
    assert.deepEqual((await get('/auth/me', signedIn)).platform, { ...mine, hasMatches: true })
    assert.deepEqual((await get('/matches', signedIn)).platform, mine)

    const { platform } = await get('/admin/platform', { 'x-admin-key': process.env.ADMIN_API_KEY })
    assert.equal(platform.maleCount, 3)
    assert.equal(platform.femaleCount, 3)
    assert.equal(platform.maleTarget, 50)
    assert.deepEqual(platform.openCountries, ['Kenya'])
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
