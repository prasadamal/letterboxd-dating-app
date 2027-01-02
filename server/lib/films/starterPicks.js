// Films to choose the top four from at sign-up: a random spread of well-known films from every part of
// the world, different for each person and each shuffle, so nobody's first screen says "this app is for
// one cinema" or "this app is for cinephiles". Two passes:
//  1. Every kind of film fan first (FAN_LANES): a superhero or franchise fan, a big-director fan, a fan of
//     an Indian star's mass entertainers, an Indian drama fan, an animation or anime fan, a horror fan, a
//     romance or comedy fan, a Korean / East Asian cinema fan, a world-cinema fan, a classics fan and an
//     action fan each find a film of theirs among the first ones shown, in random order.
//  2. The rest by region: each region gets a fixed number of places (English-language films the most,
//     because they travel furthest; then South Asia, East Asia, Europe, Latin America, the Middle East and
//     Africa and Southeast Asia), counting the films from pass 1, filled at random from that region's
//     better-known films.
// No director, franchise or lead star twice, South Asian places spread over its cinemas. Searching finds
// anything else.
import { films2026, leadFilm } from '../../data/catalog2026.js'
import { movieCatalog } from '../../movieCatalog.js'
import { enrichFilm, posterUrl } from './filmFeatures.js'
import { asEdited, isHidden } from './filmEdits.js'
import { seededRandom } from './dailyPicker.js'
import { seriesPlaces } from '../../config/deckMix.js'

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

const AUTEURS = new Set([
  'Christopher Nolan', 'Quentin Tarantino', 'Martin Scorsese', 'Steven Spielberg', 'Stanley Kubrick', 'Denis Villeneuve',
  'David Fincher', 'Wes Anderson', 'Paul Thomas Anderson', 'Alfred Hitchcock', 'Francis Ford Coppola', 'James Cameron',
  'Ridley Scott', 'Greta Gerwig', 'Jordan Peele', 'Guillermo del Toro', 'Alfonso Cuarón', 'Coen brothers', 'Joel Coen'
])
const isGenre = (f, genre) => f.primaryGenre === genre || f.genres.includes(genre)
const WORLD = new Set(['Europe', 'Latin America & Iberia', 'Middle East & Africa'])

/** One lane per kind of film fan; each gets a film among the first ones shown. Exported for the test. */
export const FAN_LANES = {
  franchise: (f) => Boolean(f.family) && f.blockbuster && !isGenre(f, 'Animation'),
  auteur: (f) => Boolean(f.director && AUTEURS.has(f.director)),
  starMass: (f) => f.group === 'South Asia' && f.blockbuster,
  indianDrama: (f) => f.group === 'South Asia' && !f.blockbuster && !isGenre(f, 'Action'),
  animation: (f) => isGenre(f, 'Animation'),
  horror: (f) => isGenre(f, 'Horror'),
  romcom: (f) => (isGenre(f, 'Romance') || f.primaryGenre === 'Comedy') && !isGenre(f, 'Animation'),
  eastAsia: (f) => f.group === 'East Asia' && !isGenre(f, 'Animation'),
  world: (f) => WORLD.has(f.group),
  classic: (f) => (f.year || 2000) < 1980,
  action: (f) => f.group === 'English' && !f.family && ['Action', 'Thriller', 'Crime', 'Sci-Fi'].includes(f.primaryGenre)
}
const LANE_DEPTH = 30

let enriched = null
const catalog = () => (enriched ??= movieCatalog.filter((f) => f.in_deck !== false).map((f) => ({ row: f, f: enrichFilm(f) })))

// These rows come from our files: what the owner changed since (title, poster…) goes over them here.
const asPick = ({ row: filed, f }) => {
  const row = asEdited(filed)
  return {
    id: row.id,
    title: row.title,
    year: row.year,
    genres: row === filed ? f.genres : row.genres,
    origin_language: row === filed ? f.language : row.origin_language,
    poster_url: posterUrl(row),
    director: row === filed ? f.director : enrichFilm(row).director,
    family: f.family
  }
}
const shown = ({ row }) => !isHidden(row)

/** Starter films for one person: an array of { id, title, year, genres, origin_language, poster_url, director, family }. */
export function starterPicks(seed, { count = STARTER_COUNT, films = catalog() } = {}) {
  const rng = seededRandom(`starter:${seed}`)
  const used = { director: new Set(), family: new Set(), star: new Set(), language: new Map() }
  const fits = ({ row, f }) =>
    shown({ row }) &&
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
  const shuffled = (pool) =>
    pool
      .map((entry) => ({ entry, r: rng() }))
      .sort((a, b) => a.r - b.r)
      .map(({ entry }) => entry)
  const byPopularity = (a, b) => b.f.popularity - a.f.popularity || a.f.id - b.f.id

  // Pass 1: a film for every kind of fan, lanes in random order.
  const first = []
  const picked = new Set()
  for (const lane of shuffled(Object.keys(FAN_LANES))) {
    const test = FAN_LANES[lane]
    const pool = shuffled(films.filter(({ f }) => test(f)).sort(byPopularity).slice(0, LANE_DEPTH))
    const entry = pool.find((e) => !picked.has(e.f.id) && fits(e))
    if (!entry) continue
    take(entry)
    picked.add(entry.f.id)
    first.push(entry)
  }

  // Pass 2: the other places by region, counting pass 1.
  const chosen = []
  for (const [region, regionPlaces] of Object.entries(PLACES)) {
    const places = regionPlaces - first.filter(({ f }) => f.group === region).length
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
      if (picked.has(entry.f.id) || !fits(entry)) continue
      take(entry)
      chosen.push(entry)
      n += 1
    }
  }
  // The every-fan films first (already in random order), then the rest shuffled, so no region sits on top.
  return [...first, ...shuffled(chosen)]
    .slice(0, count)
    .map(asPick)
}

/** The languages people can choose from at sign-up (mobile/lib/filmTaste.ts). "World" is every other language. */
export const TASTE_LANGUAGES = ['Hindi', 'English', 'Malayalam', 'Tamil', 'Telugu', 'Kannada', 'Bengali', 'Marathi', 'Korean', 'Japanese', 'World']
export const TASTE_GENRES = ['Action', 'Comedy', 'Romance', 'Drama', 'Thriller', 'Horror', 'Sci-Fi', 'Crime', 'Animation']

let everything = null
const wholeCatalog = () => (everything ??= movieCatalog.map((row) => ({ row, f: enrichFilm(row) })))
const languageOf = (f) => (TASTE_LANGUAGES.includes(f.language) ? f.language : 'World')

/**
 * The best-known films in the languages and genres someone chose at sign-up, `count` at a time (`page` 0, 1, 2…, then
 * from the start again). An empty list means all of them. Chosen languages take turns, or regions when every language
 * is in, so the first ten have something from each; one film per franchise comes before its sequels. When a language
 * has few films of a genre, its other films follow, so the list never runs dry.
 */
export function tastePicks({ languages = [], genres = [], page = 0 } = {}, { count = STARTER_COUNT, films = wholeCatalog() } = {}) {
  const spoken = films.filter(({ row, f }) => shown({ row }) && !f.duplicateOf && (!languages.length || languages.includes(languageOf(f))))
  const fits = ({ f }) => !genres.length || genres.some((genre) => isGenre(f, genre))
  const wellKnown = ({ row }) => row.in_deck !== false
  const inTurns = (pool) => {
    const seen = new Set()
    const first = []
    const sequels = []
    for (const entry of [...pool].sort((a, b) => b.f.popularity - a.f.popularity || a.f.id - b.f.id)) {
      if (entry.f.family && seen.has(entry.f.family)) sequels.push(entry)
      else first.push(entry)
      if (entry.f.family) seen.add(entry.f.family)
    }
    const queues = new Map()
    for (const entry of [...first, ...sequels]) {
      const key = languages.length ? languageOf(entry.f) : entry.f.group
      queues.set(key, [...(queues.get(key) || []), entry])
    }
    const out = []
    for (let i = 0; out.length < pool.length; i += 1) for (const queue of queues.values()) if (queue[i]) out.push(queue[i])
    return out
  }
  const ranked = [
    ...inTurns(spoken.filter((e) => fits(e) && wellKnown(e))),
    ...inTurns(spoken.filter((e) => fits(e) && !wellKnown(e))),
    ...inTurns(spoken.filter((e) => !fits(e) && wellKnown(e)))
  ]
  const pages = Math.max(1, Math.ceil(ranked.length / count))
  const start = (page % pages) * count
  return ranked.slice(start, start + count).map(asPick)
}

export const EDITORIAL_COUNT = 15
/** Of these, how many are films of the year just gone: what people talk about now, and the mix above never has them. */
export const NEW_PLACES = 3
let newest = null
const newFilms = () => (newest ??= films2026.map((row) => ({ row, f: enrichFilm(row) })))
/** The new films together with the ones people added themselves (services/yearListService.js). */
export const newFilmsWith = (added) => [...newFilms(), ...added.map((row) => ({ row, f: enrichFilm(row) }))]
const isSeries = (row) => Boolean(row.kind) && row.kind !== 'film'

/**
 * Explore's editorial picks: 15 films (and series, as far as the catalogue has them; see config/deckMix.js)
 * the member hasn't answered, as a global mix of every kind of fan's films, modern and classic, with a new film
 * first and two more further down (NEW_PLACES) as long as there are some they haven't answered. A new mix for each
 * shuffle; the same member and shuffle always give the same picks. The new films stand in one order per member, the film
 * people talk about now (leadFilm) in front, and each shuffle takes the next three: Explore opens with that film, and a
 * few shuffles show them all.
 */
export function editorialPicks(member, answered = new Set(), { shuffle = 0, count = EDITORIAL_COUNT, films = catalog(), fresh = newFilms() } = {}) {
  const seed = `${member}:${shuffle}`
  const open = films.filter(({ row }) => !answered.has(row.id))
  const rng = seededRandom(`editorial-new:${member}`)
  const line = fresh
    .map((entry) => ({ entry, r: entry.row.id === leadFilm ? -1 : rng() }))
    .filter(({ entry }) => shown(entry) && !answered.has(entry.row.id))
    .sort((a, b) => a.r - b.r)
    .map(({ entry }) => asPick(entry))
  const from = line.length ? (shuffle * NEW_PLACES) % line.length : 0
  const news = [...line.slice(from), ...line.slice(0, from)].slice(0, Math.min(NEW_PLACES, count))
  const series = open.filter(({ row }) => isSeries(row))
  const wantSeries = seriesPlaces(count, series.length)
  const seriesPicks = wantSeries ? starterPicks(`editorial-series:${seed}`, { count: wantSeries, films: series }) : []
  const filmPicks = starterPicks(`editorial:${seed}`, { count: count - seriesPicks.length - news.length, films: open.filter(({ row }) => !isSeries(row)) })
  // Series spread through the list rather than bunched at the end.
  const out = []
  const step = seriesPicks.length ? Math.max(1, Math.floor(count / seriesPicks.length)) : 0
  let s = 0
  for (const film of filmPicks) {
    if (step && out.length % step === step - 1 && s < seriesPicks.length) out.push(seriesPicks[s++])
    out.push(film)
  }
  while (s < seriesPicks.length) out.push(seriesPicks[s++])
  news.forEach((film, i) => out.splice(i * Math.ceil(count / NEW_PLACES), 0, film))
  return out.slice(0, count)
}
