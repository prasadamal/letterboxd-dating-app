// Suspended members don't help dating open: not in the API's numbers, nor in the database's own check.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
process.env.JWT_SECRET = 'isolated-launch-counts-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
delete process.env.FORCE_DATING_OPEN
const { supabase } = await import('../supabaseClient.js')
const { getCountryProgress, getPlatformStatus, getPlatformStatusForUser, invalidatePlatformStatus } = await import('../platformService.js')
const { useMemoryDatabase } = await import('./memoryDatabase.js')

test('the numbers the admin page shows leave suspended members out', async () => {
  const member = (gender, fields) => ({ gender, country: 'India', dating_enabled: true, is_active: true, deleted_at: null, ...fields })
  const stand = useMemoryDatabase(supabase, {
    platform_settings: [{ id: 1, male_target: 2, female_target: 2, country_target: 2, open_countries: [], dating_launched_at: null }],
    users: [member('male'), member('male', { is_active: false }), member('female'), member('female', { deleted_at: '2026-12-01' }), member('nonbinary'), member('other', { is_active: false })]
  }, { rpc: async () => ({ error: null }) })
  try {
    const status = await getPlatformStatus({ fresh: true })
    assert.deepEqual([status.maleCount, status.femaleCount, status.otherCount, status.datingLaunched], [1, 1, 1, false])
    assert.equal((await getCountryProgress('India')).open, false)
  } finally {
    stand.restore()
  }
})

test('one member’s status asks for the settings once, and an answer from before a change is not kept', async () => {
  const stand = useMemoryDatabase(supabase, {
    platform_settings: [{ id: 1, male_target: 2, female_target: 2, country_target: 2, open_countries: [], dating_launched_at: null, dating_closed_by_admin: true }],
    users: [],
    matches: [{ id: 'm', user_a: 'u1', user_b: 'u2' }]
  })
  const settingsRead = () => stand.log.filter((entry) => entry.table === 'platform_settings').length
  try {
    invalidatePlatformStatus()
    const status = await getPlatformStatusForUser({ id: 'u1', country: 'India' }, { includeMatches: true })
    assert.deepEqual([status.datingLaunched, status.hasMatches, status.country.name], [false, true, 'India'])
    assert.equal(settingsRead(), 1)

    invalidatePlatformStatus()
    const before = getPlatformStatus()
    stand.db.platform_settings[0].dating_launched_at = '2026-12-31T00:00:00Z' // opened by hand while that was on its way
    invalidatePlatformStatus()
    await before
    assert.equal((await getPlatformStatus()).datingLaunched, true)
  } finally {
    stand.restore()
    invalidatePlatformStatus()
  }
})

test('the database opens dating for active members only (the real migration, in PostgreSQL)', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      CREATE TABLE users(id serial PRIMARY KEY, gender text, deleted_at timestamptz, is_active boolean NOT NULL DEFAULT true, dating_enabled boolean NOT NULL DEFAULT true);
      CREATE TABLE platform_settings(id int PRIMARY KEY, male_target int, female_target int, dating_launched_at timestamptz, updated_at timestamptz, dating_closed_by_admin boolean NOT NULL DEFAULT false);
      INSERT INTO platform_settings(id, male_target, female_target) VALUES (1, 1, 2);
      INSERT INTO users(gender, is_active) VALUES ('male', true), ('female', true), ('female', false);
    `)
    const migration = await readFile(new URL('../../supabase/migrations/20261226190000_launch_counts_active_members.sql', import.meta.url), 'utf8')
    await db.exec(migration)
    await db.exec(migration) // Safe to reapply.
    const opened = async () => {
      await db.exec('SELECT refresh_dating_launch()')
      return Boolean((await db.query('SELECT dating_launched_at FROM platform_settings')).rows[0].dating_launched_at)
    }
    assert.equal(await opened(), false, 'one of the two women is suspended')
    await db.exec('UPDATE users SET is_active = true')
    await db.exec('UPDATE platform_settings SET dating_closed_by_admin = true')
    assert.equal(await opened(), false, 'closed by hand stays closed')
    await db.exec('UPDATE platform_settings SET dating_closed_by_admin = false')
    assert.equal(await opened(), true)
  } finally {
    await db.close()
  }
})
