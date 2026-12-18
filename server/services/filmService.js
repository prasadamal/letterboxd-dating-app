import { supabase } from '../supabaseClient.js'
import { selectAll, selectAllIn } from '../lib/paging.js'
import { CINEMA_COLLECTIONS, COLLECTIONS } from '../data/curatedFilmsMeta.js'
import fs from 'node:fs'
import { canonicalGenres, GENRE_ALIASES } from '../lib/genres.js'
import { filmPersonality } from '../lib/filmPersonality.js'
import { tasteDna } from '../lib/tasteDna.js'
import { getFilmPicksForUsers } from './topFilmsService.js'
import { languageGroup, posterUrl } from '../lib/films/filmFeatures.js'
import { filmOdds, informativeness } from '../lib/films/filmStats.js'
import { hotTakes } from '../lib/hotTakes.js'
import { buildPeopleIndex, matchGenre, matchLanguage, matchPeople, mergeResults, peopleFilms } from '../lib/filmSearch.js'
import { filmFacts } from '../data/filmFacts.js'
import { movieCatalog } from '../movieCatalog.js'
import { env } from '../config/env.js'
import { DEFAULT_USER_AGENT, fetchWikidataFilms, foldName } from '../lib/films/wikidataSearch.js'
import { createFilmLookup } from './filmLookupService.js'

const FILM_COLUMNS = 'id, title, year, genres, origin_language, tags, popularity, imdb_id'
const CHART_TTL_MS = 5 * 60_000
let chartCache = null
let orderCache = { source: null, lists: new Map() }

function publicFilm(movie) {
  return {
    id: movie.id,
    title: movie.title,
    year: movie.year,
    genres: canonicalGenres(movie.genres),
    origin_language: movie.origin_language,
    tags: movie.tags || [],
    poster_url: posterUrl(movie)
  }
}

async function myRatings(userId, movieIds) {
  if (!userId || !movieIds.length) return new Map()
  const rows = await selectAllIn(movieIds, (ids) =>
    supabase.from('user_ratings').select('movie_id, rating').eq('user_id', userId).in('movie_id', ids).order('movie_id')
  )
  return new Map(rows.map((row) => [row.movie_id, row.rating]))
}

// Fewer stored matches than this and the search also asks Wikidata (once per search, see filmLookupService).
export const REMOTE_LOOKUP_BELOW = 3
const SEARCH_POOL = 60

const filmLookup = createFilmLookup({
  enabled: env.WIKIDATA_LOOKUP !== 'off' && env.NODE_ENV !== 'test',
  fetchFilms: (key) => fetchWikidataFilms(key, { userAgent: env.WIKIDATA_USER_AGENT || DEFAULT_USER_AGENT }),
  importFilms: async (films) => {
    const { data, error } = await supabase.rpc('import_wikidata_films', { films })
    if (error) throw error
    return (data || []).map((row) => row.movie_id)
  },
  getLookup: async (term) => {
    const { data, error } = await supabase.from('movie_search_lookups').select('looked_up_at').eq('term', term).maybeSingle()
    if (error) throw error
    return data
  },
  saveLookup: async (term, found) => {
    const { error } = await supabase
      .from('movie_search_lookups')
      .upsert({ term, found, looked_up_at: new Date().toISOString() }, { onConflict: 'term' })
    if (error) throw error
  }
})

function escapeLike(term) {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`)
}

// A film imported from Wikidata and later added to the catalog exists twice; show the catalog copy.
function withoutImportedDuplicates(films) {
  const catalogKeys = new Set(films.filter((f) => f.source !== 'wikidata').map((f) => `${String(f.title).toLowerCase()}|${f.year}`))
  return films.filter((f) => f.source !== 'wikidata' || !catalogKeys.has(`${String(f.title).toLowerCase()}|${f.year}`))
}

// Exact name first, then names starting with the search, then anything containing it; ties by popularity.
export function rankSearchResults(films, query) {
  const term = String(query || '').normalize('NFC').toLowerCase().trim()
  const folded = foldName(term)
  const closeness = (film) => {
    const names = String(film.search_terms || film.title || '').toLowerCase().split(' | ')
    if (names.some((n) => n === term || n === folded)) return 0
    if (names.some((n) => n.startsWith(term) || n.startsWith(folded))) return 1
    return 2
  }
  return withoutImportedDuplicates(films)
    .map((film) => ({ film, rank: closeness(film) }))
    .sort((a, b) => a.rank - b.rank || (b.film.popularity || 0) - (a.film.popularity || 0) || (b.film.year || 0) - (a.film.year || 0))
    .map(({ film }) => film)
}

async function storedMatches(term) {
  const folded = foldName(term)
  const patterns = [...new Set([term, folded])].map((t) => `%${escapeLike(t)}%`)
  const results = await Promise.all(
    patterns.map((pattern) =>
      supabase
        .from('movies')
        .select(`${FILM_COLUMNS}, search_terms, source`)
        .ilike('search_terms', pattern)
        .order('popularity', { ascending: false })
        .limit(SEARCH_POOL)
    )
  )
  const byId = new Map()
  for (const { data, error } of results) {
    if (error) throw error
    for (const film of data || []) byId.set(film.id, film)
  }
  return [...byId.values()]
}

// Who made each film, and the catalog's languages and genres: built once, on the first search.
let searchIndex = null
function getSearchIndex() {
  if (searchIndex) return searchIndex
  let wikidataFilms = {}
  try {
    wikidataFilms = JSON.parse(fs.readFileSync(new URL('../data/wikidataFacts.json', import.meta.url), 'utf8')).films || {}
  } catch {
    wikidataFilms = {}
  }
  searchIndex = {
    people: buildPeopleIndex(wikidataFilms, filmFacts),
    languages: new Set(movieCatalog.map((film) => film.origin_language).filter(Boolean)),
    genres: new Set(movieCatalog.flatMap((film) => canonicalGenres(film.genres)))
  }
  return searchIndex
}

// Search for rating any film, logging it or picking favourites. By every name a film has (Drishyam and
// ദൃശ്യം find the same films), and also by director or actor ("Nolan", "Fahadh"), language ("Malayalam",
// or just "mal") or genre ("horror"). A film found through a person says why ("Directed by Christopher
// Nolan"). Stored films answer first; Wikidata only fills gaps in a title search.
export async function searchFilms(userId, query, limit = 20, { lookup = filmLookup } = {}) {
  const term = String(query || '').normalize('NFC').trim().slice(0, 60)
  if ([...term].length < 2) return []
  const index = getSearchIndex()
  const people = peopleFilms(matchPeople(term, index.people))
  const language = matchLanguage(term, index.languages)
  const genre = matchGenre(term, index.genres)
  const peopleTitles = [...new Set([...people.keys()].map((key) => key.slice(0, key.lastIndexOf('|'))))].slice(0, 80)
  const films = () => supabase.from('movies').select(FILM_COLUMNS)
  const none = Promise.resolve({ data: [], error: null })
  let [byTitle, byPeople, byGenre, byLanguage] = await Promise.all([
    storedMatches(term),
    peopleTitles.length ? films().in('title', peopleTitles).limit(200) : none,
    genre ? films().overlaps('genres', genreSpellings(genre)).order('popularity', { ascending: false }).limit(limit) : none,
    language ? films().eq('origin_language', language).order('popularity', { ascending: false }).limit(limit) : none
  ])
  for (const result of [byPeople, byGenre, byLanguage]) if (result.error) throw result.error
  // Only a search that names no person, language or genre asks Wikidata: "Nolan" or "horror" is already answered.
  const answeredOtherwise = people.size > 0 || language || genre
  if (byTitle.length < REMOTE_LOOKUP_BELOW && !answeredOtherwise && lookup) {
    const result = await lookup.lookup(term, userId)
    if (result.imported > 0) byTitle = await storedMatches(term)
  }
  const byPopularity = (a, b) => (b.popularity ?? 0) - (a.popularity ?? 0)
  const personRows = (byPeople.data || []).filter((m) => people.has(`${m.title}|${m.year}`)).sort(byPopularity)
  const merged = mergeResults(
    [
      rankSearchResults(byTitle, term).map((film) => ({ film, note: null })),
      personRows.map((film) => ({ film, note: people.get(`${film.title}|${film.year}`) })),
      (byGenre.data || []).map((film) => ({ film, note: null })),
      (byLanguage.data || []).map((film) => ({ film, note: null }))
    ],
    limit
  )
  const ratings = await myRatings(userId, merged.map(({ film }) => film.id))
  return merged.map(({ film, note }) => ({ ...publicFilm(film), ...(note ? { matchNote: note } : {}), myRating: ratings.get(film.id) || null }))
}

// Older database rows may still spell a genre the old way ("Science Fiction"): look for both.
function genreSpellings(genre) {
  return [genre, ...Object.entries(GENRE_ALIASES).filter(([, canonical]) => canonical === genre).map(([alias]) => alias)]
}

// People's chart score: share of likes among people who rated it, pulled toward 50% until enough
// people have voted (two imaginary votes each way), so one early like can't top the chart.
export function peopleScore(likes, dislikes) {
  return (likes + 2) / (likes + dislikes + 4)
}

async function loadChart() {
  if (chartCache && chartCache.expires > Date.now()) return chartCache.value
  const [films, stats] = await Promise.all([
    selectAll(() => supabase.from('movies').select(FILM_COLUMNS).order('id')),
    selectAll(() => supabase.from('movie_rating_stats').select('movie_id, likes, dislikes, not_seen, so_so').order('movie_id'))
  ])
  const byMovie = new Map(stats.map((row) => [row.movie_id, row]))
  const value = films.map((film) => {
    const s = byMovie.get(film.id) || { likes: 0, dislikes: 0, not_seen: 0, so_so: 0 }
    const votes = s.likes + s.dislikes
    return {
      ...publicFilm(film),
      popularity: film.popularity,
      likes: s.likes,
      dislikes: s.dislikes,
      notSeen: s.not_seen,
      soSo: s.so_so || 0,
      votes,
      likedPercent: votes ? Math.round((s.likes / votes) * 100) : null,
      score: peopleScore(s.likes, s.dislikes)
    }
  })
  chartCache = { value, expires: Date.now() + CHART_TTL_MS }
  return value
}

export function invalidateChart() {
  chartCache = null
}

// Community "best films": films people have voted on, ranked by peopleScore; films nobody has rated yet follow
// (most famous first) so a collection is always browsable.
export function rankChart(films) {
  const ranked = films.filter((f) => f.votes > 0).sort((a, b) => b.score - a.score || b.likes - a.likes || b.popularity - a.popularity)
  const unranked = films.filter((f) => f.votes === 0).sort((a, b) => b.popularity - a.popularity)
  return [
    ...ranked.map((f, i) => ({ ...f, rank: i + 1 })),
    ...unranked.map((f) => ({ ...f, rank: null }))
  ]
}

// Films this member has already answered (any rating, "haven't seen" included) or logged in the diary.
async function filmsAlreadySeenBy(userId) {
  if (!userId) return new Set()
  const [rated, logged] = await Promise.all([
    selectAll(() => supabase.from('user_ratings').select('movie_id').eq('user_id', userId).order('movie_id')),
    selectAll(() => supabase.from('diary_entries').select('movie_id').eq('user_id', userId).order('id'))
  ])
  return new Set([...rated, ...logged].map((row) => row.movie_id))
}

// One page of the chart. `offset` counts places in the whole chart, so pages stay put while the member
// rates; with `fresh`, films they already answered or logged are left out, and `nextOffset` is where the
// next page starts (null at the end).
export function chartPage(ranked, { offset = 0, limit = 50, skip = null } = {}) {
  const films = []
  let i = Math.max(0, offset)
  for (; i < ranked.length && films.length < limit; i++) {
    if (!skip || !skip.has(ranked[i].id)) films.push(ranked[i])
  }
  return { films, nextOffset: i < ranked.length ? i : null }
}

// The order Explore and the diary picker ask in: films a fan has probably seen and that split the people
// who have, so each answer says the most about someone's taste (and so about who they match). A film
// everyone loves tells little; one half love and half can't stand tells a lot. Before anyone has voted,
// the catalogue's priors (popularity, canon / divisive tags) decide. No cinema goes first: the list is
// spread across regions, so a run of films from the catalogue's biggest cinema never fills the screen
// (each film's value drops a little for every film from its region among the last REGION_WINDOW asked).
const REGION_WINDOW = 10
const REGION_DAMPING = 0.88
export function askOrder(films) {
  const value = (f) => {
    const odds = filmOdds({ popularity: f.popularity, language: f.origin_language, tags: f.tags }, { likes: f.likes, dislikes: f.dislikes, notSeen: f.notSeen, soSo: f.soSo })
    return informativeness(odds).opinion
  }
  const sorted = films
    .map((f) => ({ f, v: value(f), region: languageGroup(f.origin_language) }))
    .sort((a, b) => b.v - a.v || (b.f.popularity || 0) - (a.f.popularity || 0) || a.f.id - b.f.id)
  // Greedy spread: from the best few left, take the one with the highest value after damping. Looking
  // only a few ahead keeps the order close to value order (and fast on the whole catalogue).
  const out = []
  const recent = []
  const left = sorted.slice()
  while (left.length) {
    let best = 0
    let bestValue = -Infinity
    for (let i = 0; i < Math.min(left.length, 12); i += 1) {
      const seenHere = recent.filter((r) => r === left[i].region).length
      const v = left[i].v * REGION_DAMPING ** seenHere
      if (v > bestValue + 1e-12) {
        best = i
        bestValue = v
      }
    }
    const [next] = left.splice(best, 1)
    out.push(next.f)
    recent.push(next.region)
    if (recent.length > REGION_WINDOW) recent.shift()
  }
  return out.map((f) => ({ ...f, rank: null }))
}

// Ranked lists, kept with the chart cache so a member's pages keep their order while they scroll.
/** A collection is a curated tag, or a cinema (a region, by the film's language). */
export function inCollection(film, key) {
  const cinema = CINEMA_COLLECTIONS[key]
  return cinema ? languageGroup(film.origin_language) === cinema.region : (film.tags || []).includes(key)
}

function ordered(all, tag, fresh) {
  const key = `${fresh ? 'ask' : 'chart'}|${tag || ''}`
  const cache = (orderCache.source === all ? orderCache : (orderCache = { source: all, lists: new Map() })).lists
  if (!cache.has(key)) {
    const pool = tag ? all.filter((f) => inCollection(f, tag)) : all
    cache.set(key, fresh ? askOrder(pool) : rankChart(pool))
  }
  return cache.get(key)
}

export async function getTopFilms(userId, { tag, limit = 50, offset = 0, fresh = false } = {}) {
  const page = await getTopFilmsPage(userId, { tag, limit, offset, fresh })
  return page.films
}

export async function getTopFilmsPage(userId, { tag, limit = 50, offset = 0, fresh = false } = {}) {
  const all = await loadChart()
  const skip = fresh ? await filmsAlreadySeenBy(userId) : null
  const { films: list, nextOffset } = chartPage(ordered(all, tag, fresh), { offset, limit, skip })
  const ratings = await myRatings(userId, list.map((f) => f.id))
  return { films: list.map(({ score, popularity, ...film }) => ({ ...film, myRating: ratings.get(film.id) || null })), nextOffset }
}

export async function getCollections() {
  const all = await loadChart()
  return Object.entries(COLLECTIONS)
    .map(([key, name]) => ({ key, name, count: all.filter((f) => inCollection(f, key)).length }))
    .filter((c) => c.count > 0)
}

function topCounts(values, n = 5) {
  const counts = new Map()
  for (const value of values) if (value) counts.set(value, (counts.get(value) || 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }))
}

// Free taste stats (Letterboxd keeps these behind its paid tier), plus the film personality they add up to.
/** Every catalogue film with the community's answers, by id (cached with the chart). */
export async function chartFilmsById() {
  const all = await loadChart()
  if (chartFilmsById.source !== all) {
    chartFilmsById.source = all
    chartFilmsById.value = new Map(all.map((f) => [f.id, f]))
  }
  return chartFilmsById.value
}

export async function getTasteStats(userId) {
  const filmsById = chartFilmsById().catch(() => new Map())
  const rows = await selectAll(() =>
    supabase
      .from('user_ratings')
      .select('movie_id, rating, movies(title, genres, origin_language, year, popularity, tags)')
      .eq('user_id', userId)
      .order('movie_id')
  )
  const liked = rows.filter((r) => r.rating === 'love')
  const disliked = rows.filter((r) => r.rating === 'hate')
  const decade = (year) => (year ? `${Math.floor(year / 10) * 10}s` : null)
  return {
    liked: liked.length,
    disliked: disliked.length,
    notSeen: rows.filter((r) => r.rating === 'skip').length,
    soSo: rows.filter((r) => r.rating === 'meh').length,
    likeRate: liked.length + disliked.length ? Math.round((liked.length / (liked.length + disliked.length)) * 100) : null,
    topGenres: topCounts(liked.flatMap((r) => canonicalGenres(r.movies?.genres))),
    topLanguages: topCounts(liked.map((r) => r.movies?.origin_language)),
    topDecades: topCounts(liked.map((r) => decade(r.movies?.year)), 4),
    leastLikedGenres: topCounts(disliked.flatMap((r) => canonicalGenres(r.movies?.genres)), 3),
    personality: filmPersonality(rows.filter((r) => r.movies).map((r) => ({ rating: r.rating, ...r.movies }))),
    hotTakes: hotTakes(rows.map((r) => ({ movieId: r.movie_id, rating: r.rating })), await filmsById),
    dna: tasteDna(
      rows.filter((r) => r.movies).map((r) => ({ rating: r.rating, ...r.movies })),
      (await getFilmPicksForUsers([userId]).catch(() => new Map())).get(userId) || {}
    )
  }
}
