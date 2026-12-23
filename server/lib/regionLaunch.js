// Regional launch: dating can open country by country instead of waiting for the global 500/500.
// A country opens when it reaches `countryTarget` men AND women, or when an admin opens it by hand.

export function normalizeCountry(country) {
  return String(country || '').trim().replace(/\s+/g, ' ').toLowerCase()
}

// Country is typed freely at signup, so common other names for a country count as the same one.
const COUNTRY_ALIASES = {
  bharat: 'india',
  'bhārat': 'india',
  hindustan: 'india',
  'republic of india': 'india',
  in: 'india',
  ind: 'india'
}

/** The country's key: lower case, single spaces, other common names folded ("Bharat" → "india"). */
export function canonicalCountry(country) {
  const key = normalizeCountry(country)
  return COUNTRY_ALIASES[key] || key
}

export function sameCountry(a, b) {
  const left = canonicalCountry(a)
  return Boolean(left) && left === canonicalCountry(b)
}

/**
 * The countries where meeting people (dates) can open at all, from DATING_COUNTRIES ("India", or
 * "India, Sri Lanka"). "*" (or empty) means anywhere; then null is returned.
 */
export function parseCountryList(value) {
  const raw = String(value ?? '').trim()
  if (!raw || raw === '*') return null
  const names = raw.split(',').map((c) => c.trim().replace(/\s+/g, ' ')).filter(Boolean)
  return names.length ? { names, keys: new Set(names.map(canonicalCountry)) } : null
}

/** True when dates may open for someone in this country (always, when there's no list). */
export function countryAllowed(country, list) {
  if (!list) return true
  const key = canonicalCountry(country)
  return Boolean(key) && list.keys.has(key)
}

export function isOpenedByAdmin(country, openCountries = []) {
  const key = normalizeCountry(country)
  return Boolean(key) && openCountries.some((c) => normalizeCountry(c) === key)
}

// `closedByAdmin`: dating was closed by hand, so reaching the target no longer opens a country; only an admin does.
export function countryProgress({ country, maleCount = 0, femaleCount = 0, countryTarget, openCountries = [], closedByAdmin = false }) {
  const target = Math.max(1, Number(countryTarget) || 1)
  const reached = maleCount >= target && femaleCount >= target
  const manual = isOpenedByAdmin(country, openCountries)
  return {
    name: String(country || '').trim(),
    maleCount,
    femaleCount,
    target,
    open: Boolean(normalizeCountry(country)) && ((reached && !closedByAdmin) || manual),
    openedByAdmin: manual,
    progressPercent: Math.min(
      100,
      Math.round(((Math.min(maleCount, target) + Math.min(femaleCount, target)) / (2 * target)) * 100)
    )
  }
}

// Escapes % and _ so a country name can be matched exactly (case-insensitively) with ILIKE.
export function ilikeExact(value) {
  return String(value || '').trim().replace(/[\\%_]/g, (ch) => `\\${ch}`)
}
