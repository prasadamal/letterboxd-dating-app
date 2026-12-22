import test from 'node:test'
import assert from 'node:assert/strict'
process.env.JWT_SECRET = 'isolated-dating-switch-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
delete process.env.FORCE_DATING_OPEN
const { supabase } = await import('../supabaseClient.js')
const { getCountryProgress, getPlatformStatus, updatePlatformSettings } = await import('../platformService.js')

const settings = {}
const people = { male: 0, female: 0 }
let openedByDatabase = 0

function reset() {
  Object.assign(settings, {
    id: 1, male_target: 50, female_target: 50, country_target: 150, open_countries: [],
    dating_launched_at: null, dating_closed_by_admin: false
  })
  Object.assign(people, { male: 0, female: 0 })
  openedByDatabase = 0
}

supabase.from = (table) => {
  if (table === 'platform_settings') {
    return {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...settings }, error: null }) }) }),
      update: (values) => ({ eq: async () => { Object.assign(settings, values); return { error: null } } })
    }
  }
  assert.equal(table, 'users')
  let count = 0
  const query = {
    select: () => query,
    eq: (column, value) => { if (column === 'gender') count = people[value]; return query },
    in: () => query,
    is: () => query,
    ilike: () => query,
    then: (resolve) => resolve({ count, error: null })
  }
  return query
}

// The database function as it was before it knew about closing by hand, so this checks the server's own guard.
supabase.rpc = async (name) => {
  assert.equal(name, 'refresh_dating_launch')
  if (!settings.dating_launched_at && people.male >= settings.male_target && people.female >= settings.female_target) {
    settings.dating_launched_at = new Date().toISOString()
    openedByDatabase++
  }
  return { error: null }
}

test('left alone, dating opens by itself once the targets are met', async () => {
  reset()
  assert.equal((await getPlatformStatus({ fresh: true })).datingLaunched, false)
  Object.assign(people, { male: 50, female: 50 })
  assert.equal((await getPlatformStatus({ fresh: true })).datingLaunched, true)
  assert.equal(openedByDatabase, 1)
})

test('"keep it closed" pressed before the launch holds, everywhere and in each country', async () => {
  reset()
  const status = await updatePlatformSettings({ datingOpen: false })
  assert.equal(status.datingLaunched, false)
  assert.equal(status.closedByAdmin, true)
  Object.assign(people, { male: 5000, female: 5000 })
  assert.equal((await getPlatformStatus({ fresh: true })).datingLaunched, false)
  assert.equal((await getCountryProgress('India')).open, false)
  assert.equal(openedByDatabase, 0)
})

test('saving targets or countries does not undo it; opening by hand does', async () => {
  reset()
  await updatePlatformSettings({ datingOpen: false })
  await updatePlatformSettings({ maleTarget: 10, femaleTarget: 10, countryTarget: 10 })
  Object.assign(people, { male: 40, female: 40 })
  assert.equal((await getPlatformStatus({ fresh: true })).datingLaunched, false)
  await updatePlatformSettings({ openCountries: ['India'] })
  assert.equal((await getCountryProgress('India')).open, true)
  assert.equal((await getPlatformStatus({ fresh: true })).datingLaunched, false)
  const opened = await updatePlatformSettings({ datingOpen: true })
  assert.equal(opened.datingLaunched, true)
  assert.equal(opened.closedByAdmin, false)
})
