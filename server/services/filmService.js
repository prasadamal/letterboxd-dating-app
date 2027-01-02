import { supabase } from '../supabaseClient.js'
import { selectAll, selectAllIn } from '../lib/paging.js'
import { CINEMA_COLLECTIONS, COLLECTIONS } from '../data/curatedFilmsMeta.js'
import { canonicalGenres, GENRE_ALIASES } from '../lib/genres.js'
import { filmFavourites, filmPersonality } from '../lib/filmPersonality.js'
import { filmLevel, openFavourites, seenCount } from '../lib/filmLevel.js'
import { languageGroup, posterUrl } from '../lib/films/filmFeatures.js'
import { editedIds, isHidden } from '../lib/films/filmEdits.js'
import { filmOdds, informativeness } from '../lib/films/filmStats.js'
import { hotTakes } from '../lib/hotTakes.js'
import { tasteNumbers } from '../lib/tasteNumbers.js'
import { buildPeopleIndex, matchComing, matchGenre, matchLanguage, matchPeople, mergeResults, peopleFilms } from '../lib/filmSearch.js'
import { films2026, LIST_YEAR } from '../data/catalog2026.js'
import { upcomingFilms } from '../data/upcomingFilms.js'
import { everyFilm, movieCatalog } from '../movieCatalog.js'
import { env } from '../config/env.js'
import { DEFAULT_USER_AGENT, fetchWikidataFilms } from '../lib/films/wikidataSearch.js'
import { lastDayOf, latestYear } from '../lib/films/releaseDate.js'
import { indexNames, matchTier, plainName, prepareQuery, TIER } from '../lib/films/titleMatch.js'
import { comingFilms, rememberReleaseDates } from './comingService.js'
import { allCredits, creditsOf, shownCredits } from './creditsService.js'
import { createFilmIndex } from './filmIndexService.js'
import { createFilmLookup } from './filmLookupService.js'
import { runInBackground } from '../lib/host.js'
import { answersWithin } from '../lib/answersWithin.js'
import { filmRowsById, getFilmCatalogue } from './filmCatalogueService.js'
import { getAnswers } from './answersService.js'
import { closestStamp } from '../lib/filmStamps.js'
import { stampPrefsOf, stampsFor } from './stampService.js'

let chartCache = { catalogue: null, films: null }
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
// How long an answer waits for Wikidata: not at all when a stored film matches, a moment when all we have is a
// guess at a typo, longer when we have nothing. Wikidata goes on in the background either way.
export const LOOKUP_WAIT_MS = { guess: 1500, nothing: 3500 }
// A member has stopped typing once this long passes without another letter (the apps wait 300 ms themselves).
const SETTLE_MS = 500
/** "upcoming" shows more at once than a search for a title: people read it as a list. */
const COMING_LIMIT = 80

/**
 * Every film with all its names. The rows come from the list everything else shares (filmCatalogueService), so
 * they aren't read twice. Only films linked to Wikidata have more names than their title; those are read here with
 * every other imported film, and one imported since the shared list was read is looked up on its own.
 */
async function filmsWithNames() {
  const readNames = (wanted) => selectAll(() => wanted(supabase.from('movies').select('id, search_terms, source')).order('id'))
  const [linked, imdbs, catalogue] = await Promise.all([
    readNames((rows) => rows.not('wikidata_id', 'is', null)),
    readNames((rows) => rows.in('source', ['imdb', 'owner'])),
    getFilmCatalogue()
  ])
  // Given another name in the admin app: found by the old one and the new one.
  const renamed = editedIds().length ? await selectAllIn(editedIds(), (ids) => supabase.from('movies').select('id, search_terms, source').in('id', ids).order('id')) : []
  const named = [...linked, ...imdbs, ...renamed]
  const newer = await filmRowsById(named.map((row) => row.id).filter((id) => !catalogue.byId.has(id)))
  const names = new Map(named.map((row) => [row.id, row]))
  return [...catalogue.films, ...[...newer.values()].filter((film) => !isHidden(film))].map((film) => {
    const more = names.get(film.id)
    return more ? { ...film, search_terms: more.search_terms, source: more.source } : film
  })
}

export const filmIndex = createFilmIndex({ loadFilms: filmsWithNames })

/**
 * Films from two places outside are stored one after the other: the second then finds the first one's row instead of
 * adding the same film again.
 */
let storing = Promise.resolve()
export function inTurn(store) {
  const mine = storing.then(store)
  storing = mine.then(() => null, () => null)
  return mine
}

/** Marks festival films of the year before as films of the game's year. Only the game needs it; all else goes on without. */
export async function markPremieredEarly(ids) {
  if (!ids.length) return
  const marks = ids.map((id) => ({ year: LIST_YEAR, movie_id: id, times: 0 }))
  await supabase.from('year_list_films').upsert(marks, { onConflict: 'year,movie_id', ignoreDuplicates: true }).then(() => null, () => null)
}

/** Searches already sent outside, and what came of them (movie_search_lookups). */
export const lookupMemory = {
  get: async (term) => {
    const { data, error } = await supabase.from('movie_search_lookups').select('looked_up_at, found').eq('term', term).maybeSingle()
    if (error) throw error
    return data
  },
  put: async (term, found) => {
    const { error } = await supabase
      .from('movie_search_lookups')
      .upsert({ term, found, looked_up_at: new Date().toISOString() }, { onConflict: 'term' })
    if (error) throw error
  }
}

/**
 * Films shown at a festival the year before and in cinemas in the year of the game "My top 10 of 2026": they count as
 * films of that year there (yearListService), though Wikidata's first date, and so our row, says the year before. A
 * re-release of an old film does not.
 */
export const premieredEarly = (films, year = LIST_YEAR) => films.filter((film) => film.year === year - 1 && film.years?.includes(year))

export const filmLookup = createFilmLookup({
  enabled: env.WIKIDATA_LOOKUP !== 'off' && env.NODE_ENV !== 'test',
  settleMs: SETTLE_MS,
  fetchFilms: (key, { film } = {}) =>
    fetchWikidataFilms(key, { userAgent: env.WIKIDATA_USER_AGENT || DEFAULT_USER_AGENT, ...(film ? { wanted: film.title } : {}) }).then((found) =>
      film ? sameFilm(found, film) : found
    ),
  importFilms: async (films, { film } = {}) => {
    const { data, error } = await inTurn(() => supabase.rpc('import_wikidata_films', { films: asStored(films) }))
    if (error) throw error
    const early = new Set(premieredEarly(films).map((found) => found.wikidata_id))
    await markPremieredEarly((data || []).filter((row) => early.has(row.qid)).map((row) => row.movie_id))
    const released = new Map(films.map((found) => [found.wikidata_id, found]))
    await rememberReleaseDates((data || []).map((row) => ({ ...released.get(row.qid), id: row.movie_id }))).catch(() => null)
    // A film someone is looking for has to show now; an id for a film we have can wait for the next refresh.
    if (!film) await filmIndex.refresh().catch(() => null)
    return (data || []).map((row) => row.movie_id)
  },
  getLookup: lookupMemory.get,
  saveLookup: lookupMemory.put
})

const sameName = (a, b) => plainName(a) === plainName(b)
const sameLanguage = (a, b) => !a || !b || a === b
/** One film under two rows: the same name and language, released within a year (festival, then cinemas). */
export const isSameFilm = (a, b) => sameName(a.title, b.title) && sameLanguage(a.origin_language, b.origin_language) && Math.abs((a.year || 0) - (b.year || 0)) <= 1

/**
 * The one film among Wikidata's answers that is this catalog film, under the catalog's own title and year, so
 * storing it links the two (import_wikidata_films) instead of adding a second row. Empty when it isn't there.
 */
export function sameFilm(found, film) {
  const byYear = (f) => Math.abs((f.year || 0) - (film.year || 0))
  const match = found
    .filter((f) => sameLanguage(f.origin_language, film.origin_language) && byYear(f) <= 1)
    .filter((f) => f.search_terms.split(' | ').some((name) => sameName(name, film.title)))
    .sort((a, b) => byYear(a) - byYear(b) || b.popularity - a.popularity)[0]
  return match ? [{ ...match, title: film.title, year: film.year }] : []
}

/**
 * The new films of the year (ids) that the database doesn't have yet: the Supabase function can be updated minutes
 * before the server on Render adds them (seedMoviesIfEmpty), and rating one then would fail. All of them if it can't tell.
 */
export async function filmsNotStoredYet() {
  const ids = films2026.map((film) => film.id)
  const stored = await filmRowsById(ids).catch(() => new Map())
  return ids.filter((id) => !stored.has(id))
}

/**
 * Wikidata's films, with the ones we have under another name ("Ramayana: Rise of a Legend" is our "Ramayana: Part 1")
 * under our title and year: import_wikidata_films then links the two instead of storing the film a second time. Most of
 * the films that aren't out yet have no IMDb id with us: those are known by any of their names and about their year.
 */
export function asStored(films, catalog = everyFilm) {
  const ours = new Map(catalog.filter((f) => f.imdb_id).map((f) => [f.imdb_id, f]))
  return films.map((film) => {
    const known = (film.imdb_id && ours.get(film.imdb_id)) || upcomingFilms.find((mine) => sameFilm([film], mine).length)
    return known ? { ...film, title: known.title, year: known.year } : film
  })
}

/**
 * Films added to the catalog by hand have no IMDb id, so no poster. Asks Wikidata for one film; what it finds
 * (id, every name in every script) is kept. Once per film and refresh period, like any lookup.
 */
export function linkFilm(film, { lookup = filmLookup } = {}) {
  return lookup.lookup(`${film.title} ${film.year}`, 'catalog', { immediately: true, film })
}

// Where a row came from, the one to show first: our catalog, IMDb's data (imported ids, no Wikidata id), Wikidata.
const origin = (film) => (film.source === 'wikidata' ? 2 : film.id >= 1_000_000 ? 1 : 0)
/** A film imported from elsewhere and later added to the catalog exists twice; show the catalog copy. */
export function withoutDuplicates(films) {
  return films.filter((f) => !origin(f) || !films.some((other) => origin(other) < origin(f) && isSameFilm(other, f)))
}

// Exact name first, then names starting with the search, then anything containing it, then other spellings;
// ties by popularity.
export function rankSearchResults(films, query) {
  const q = prepareQuery(query)
  return withoutDuplicates(films)
    .map((film) => ({ film, rank: matchTier(indexNames(film), q) ?? TIER.TYPO + 1 }))
    .sort((a, b) => a.rank - b.rank || (b.film.popularity || 0) - (a.film.popularity || 0) || (b.film.year || 0) - (a.film.year || 0))
    .map(({ film }) => film)
}

const catalogLanguages = new Set(movieCatalog.map((film) => film.origin_language).filter(Boolean))
const catalogGenreNames = new Set(movieCatalog.flatMap((film) => canonicalGenres(film.genres)))

// Who made each film, by name: built again when the films or their credits were read again.
let peopleIndex = { stored: null, credits: null, people: null }
function getPeople(stored, credits) {
  if (peopleIndex.stored !== stored || peopleIndex.credits !== credits) {
    const facts = stored.map(({ film }) => {
      const { directors, actors, music } = creditsOf(film, credits)
      return [film.id, { directors, cast: actors, music }]
    })
    peopleIndex = { stored, credits, people: buildPeopleIndex(Object.fromEntries(facts)) }
  }
  return peopleIndex.people
}

// Search for rating any film, logging it or picking favourites. By every name a film has (Drishyam and
// ദൃശ്യം find the same films) in any common spelling (Hindustan, Hindostan), and also by director or actor
// ("Nolan", "Fahadh"), language ("Malayalam", or just "mal") or genre ("horror"). A film found through a person
// says why ("Directed by Christopher Nolan"). Stored films answer at once; Wikidata only fills gaps in a title
// search, in the background unless nothing stored matches. `more` says it is still looking: ask again shortly.
export async function searchFilmsNow(userId, query, limit = 20, { lookup = filmLookup, wait = LOOKUP_WAIT_MS } = {}) {
  const term = String(query || '').normalize('NFC').trim().slice(0, 60)
  if ([...term].length < 2) return { films: [], more: false }
  lookup?.typed?.(userId, term)
  const [coming, credits, known] = await Promise.all([comingFilms(), allCredits(), filmIndex.all()])
  const people = peopleFilms(matchPeople(term, getPeople(known, credits)))
  const language = matchLanguage(term, catalogLanguages)
  const genre = matchGenre(term, catalogGenreNames)
  const asComing = matchComing(term, catalogLanguages, latestYear())
  let byTitle = await filmIndex.match(term)
  let more = false
  // A language, a genre or what is still to come is an answer in itself. A person's name can be a film too ("Guru", "Vikram"), so that
  // one is asked, without making anyone wait.
  const sure = byTitle.filter((hit) => hit.tier < TIER.TYPO).length
  if (sure < REMOTE_LOOKUP_BELOW && !language && !genre && !asComing && lookup && !lookup.knows?.(term)) {
    const asked = Promise.resolve(lookup.lookup(term, userId))
      .then(async (result) => {
        // Another copy of the server got the films after this one read its list.
        if (result.status === 'cached' && result.found > 0 && filmIndex.readAt() < result.lookedUpAt + 5000) await filmIndex.refresh()
        return result
      })
      .catch(() => ({ status: 'unavailable', imported: 0 }))
    // It goes on after the answer has gone out.
    runInBackground(asked)
    if (sure || people.size) {
      more = true
    } else {
      const result = await answersWithin(asked, byTitle.length ? wait.guess : wait.nothing)
      more = !result
      if (result) byTitle = await filmIndex.match(term)
    }
  }
  const stored = await filmIndex.all()
  const byPopularity = (a, b) => (b.popularity ?? 0) - (a.popularity ?? 0)
  const where = (test) => stored.map(({ film }) => film).filter((film) => test(film) && !coming(film)).sort(byPopularity)
  // The next one to come out first.
  const next = (film) => lastDayOf(coming(film).on)
  const soonest = (test) =>
    withoutDuplicates(stored.map(({ film }) => film).filter((film) => coming(film) && test(film))).sort((a, b) =>
      next(a) < next(b) ? -1 : next(a) > next(b) ? 1 : byPopularity(a, b)
    )
  const stillToCome = asComing
    ? soonest((film) => (!asComing.language || film.origin_language === asComing.language) && (!asComing.year || film.year === asComing.year))
    : []
  const why = (film) => people.get(String(film.id))
  const spellings = genre ? genreSpellings(genre) : []
  const merged = mergeResults(
    [
      withoutDuplicates(byTitle.map(({ film }) => film)).map((film) => ({ film, note: null })),
      stillToCome.map((film) => ({ film, note: null })),
      // What somebody made, and then what they are making now.
      people.size ? [...where(why), ...soonest(why)].map((film) => ({ film, note: why(film) })) : [],
      genre ? where((m) => (m.genres || []).some((g) => spellings.includes(g))).map((film) => ({ film, note: null })) : [],
      language ? where((m) => m.origin_language === language).map((film) => ({ film, note: null })) : []
    ],
    asComing ? Math.max(limit, COMING_LIMIT) : limit
  )
  const ratings = await myRatings(userId, merged.map(({ film }) => film.id))
  return {
    films: merged.map(({ film, note }) => ({
      ...publicFilm(film),
      ...(note ? { matchNote: note } : {}),
      credits: shownCredits(film, credits),
      // Not out yet: the apps show when it is instead of asking what you thought of it.
      ...(coming(film) ? { upcoming: coming(film) } : {}),
      myRating: ratings.get(film.id) || null
    })),
    more
  }
}

export async function searchFilms(userId, query, limit, options) {
  return (await searchFilmsNow(userId, query, limit, options)).films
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
  const catalogue = await getFilmCatalogue()
  if (chartCache.catalogue === catalogue) return chartCache.films
  // What isn't out yet is in no chart, collection or list of films to rate.
  const coming = await comingFilms()
  const films = catalogue.films.filter((film) => !coming(film)).map((film) => {
    const { likes, dislikes, notSeen, soSo } = catalogue.counts.get(film.id) || { likes: 0, dislikes: 0, notSeen: 0, soSo: 0 }
    const votes = likes + dislikes
    return {
      ...publicFilm(film),
      popularity: film.popularity,
      likes,
      dislikes,
      notSeen,
      soSo,
      votes,
      likedPercent: votes ? Math.round((likes / votes) * 100) : null,
      score: peopleScore(likes, dislikes)
    }
  })
  chartCache = { catalogue, films }
  return films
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
export async function filmsAlreadySeenBy(userId) {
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

// `account`: the member's row, when the request has just read it.
export async function getTasteStats(userId, { account = null } = {}) {
  const filmsById = chartFilmsById().catch(() => new Map())
  const prefs = stampPrefsOf(userId, account).catch(() => undefined)
  const { rows, films, picks } = (await getAnswers([userId], { accounts: account && [account] })).get(userId)
  const { stamps, pins, shown } = stampsFor(films, await prefs)
  const level = filmLevel(seenCount(rows))
  const open = openFavourites(level)
  const favourites = open.length ? filmFavourites(films, { picks }) : {}
  return {
    ...tasteNumbers(rows),
    personality: filmPersonality(films, { picks }),
    // The member's own: others only get the level's name and look (lib/filmLevel.js levelBadge).
    level,
    favourites: open.filter((key) => favourites[key]).map((key) => ({ key, value: favourites[key] })),
    hotTakes: hotTakes(rows.map((r) => ({ movieId: r.movie_id, rating: r.rating })), await filmsById),
    // Film stamps (lib/filmStamps.js): all of them, the closest to its next tier, the pins and what others see.
    stamps,
    nextStamp: closestStamp(stamps),
    stampPins: pins,
    shownStamps: shown
  }
}
