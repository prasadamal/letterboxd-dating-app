import Constants from 'expo-constants'
import type { Gender } from './types'

export const GENDER_OPTIONS: { value: Gender; label: string; plural: string }[] = [
  { value: 'female', label: 'Woman', plural: 'Women' },
  { value: 'male', label: 'Man', plural: 'Men' },
  { value: 'nonbinary', label: 'Non-binary', plural: 'Non-binary people' }
]

export function genderLabel(gender?: string | null) {
  if (gender === 'other') return 'Non-binary'
  return GENDER_OPTIONS.find((g) => g.value === gender)?.label || ''
}

export function toggleInList<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

// Same keys as server/lib/profilePrompts.js.
export const PROFILE_PROMPTS: Record<string, string> = {
  defend_forever: 'A film I will defend forever',
  overrated: 'Overrated, fight me',
  first_date: 'My perfect first-date film',
  cried: 'The last film that made me cry',
  comfort: 'My comfort rewatch',
  character: 'The character I relate to most',
  quote: 'A line I quote way too often',
  cinema: 'Best cinema experience of my life',
  guilty: 'Guilty pleasure, no shame',
  sequel: 'A film that deserves a sequel'
}

export const MAX_PROMPTS = 3

// Where shared links open: the web version on ariyoo.app (taste cards at /card/?code=<code>, challenges at /c/?code=<code>: query strings, because ariyoo.app is a
// static site with no page for each code).
// A static page that opens at once, unlike the API's own site, which can take a minute to wake.
export const WEB_URL = String(process.env.EXPO_PUBLIC_WEB_URL || Constants.expoConfig?.extra?.webUrl || 'https://ariyoo.app/twotickets').replace(/\/$/, '')
