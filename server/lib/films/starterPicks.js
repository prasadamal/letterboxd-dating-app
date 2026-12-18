// Films to choose the top four from at sign-up: a random spread of well-known films from every part of
// the world, different for each person and each shuffle, so nobody's first screen says "this app is for
// one cinema". Each region gets a fixed number of places (English-language films the most, because they
// travel furthest; then South Asia, East Asia, Europe, Latin America, the Middle East and Africa and
// Southeast Asia), filled at random from that region's better-known films, with no director, franchise
// or lead star twice and South Asian places spread over its cinemas. Searching finds anything else.
import { movieCatalog } from '../../movieCatalog.js'
import { enrichFilm, posterUrl } from './filmFeatures.js'
import { seededRandom } from './dailyPicker.js'

export const STARTER_COUNT = 30
const PLACES = {
  English: 11,
  'South Asia': 8,
  'East Asia': 5,
  Europe: 3,
  'Latin America & Iberia': 1,
  'Middle East & Africa': 1,
  'Southeast Asia': 1
}
// Per region, how deep into the most popular films to draw from.
const POOL_DEPTH = { English: 70, 'South Asia': 60, 'East Asia': 25, Europe: 20 }

let enriched = null
const catalog = () => (enriched ??= movieCatalog.filter((f) => f.in_deck !== false).map((f) => ({ row: f, f: enrichFilm(f) })))

/** Starter films for one person: an array of { id, title, year, genres, origin_language, poster_url, director, family }. */
export function starterPicks(seed, { count = STARTER_COUNT, films = catalog() } = {}) {
  const rng = seededRandom(`starter:${seed}`)
  const used = { director: new Set(), family: new Set(), star: new Set(), language: new Map() }
  const fits = ({ f }) =>
    !f.duplicateOf &&
    !(f.director && used.director.has(f.director)) &&
    !(f.family && used.family.has(f.family)) &&
    !(f.stars[0] && used.star.has(f.stars[0])) &&
    // South Asia has many cinemas: at most two places for any one of them.
    !(f.group === 'South Asia' && (used.language.get(f.language) || 0) >= 2)
  const take = ({ f }) => {
    if (f.director) used.director.add(f.director)
    if (f.family) used.family.add(f.family)
    if (f.stars[0]) used.star.add(f.stars[0])
    used.language.set(f.language, (used.language.get(f.language) || 0) + 1)
  }
  const chosen = []
  for (const [region, places] of Object.entries(PLACES)) {
    const pool = films
      .filter(({ f }) => f.group === region)
      .sort((a, b) => b.f.popularity - a.f.popularity || a.f.id - b.f.id)
      .slice(0, POOL_DEPTH[region] || 12)
      .map((entry) => ({ entry, r: rng() }))
      .sort((a, b) => a.r - b.r)
      .map(({ entry }) => entry)
    let n = 0
    for (const entry of pool) {
      if (n >= places) break
      if (!fits(entry)) continue
      take(entry)
      chosen.push(entry)
      n += 1
    }
  }
  // Shuffle the whole grid, so no region sits on top.
  return chosen
    .map((entry) => ({ entry, r: rng() }))
    .sort((a, b) => a.r - b.r)
    .slice(0, count)
    .map(({ entry: { row, f } }) => ({
      id: row.id,
      title: row.title,
      year: row.year,
      genres: f.genres,
      origin_language: f.language,
      poster_url: posterUrl(row),
      director: f.director,
      family: f.family
    }))
}
