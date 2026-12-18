// Where People (meeting new people, dates) can open. null: anywhere. Only for wording before sign-in:
// once signed in, the server's datingCountries / inDatingCountry decide, and it enforces them.
export const PEOPLE_COUNTRIES: string[] | null = null

const ALIASES: Record<string, string> = { bharat: 'india', hindustan: 'india', 'republic of india': 'india', in: 'india', ind: 'india' }

export function countryKey(country: string | null | undefined) {
  const key = String(country || '').trim().replace(/\s+/g, ' ').toLowerCase()
  return ALIASES[key] || key
}

/** True when the country is where People starts; unknown (empty) counts as inside, so nobody is told no early. */
export function inPeopleArea(country: string | null | undefined, list: string[] | null = PEOPLE_COUNTRIES) {
  const key = countryKey(country)
  if (!list || !key) return true
  return list.some((c) => countryKey(c) === key)
}
