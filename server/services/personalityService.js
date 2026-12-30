import { filmPersonality, personalityBadge } from '../lib/filmPersonality.js'
import { filmLevel, levelBadge, seenCount } from '../lib/filmLevel.js'
import { hotTakes } from '../lib/hotTakes.js'
import { getAnswers } from './answersService.js'
import { chartFilmsById } from './filmService.js'

const badgeOf = ({ rows, films, picks }) => {
  const badge = personalityBadge(filmPersonality(films, { picks }))
  // The level goes with the personality: its name and look, never how many films someone rated.
  return badge && { ...badge, level: levelBadge(filmLevel(seenCount(rows))) }
}

/** Map<user id, compact badge with `level`, or null while they are still a Fresh Reel>, for a handful of people. */
export async function getPersonalityBadges(userIds) {
  const people = await getAnswers(userIds)
  return new Map([...people].map(([id, person]) => [id, badgeOf(person)]))
}

// Adds a compact `personality` badge (or null while someone is still a Fresh Reel) to each person.
// Also adds `hotTake`: their hot-take badge ({ name, emoji, count }) or null. Only the badge: which films
// they answered against the crowd stays private.
export async function withPersonalities(people) {
  if (!people.length) return people
  const [byUser, films] = await Promise.all([getAnswers(people.map((p) => p.id)), chartFilmsById().catch(() => new Map())])
  return people.map((p) => {
    const person = byUser.get(p.id) || { rows: [], films: [], picks: {} }
    const opinions = person.rows.filter((r) => r.movies && (r.rating === 'love' || r.rating === 'hate'))
    const takes = hotTakes(opinions.map((r) => ({ movieId: r.movie_id, rating: r.rating })), films, { max: 0 })
    return { ...p, personality: badgeOf(person), hotTake: takes.badge }
  })
}
