// Who sees more films from the rest of the world first in "My top 10 of 2026". Only the phone's own settings are looked at,
// nothing is asked and nothing leaves the phone. Any sign of India is enough: its time zone, India as the phone's region
// (common among people who moved away), or one of its languages.
const ZONES = ['Asia/Kolkata', 'Asia/Calcutta']
const LANGUAGES = ['as', 'bn', 'gu', 'hi', 'kn', 'ml', 'mr', 'or', 'pa', 'ta', 'te']

/** Without a time zone to go by, nobody is called abroad. */
export function isAbroad(timeZone: string | undefined, languages: readonly string[]) {
  if (!timeZone || ZONES.includes(timeZone)) return false
  return !languages.some((tag) => {
    const [language, ...rest] = tag.toLowerCase().split(/[-_]/)
    return LANGUAGES.includes(language) || rest.includes('in')
  })
}

export function playsAbroad() {
  try {
    const { timeZone, locale } = Intl.DateTimeFormat().resolvedOptions()
    const more = typeof navigator === 'undefined' ? undefined : (navigator as { languages?: readonly string[] }).languages
    return isAbroad(timeZone, [locale, ...(more || [])].filter(Boolean))
  } catch {
    return false
  }
}
