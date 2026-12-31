import { filmPersonality, personalityBadge } from '../lib/filmPersonality.js'
import { filmLevel, levelBadge, seenCount } from '../lib/filmLevel.js'
import { hotTakes } from '../lib/hotTakes.js'
import { getAnswers } from './answersService.js'
import { chartFilmsById } from './filmService.js'
import { getStampPrefs, stampsFor } from './stampService.js'

const badgeOf = ({ rows, films, picks }, prefs) => {
  const badge = personalityBadge(filmPersonality(films, { picks }))
  // The level goes with the personality: its name and look, never how many films someone rated. So do the stamps
  // they pinned (or their best three): name, mark and tier only.
  return badge && { ...badge, level: levelBadge(filmLevel(seenCount(rows))), stamps: prefs ? stampsFor(films, prefs).shown : [] }
}

const prefsFor = (ids) => getStampPrefs(ids).catch(() => new Map())

/** Map<user id, compact badge with `level`, or null while they are still a Fresh Reel>, for a handful of people. */
export async function getPersonalityBadges(userIds) {
  const [people, prefs] = await Promise.all([getAnswers(userIds), prefsFor(userIds)])
  return new Map([...people].map(([id, person]) => [id, badgeOf(person, prefs.get(id))]))
}

// Adds a compact `personality` badge (or null while someone is still a Fresh Reel) to each person.
// Also adds `hotTake`: their hot-take badge ({ name, emoji, count }) or null. Only the badge: which films
// they answered against the crowd stays private. `accounts` and `answers`: see getAnswers.
export async function withPersonalities(people, { accounts = null, answers = null } = {}) {
  if (!people.length) return people
  const ids = people.map((p) => p.id)
  const [byUser, films, prefs] = await Promise.all([getAnswers(ids, { accounts, answers }), chartFilmsById().catch(() => new Map()), prefsFor(ids)])
  return people.map((p) => {
    const person = byUser.get(p.id) || { rows: [], films: [], picks: {} }
    const opinions = person.rows.filter((r) => r.movies && (r.rating === 'love' || r.rating === 'hate'))
    const takes = hotTakes(opinions.map((r) => ({ movieId: r.movie_id, rating: r.rating })), films, { max: 0 })
    return { ...p, personality: badgeOf(person, prefs.get(p.id)), hotTake: takes.badge }
  })
}
