// "Your taste in numbers" on the You page, worked out from a person's ratings.
import { canonicalGenres } from './genres.js'

// A single film they didn't like says little about a whole genre.
const MIN_DISLIKES = 2

function counts(values) {
  const map = new Map()
  for (const value of values) if (value) map.set(value, (map.get(value) || 0) + 1)
  return map
}

function top(values, n = 5) {
  return [...counts(values).entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }))
}

/**
 * Genres someone turns down more often than they like, the clearest first. The plain count of dislikes would only
 * name the genres they see most, which are usually also the ones they love.
 */
function leastLiked(likedGenres, dislikedGenres, lovedNames, n = 3) {
  const likes = counts(likedGenres)
  return [...counts(dislikedGenres).entries()]
    .map(([name, count]) => ({ name, count, lead: count - (likes.get(name) || 0) }))
    .filter((g) => g.count >= MIN_DISLIKES && g.lead > 0 && !lovedNames.has(g.name))
    .sort((a, b) => b.lead - a.lead || b.count - a.count)
    .slice(0, n)
    .map(({ name, count }) => ({ name, count }))
}

/** @param {{ rating: string, movies: { genres, origin_language, year }|null }[]} rows one person's ratings */
export function tasteNumbers(rows) {
  const liked = rows.filter((r) => r.rating === 'love')
  const disliked = rows.filter((r) => r.rating === 'hate')
  const soSo = rows.filter((r) => r.rating === 'meh').length
  const seen = liked.length + disliked.length + soSo
  const decade = (year) => (year ? `${Math.floor(year / 10) * 10}s` : null)
  const likedGenres = liked.flatMap((r) => canonicalGenres(r.movies?.genres))
  const topGenres = top(likedGenres)
  return {
    liked: liked.length,
    disliked: disliked.length,
    notSeen: rows.filter((r) => r.rating === 'skip').length,
    soSo,
    // Of the films they've seen: a so-so film is one of them.
    likeRate: liked.length + disliked.length ? Math.round((liked.length / seen) * 100) : null,
    topGenres,
    topLanguages: top(liked.map((r) => r.movies?.origin_language)),
    topDecades: top(liked.map((r) => decade(r.movies?.year)), 4),
    leastLikedGenres: leastLiked(likedGenres, disliked.flatMap((r) => canonicalGenres(r.movies?.genres)), new Set(topGenres.map((g) => g.name)))
  }
}
