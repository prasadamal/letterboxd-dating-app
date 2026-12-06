// Hot takes: films someone answered against the crowd. Not liking a film most people love, or loving
// one most people don't, is part of a film personality (and a good thing to argue about on a date).
// "Most people" is the community's smoothed odds (lib/films/filmStats.js), so a film needs real votes
// or a strong catalogue prior (canon, crowd-pleaser) before disagreeing with it counts.
import { filmOdds } from './films/filmStats.js'

export const HOT_TAKE_LOVED = 0.75 // didn't like a film at least this likely to be liked
export const HOT_TAKE_DISLIKED = 0.35 // liked a film this unlikely to be liked
// Percentages are shown only from real answers, never from priors.
export const PERCENT_MIN_VOTES = 10

export const HOT_TAKE_LEVELS = [
  { min: 12, key: 'against-the-grain', name: 'Against the Grain', emoji: '🌋' },
  { min: 5, key: 'contrarian', name: 'Contrarian', emoji: '🔥' },
  { min: 1, key: 'hot-take', name: 'Hot Take', emoji: '🌶️' }
]

export function hotTakeLevel(count) {
  return HOT_TAKE_LEVELS.find((level) => count >= level.min) || null
}

/**
 * ratings: [{ movieId, rating: 'love'|'hate'|'skip', title? }]; films: Map<id, { popularity, origin_language,
 * tags, likes, dislikes, notSeen, title }>. Returns the count, the badge, and the boldest takes first.
 */
export function hotTakes(ratings, films, { max = 5 } = {}) {
  const takes = []
  for (const r of ratings) {
    if (r.rating !== 'love' && r.rating !== 'hate') continue
    const f = films.get(r.movieId)
    if (!f) continue
    const { pLove } = filmOdds({ popularity: f.popularity, language: f.origin_language, tags: f.tags }, { likes: f.likes, dislikes: f.dislikes, notSeen: f.notSeen })
    const against = r.rating === 'hate' ? pLove >= HOT_TAKE_LOVED : pLove <= HOT_TAKE_DISLIKED
    if (!against) continue
    const votes = (f.likes || 0) + (f.dislikes || 0)
    const crowdShare = r.rating === 'hate' ? (f.likes || 0) / (votes || 1) : (f.dislikes || 0) / (votes || 1)
    takes.push({
      movieId: r.movieId,
      title: r.title || f.title,
      rating: r.rating,
      // "84% liked it" (for a film you didn't like) or "70% didn't" (for one you loved); null without enough answers.
      crowdPercent: votes >= PERCENT_MIN_VOTES ? Math.round(crowdShare * 100) : null,
      boldness: r.rating === 'hate' ? pLove : 1 - pLove
    })
  }
  takes.sort((a, b) => b.boldness - a.boldness || a.movieId - b.movieId)
  const level = hotTakeLevel(takes.length)
  return {
    count: takes.length,
    badge: level ? { key: level.key, name: level.name, emoji: level.emoji, count: takes.length } : null,
    takes: takes.slice(0, max).map(({ boldness, ...take }) => take)
  }
}
