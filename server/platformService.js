import { supabase } from './supabaseClient.js'
import { env } from './config/env.js'
import { countryAllowed, countryProgress, ilikeExact, normalizeCountry, parseCountryList } from './lib/regionLaunch.js'

// Every open app polls the launch status, and it changes a few times in the app's life: each copy of the server asks the
// database once a minute at most. A change made in /admin reaches everybody within that minute.
const STATUS_TTL_MS = 60_000
let cached = null
// The question on its way to the database: whoever asks meanwhile waits for the same answer.
let loading = null

const countryCache = new Map()

export function invalidatePlatformStatus() {
  cached = null
  loading = null
  countryCache.clear()
}

// Creates the settings row on an empty database. Never overwrites it: targets are changed from /admin,
// so a local API pointed at the shared database can't move the production launch gate.
export async function ensurePlatformSettings() {
  const { error } = await supabase.from('platform_settings').upsert(
    {
      id: 1,
      male_target: env.LAUNCH_MALE_TARGET,
      female_target: env.LAUNCH_FEMALE_TARGET,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'id', ignoreDuplicates: true }
  )
  if (error) throw error
}

// Launch counts are about the dating pool, so only people who switched dating on and aren't suspended count.
async function countUsers(gender, country) {
  let query = supabase
    .from('users')
    .select('id', { count: 'exact', head: true })
    .eq('gender', gender)
    .eq('dating_enabled', true)
    .eq('is_active', true)
    .is('deleted_at', null)
  if (country !== undefined) query = query.ilike('country', ilikeExact(country))
  const { count, error } = await query
  if (error) throw error
  return count || 0
}

async function countOthers() {
  const { count, error } = await supabase
    .from('users')
    .select('id', { count: 'exact', head: true })
    .in('gender', ['nonbinary', 'other'])
    .eq('dating_enabled', true)
    .eq('is_active', true)
    .is('deleted_at', null)
  if (error) throw error
  return count || 0
}

async function readSettings() {
  const { data, error } = await supabase.from('platform_settings').select('*').eq('id', 1).maybeSingle()
  if (error) throw error
  return data
}

/** The launch settings; where dating isn't open yet, after asking the database whether it should be by now. */
async function currentSettings() {
  const settings = await readSettings()
  // Closed by hand in admin: stays closed until opened by hand (dating_closed_by_admin, once migrated).
  if (settings && !settings.dating_launched_at && !settings.dating_closed_by_admin) {
    // Opens dating once both targets are met (the SQL function only ever sets the timestamp).
    const { error } = await supabase.rpc('refresh_dating_launch')
    if (error) throw error
    return readSettings()
  }
  return settings
}

// How many people there are is for /admin alone, and counting them reads every member: only its question (`fresh`) does.
async function loadPlatformStatus({ counted }) {
  const [settings, maleCount, femaleCount, otherCount] = await Promise.all([
    currentSettings(),
    ...(counted ? [countUsers('male'), countUsers('female'), countOthers()] : [])
  ])
  const maleTarget = settings?.male_target ?? env.LAUNCH_MALE_TARGET
  const femaleTarget = settings?.female_target ?? env.LAUNCH_FEMALE_TARGET
  const forced = env.FORCE_DATING_OPEN
  const datingLaunched = forced || Boolean(settings?.dating_launched_at)

  return {
    ...(counted
      ? {
          maleCount,
          femaleCount,
          otherCount,
          totalRegistered: maleCount + femaleCount + otherCount,
          progressPercent: Math.min(
            100,
            Math.round(((Math.min(maleCount, maleTarget) / maleTarget + Math.min(femaleCount, femaleTarget) / femaleTarget) / 2) * 100)
          )
        }
      : {}),
    maleTarget,
    femaleTarget,
    countryTarget: settings?.country_target ?? 150,
    openCountries: settings?.open_countries || [],
    closedByAdmin: Boolean(settings?.dating_closed_by_admin),
    datingLaunched,
    datingLaunchedAt: settings?.dating_launched_at || null,
    forcedOpenLocally: forced
  }
}

/** The launch status. `fresh`: asked anew, with how many members there are (for /admin). */
export async function getPlatformStatus({ fresh = false } = {}) {
  if (!fresh && cached && cached.expires > Date.now()) return cached.value
  if (!fresh && loading) return loading
  const load = loadPlatformStatus({ counted: fresh }).then((value) => {
    // The settings may have changed while this was on its way (invalidatePlatformStatus): then it isn't kept.
    if (fresh || loading === load) cached = { value, expires: Date.now() + STATUS_TTL_MS }
    return value
  })
  if (fresh) return load
  loading = load
  try {
    return await load
  } finally {
    if (loading === load) loading = null
  }
}

// What members and visitors learn about the launch. How many men and women want to meet people stays with /admin: where
// only a few live in one country, the number alone would tell who of them does.
export const publicStatus = ({ datingLaunched, datingLaunchedAt }) => ({ datingLaunched, datingLaunchedAt })

async function loadCountryProgress(country) {
  const [status, maleCount, femaleCount] = await Promise.all([getPlatformStatus(), countUsers('male', country), countUsers('female', country)])
  return countryProgress({
    country,
    maleCount,
    femaleCount,
    countryTarget: status.countryTarget,
    openCountries: status.openCountries,
    closedByAdmin: status.closedByAdmin
  })
}

export async function getCountryProgress(country) {
  const key = normalizeCountry(country)
  if (!key) return null
  const hit = countryCache.get(key)
  if (hit && hit.expires > Date.now()) return hit.value
  const value = await loadCountryProgress(country)
  countryCache.set(key, { value, expires: Date.now() + STATUS_TTL_MS })
  return value
}

async function hasAnyMatch(userId) {
  const { count, error } = await supabase
    .from('matches')
    .select('id', { count: 'exact', head: true })
    .or(`user_a.eq.${userId},user_b.eq.${userId}`)
  if (error) throw error
  return (count || 0) > 0
}

// Status as one member sees it: dating is open for them when it is open everywhere or in their country.
// `regionOnly` means the deck is limited to people in the same country. `includeMatches` adds hasMatches,
// which the app uses to keep Chats visible for people who paused dating.
// With DATING_COUNTRIES set to a list (default "*": anywhere), dates open only for people in those countries, and decks
// stay within one country even after the global launch; everyone else sees "coming soon".
export function datingAccess(status, user, regionOpen, list = parseCountryList(env.DATING_COUNTRIES)) {
  const inArea = countryAllowed(user?.country, list)
  return {
    datingLaunched: inArea && (status.datingLaunched || regionOpen),
    regionOnly: Boolean(list) || (!status.datingLaunched && regionOpen),
    datingCountries: list ? list.names : null,
    inDatingCountry: inArea
  }
}

export async function getPlatformStatusForUser(user, { includeMatches = false } = {}) {
  const [status, country, hasMatches] = await Promise.all([
    getPlatformStatus(),
    user?.country ? getCountryProgress(user.country) : null,
    includeMatches && user?.id ? hasAnyMatch(user.id) : undefined
  ])
  const regionOpen = Boolean(country?.open)
  return {
    ...publicStatus(status),
    globalLaunched: status.datingLaunched,
    ...datingAccess(status, user, regionOpen),
    country: country && { name: country.name, open: country.open },
    ...(hasMatches === undefined ? {} : { hasMatches }),
    // Members' own film lists (routes/lists.js): the app shows them only when the server has them.
    ...(env.FILM_LISTS === 'on' ? { filmLists: true } : {})
  }
}

export async function assertDatingLaunched(user) {
  const status = user ? await getPlatformStatusForUser(user) : await getPlatformStatus()
  if (!status.datingLaunched) {
    const error = new Error(
      status.inDatingCountry === false
        ? `Meeting new people is only in ${(status.datingCountries || []).join(', ')} for now. Films and film friends work everywhere.`
        : 'Meeting new people is coming soon. Keep playing the daily films meanwhile.'
    )
    error.code = 'DATING_LOCKED'
    throw error
  }
  return status
}

// Admin control: change targets and/or open or close dating by hand (e.g. for app-store reviewers).
export async function updatePlatformSettings({ maleTarget, femaleTarget, datingOpen, countryTarget, openCountries }) {
  const updates = { updated_at: new Date().toISOString() }
  if (maleTarget !== undefined) updates.male_target = maleTarget
  if (femaleTarget !== undefined) updates.female_target = femaleTarget
  if (countryTarget !== undefined) updates.country_target = countryTarget
  if (openCountries !== undefined) {
    updates.open_countries = [...new Set(openCountries.map((c) => c.trim().replace(/\s+/g, ' ')).filter(Boolean))]
  }
  if (datingOpen === true) updates.dating_launched_at = new Date().toISOString()
  if (datingOpen === false) updates.dating_launched_at = null
  // Remembers a close by hand so the automatic launch check doesn't reopen it (see the 20261212 migration).
  if (datingOpen !== undefined) updates.dating_closed_by_admin = datingOpen === false

  if (datingOpen === true) {
    const current = await readSettings()
    if (current?.dating_launched_at) delete updates.dating_launched_at
  }

  let { error } = await supabase.from('platform_settings').update(updates).eq('id', 1)
  if (error && 'dating_closed_by_admin' in updates && isMissingColumn(error)) {
    // The migration isn't applied yet: save the rest, as before.
    delete updates.dating_closed_by_admin
    ;({ error } = await supabase.from('platform_settings').update(updates).eq('id', 1))
  }
  if (error) throw error
  invalidatePlatformStatus()
  return getPlatformStatus({ fresh: true })
}

// PostgREST's answer for a column it doesn't know (PGRST204), or Postgres's (42703).
export function isMissingColumn(error) {
  return error?.code === 'PGRST204' || error?.code === '42703'
}
