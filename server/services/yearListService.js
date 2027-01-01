// The films people add to "My top 10 of 2026" (mobile/app/top10), there for the next person too, in the game and among
// Explore's new films. The app knows some 150 films by itself; anything else is looked up here by its title:
// in the database, then on Wikidata, then in IMDb's data. Only a film that one of them knows, and of that year, is
// shared, under its proper title. What nobody knows stays on the phone it was typed on.
import { supabase } from '../supabaseClient.js'
import { env } from '../config/env.js'
import { films2026, LIST_YEAR } from '../data/catalog2026.js'
import { selectAll } from '../lib/paging.js'
import { answersWithin } from '../lib/answersWithin.js'
import { createOmdbSearch } from '../lib/films/omdbFilms.js'
import { matchTier, prepareQuery, TIER } from '../lib/films/titleMatch.js'
import { SOUTH_ASIAN_LANGUAGES } from '../lib/films/filmFeatures.js'
import { AppError } from '../middleware/errors.js'
import { FILM_COLUMNS, filmRowsById } from './filmCatalogueService.js'
import { createFilmLookup } from './filmLookupService.js'
import { filmIndex, filmLookup, lookupMemory, withoutDuplicates } from './filmService.js'

const LIST_TTL_MS = 60_000
const MAX_LISTED = 400
const MAX_OFFERED = 4
// How long someone waits for each of the two places outside. Both go on in the background and the next person has it.
const WAIT_MS = 4500

const CINEMAS = { Hindi: 'hindi', Malayalam: 'malayalam', Tamil: 'tamil', Telugu: 'telugu', Kannada: 'kannada' }
const EAST_ASIA = new Set(['Japanese', 'Korean', 'Mandarin', 'Cantonese', 'Chinese', 'Taiwanese'])

/** Which of the game's cinemas a film belongs to (mobile/lib/topTen/films2026.ts). */
export function cinemaOf({ origin_language: language, genres = [] }) {
  if (CINEMAS[language]) return CINEMAS[language]
  if (genres.includes('Animation')) return 'family'
  if (EAST_ASIA.has(language)) return 'east-asia'
  // India's other languages lie with Hindi, as they do in the app's own list.
  if (SOUTH_ASIAN_LANGUAGES.has(language)) return 'hindi'
  if (language !== 'English') return 'festival'
  return genres.includes('Horror') ? 'horror' : 'hollywood'
}

/** A film as the game wants it. Never as likely as the best known of the app's own: those fill the first page. */
export function listed(film, times = 0) {
  return {
    id: film.id,
    title: film.title,
    language: film.origin_language || '',
    cinema: cinemaOf(film),
    fame: Math.min(50, Math.round(10 + (film.popularity || 0) * 0.5) + Math.min(10, times)),
    added: times > 0
  }
}

export function createYearList({ year, index, lookups, readMarks, readFilms, rowsById, count, waitMs = WAIT_MS, now = Date.now }) {
  let kept = null
  let reading = null

  async function read() {
    const [marks, films] = await Promise.all([readMarks(year), readFilms(year)])
    const marked = new Map(marks.map((mark) => [mark.movie_id, mark]))
    // In cinemas this year after a festival the year before: of this year by its mark, not by its row.
    const more = await rowsById(marks.map((mark) => mark.movie_id).filter((id) => !films.some((film) => film.id === id)))
    const all = withoutDuplicates([...films, ...more.values()]).filter((film) => !marked.get(film.id)?.hidden)
    return { at: now(), marked, films: all, ids: new Set(all.map((film) => film.id)) }
  }

  /** The films of the year, at most a minute old; an older list when the database doesn't answer. */
  async function current() {
    if (kept && now() - kept.at < LIST_TTL_MS) return kept
    reading ||= read()
      .then((value) => (kept = value))
      .finally(() => {
        reading = null
      })
    return reading.catch((error) => {
      if (kept) return kept
      throw error
    })
  }
  const forget = () => {
    kept = null
  }
  const timesOf = (state, film) => state.marked.get(film.id)?.times || 0

  /** Every stored film of the year, the ones people added most first. */
  async function list() {
    const state = await current()
    return state.films
      .map((film) => listed(film, timesOf(state, film)))
      .sort((a, b) => Number(b.added) - Number(a.added) || b.fame - a.fame || a.id - b.id)
      .slice(0, MAX_LISTED)
  }

  /** What is stored under this title: of the year (`here`, best match first), and the same title from another year. */
  async function stored(title) {
    const q = prepareQuery(title)
    const state = await current()
    const here = []
    let elsewhere = null
    for (const { film, names } of await index.all()) {
      const ofYear = state.ids.has(film.id) || (film.year === year && !state.marked.get(film.id)?.hidden)
      const tier = matchTier(names, q)
      if (tier === null) continue
      if (ofYear) here.push({ film, tier })
      else if (tier === TIER.EXACT && film.year !== year && (film.popularity || 0) >= (elsewhere?.popularity || 0)) elsewhere = film
    }
    const shown = new Set(withoutDuplicates(here.map(({ film }) => film)).map((film) => film.id))
    const sure = here.some(({ tier }) => tier < TIER.TYPO)
    return {
      state,
      here: here
        .filter(({ film, tier }) => shown.has(film.id) && (!sure || tier < TIER.TYPO))
        .sort((a, b) => a.tier - b.tier || timesOf(state, b.film) - timesOf(state, a.film) || (b.film.popularity || 0) - (a.film.popularity || 0)),
      elsewhere
    }
  }

  /**
   * The film somebody typed. `films`: of this year, best first, and `exact` when the first is that very title and the
   * only one. `elsewhere`: the same title, of another year. `checked`: false when a place outside didn't answer, so
   * nothing found doesn't mean there is no such film. `who` is only used to share the questions fairly.
   */
  async function find(typed, who) {
    const title = String(typed || '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 60)
    if ([...title].length < 2) return { films: [], exact: false, elsewhere: null, checked: true }
    let hits = await stored(title)
    let checked = true
    for (const lookup of lookups) {
      if (hits.here[0]?.tier === TIER.EXACT) break
      const result = await answersWithin(
        lookup.lookup(title, who, { immediately: true }).catch(() => ({ status: 'unavailable', imported: 0 })),
        waitMs
      )
      if (!result || ['unavailable', 'paused', 'limited'].includes(result.status)) checked = false
      // Another copy of the server stored the films after this one read its list.
      if (result?.status === 'cached' && result.found > 0 && index.readAt() < result.lookedUpAt + 5000) await index.refresh()
      if (!(result?.imported > 0 || result?.found > 0)) continue
      forget()
      hits = await stored(title)
    }
    const { state, here, elsewhere } = hits
    const exact = here[0]?.tier === TIER.EXACT && here[1]?.tier !== TIER.EXACT
    return {
      films: here.slice(0, MAX_OFFERED).map(({ film }) => listed(film, timesOf(state, film))),
      exact,
      elsewhere: here.length || !elsewhere ? null : { title: elsewhere.title, year: elsewhere.year },
      checked: checked || here.length > 0
    }
  }

  /** One more person has this film on their list. From now on everybody is shown it. */
  async function add(id) {
    if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) throw new AppError('Choose a film', 400, 'VALIDATION_ERROR')
    const times = await count(year, id)
    if (!times) throw new AppError(`That isn’t a film of ${year}`, 404, 'NOT_THIS_YEAR')
    forget()
    return { times }
  }

  /** The films people added most, as rows, for Explore. */
  async function mostAdded(limit) {
    const state = await current()
    return state.films
      .filter((film) => timesOf(state, film) > 0)
      .sort((a, b) => timesOf(state, b) - timesOf(state, a) || b.id - a.id)
      .slice(0, limit)
  }

  return { list, find, add, mostAdded, forget }
}

// IMDb's data: each title asked once a month, and after three days again when nothing was found. The answers to
// Wikidata's questions are remembered in the same table, so these carry the year and where they were asked.
const imdbTerm = (key) => `imdb ${LIST_YEAR} ${key}`.slice(0, 60)
const searchOmdb = env.OMDB_API_KEY ? createOmdbSearch({ apiKey: env.OMDB_API_KEY }) : null
const imdbLookup = createFilmLookup({
  enabled: Boolean(searchOmdb) && env.WIKIDATA_LOOKUP !== 'off' && env.NODE_ENV !== 'test',
  perMinute: 10,
  name: 'IMDb',
  fetchFilms: (key) => searchOmdb(key, LIST_YEAR),
  importFilms: async (films) => {
    const ids = []
    for (const film of films) {
      const { data, error } = await supabase.rpc('import_imdb_film', { film })
      if (error) throw error
      if (data) ids.push(data)
    }
    await filmIndex.refresh().catch(() => null)
    return ids
  },
  getLookup: (key) => lookupMemory.get(imdbTerm(key)),
  saveLookup: (key, found) => lookupMemory.put(imdbTerm(key), found)
})

export const yearList = createYearList({
  year: LIST_YEAR,
  index: filmIndex,
  lookups: [filmLookup, imdbLookup],
  readMarks: (year) => selectAll(() => supabase.from('year_list_films').select('movie_id, times, hidden').eq('year', year).order('movie_id')),
  readFilms: (year) => selectAll(() => supabase.from('movies').select(`${FILM_COLUMNS}, source`).eq('year', year).order('id')),
  rowsById: (ids) => filmRowsById(ids, { fromList: false }),
  count: async (year, id) => {
    const { data, error } = await supabase.rpc('add_year_list_film', { p_year: year, p_movie_id: id })
    if (error) throw error
    return data
  }
})

/** Films people added, for Explore's new ones (lib/films/starterPicks.js): not those it has anyway. */
export async function addedForExplore(limit = 15) {
  const own = new Set(films2026.map((film) => film.id))
  return (await yearList.mostAdded(limit + own.size)).filter((film) => !own.has(film.id)).slice(0, limit)
}
