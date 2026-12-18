// A member's taste profile in plain words, built the same way matching sees them (lib/tasteMatch.js):
// what their taste is anchored on (a director, a franchise, a star, a cinema), how wide it ranges, whether
// it runs to big-screen entertainers or art-house, which eras it lives in, what they can't stand and what they don't watch. It works
// for any kind of fan, with no cinema treated as the home one:
//   a Marvel fan who never watches subtitled films → anchored on Marvel, focused, big-screen entertainers, rarely
//     watches Korean/French/Tamil cinema
//   a Nolan fan → anchored on Christopher Nolan
//   a Tamil star-film fan → anchored on Rajinikanth (or Vijay…) and Tamil cinema
//   a world-cinema fan → many cinemas, explorer, art-house
import { enrichFilm } from './films/filmFeatures.js'

const PICK_WEIGHT = 1.5
const MIN_ANCHOR = 2 // films (picks count 1.5) before something is an anchor
const MAX_ANCHORS = 5
const MIN_UNWATCHED = 3 // "haven't seen" answers for a cinema, with no likes, before we say you rarely watch it

const KIND_ORDER = { family: 0, director: 1, star: 2, language: 3 }

function addTo(map, key, weight) {
  if (key) map.set(key, (map.get(key) || 0) + weight)
}

/**
 * @param {Array} rated  [{ rating: 'love'|'hate'|'skip'|'meh', title, year, genres, origin_language, popularity, tags }]
 * @param {{ loved?: Array, hated?: Array }} picks  catalog rows of the member's picks
 */
export function tasteDna(rated = [], picks = {}) {
  const rich = (row) => enrichFilm(row)
  const loved = (picks.loved || []).map(rich)
  const hated = (picks.hated || []).map(rich)
  // A pick that was also rated counts once, as a pick.
  const pickIds = new Set([...loved, ...hated].map((f) => f.id))
  const notPicked = (r) => !pickIds.has(r.id)
  const liked = rated.filter((r) => r.rating === 'love' && notPicked(r)).map(rich)
  const disliked = rated.filter((r) => r.rating === 'hate' && notPicked(r)).map(rich)
  const skipped = rated.filter((r) => r.rating === 'skip').map(rich)

  // Anchors: what the liked films and loved picks keep coming back to.
  const counts = { family: new Map(), director: new Map(), star: new Map(), language: new Map() }
  for (const [films, weight] of [[liked, 1], [loved, PICK_WEIGHT]]) {
    for (const f of films) {
      addTo(counts.family, f.family, weight)
      addTo(counts.director, f.director, weight)
      addTo(counts.star, f.stars?.[0], weight) // the lead only: a second-billed actor isn't why you watched
      if (f.language !== 'English') addTo(counts.language, f.language, weight)
    }
  }
  const anchors = Object.entries(counts)
    .flatMap(([kind, map]) => [...map].filter(([, n]) => n >= MIN_ANCHOR).map(([name, n]) => ({ kind, name, count: Math.round(n * 10) / 10 })))
    .sort((a, b) => b.count - a.count || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name))
    .slice(0, MAX_ANCHORS)

  // Range: how many cinemas (languages) and regions the liked films cover, and how much the biggest one takes.
  const all = [...liked, ...loved]
  const languages = new Map()
  for (const f of all) addTo(languages, f.language, 1)
  const regions = new Set(all.map((f) => f.group))
  const biggest = all.length ? Math.max(...languages.values()) / all.length : 0
  const range = !all.length
    ? null
    : {
        label: languages.size >= 4 && biggest <= 0.5 ? 'Explorer' : biggest >= 0.75 ? 'Focused' : 'Mixed',
        cinemas: languages.size,
        regions: regions.size,
        main: [...languages].sort((a, b) => b[1] - a[1])[0]?.[0] || null
      }

  // Style: big-screen entertainers (blockbusters, action, comedy, fantasy, a marquee star's mass film,
  // in any language) or quiet, art-house cinema. Not worldwide fame: a Tamil star's hit and a Marvel film
  // are both big-screen entertainers.
  const ENTERTAINING = new Set(['Action', 'Adventure', 'Comedy', 'Sci-Fi', 'Fantasy', 'Animation', 'Musical'])
  const entertainers = all.filter((f) => f.blockbuster || ENTERTAINING.has(f.primaryGenre)).length
  const arty = all.filter((f) => f.arthouse).length
  const style = !all.length
    ? null
    : {
        entertainersPercent: Math.round((entertainers / all.length) * 100),
        label: entertainers / all.length >= 0.6 ? 'Big-screen entertainers' : arty / all.length >= 0.3 ? 'Art-house and slow cinema' : 'A bit of both'
      }

  // Can't stand: franchises, directors and genres behind the dislikes and the hated picks.
  const against = new Map()
  for (const [films, weight] of [[disliked, 1], [hated, PICK_WEIGHT]]) {
    for (const f of films) {
      addTo(against, f.family, weight)
      addTo(against, f.director, weight)
      addTo(against, f.primaryGenre ? `${f.primaryGenre} films` : null, weight * 0.5)
    }
  }
  const likedKeys = new Set(all.flatMap((f) => [f.family, f.director, f.primaryGenre ? `${f.primaryGenre} films` : null]).filter(Boolean))
  const cantStand = [...against]
    .filter(([name, n]) => n >= 1.5 && !likedKeys.has(name))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name)

  // Rarely watches: cinemas with several "haven't seen" answers and nothing liked.
  const unseen = new Map()
  for (const f of skipped) addTo(unseen, f.language === 'English' ? 'English-language' : f.language, 1)
  const watched = new Set(all.map((f) => (f.language === 'English' ? 'English-language' : f.language)))
  const rarelyWatches = [...unseen]
    .filter(([name, n]) => n >= MIN_UNWATCHED && !watched.has(name))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => (name === 'English-language' ? 'English-language films' : `${name} cinema`))

  const decades = new Map()
  for (const f of all) addTo(decades, `${f.decade}s`, 1)
  const eras = [...decades].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([name]) => name)

  return { anchors, range, style, eras, cantStand, rarelyWatches, rated: liked.length + disliked.length + loved.length + hated.length }
}
