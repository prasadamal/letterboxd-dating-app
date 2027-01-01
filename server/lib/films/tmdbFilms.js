// TMDB (tmdb.js) as the place a film typed into "My top 10 of 2026" is looked up beside Wikidata
// (services/yearListService.js), in the same shape as OMDb's answers (omdbFilms.js), which stay the fallback.
// Only the words of the title are sent. The catalog keys imported films on their IMDb id, so a TMDB film without
// one is left out.
import { catalogGenres, catalogLanguage } from './wikidataSearch.js'
import { OmdbError, popularityFromVotes } from './omdbFilms.js'
import { indexNames, matchTier, prepareQuery, TIER } from './titleMatch.js'

const IMDB_ID = /^tt\d{5,10}$/
// TMDB's own codes that don't read as a language name elsewhere: "cn" is Cantonese, "zh" Mandarin.
const CODES = { cn: 'Cantonese', zh: 'Mandarin', en: 'English', hi: 'Hindi', ml: 'Malayalam', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', bn: 'Bengali', mr: 'Marathi', ja: 'Japanese', ko: 'Korean', fr: 'French', es: 'Spanish', de: 'German', it: 'Italian' }

const yearOf = (date) => Number(/^((?:19|20)\d\d)-/.exec(String(date || ''))?.[1]) || null

/** The language a film was made in, by the name the catalog uses ("Malayalam", "Mandarin"), or null. */
export function tmdbLanguage(film) {
  const code = String(film?.original_language || '')
  if (CODES[code]) return CODES[code]
  const spoken = (film?.spoken_languages || []).find((language) => language?.iso_639_1 === code)
  return catalogLanguage(spoken?.english_name || null)
}

/** TMDB's details for one film (with external_ids) in the shape the catalog stores, or null when it isn't one to list. */
export function parseTmdbFilm(body) {
  const imdbId = body?.external_ids?.imdb_id || body?.imdb_id
  const year = yearOf(body?.release_date)
  const title = String(body?.title || '').trim()
  if (!body || body.adult || !IMDB_ID.test(imdbId || '') || !year || !title) return null
  const genres = (body.genres || []).map((genre) => String(genre?.name || '')).filter(Boolean)
  if (genres.some((genre) => /^tv movie$/i.test(genre))) return null
  return {
    imdb_id: imdbId,
    title: title.slice(0, 200),
    year,
    years: [year],
    origin_language: tmdbLanguage(body),
    genres: catalogGenres(genres),
    popularity: popularityFromVotes(body.vote_count)
  }
}

const tierOf = (title, wanted) => matchTier(indexNames({ title }), prepareQuery(wanted)) ?? TIER.TYPO
const fits = (hit, wanted) => [hit?.title, hit?.original_title].some((name) => name && tierOf(name, wanted) < TIER.TYPO)
const sameWords = (hit, wanted) => [hit?.title, hit?.original_title].some((name) => name && tierOf(name, wanted) === TIER.EXACT)

/**
 * Films of `year` called `title` (at most three), best match first, like omdbFilms.js: when there is none, the film of
 * that very title from any other year, so that the person can be told which. Throws a TmdbError when TMDB fails.
 */
export function createTmdbSearch({ client }) {
  const details = async (id) => parseTmdbFilm(await client.get(`/movie/${Number(id)}`, { append_to_response: 'external_ids' }))
  const search = async (params) => (await client.get('/search/movie', { include_adult: 'false', ...params }))?.results || []

  return async function films(title, year) {
    const [ofYear, anyYear] = await Promise.all([search({ query: title, primary_release_year: String(year) }), search({ query: title })])
    const hits = ofYear.filter((hit) => yearOf(hit?.release_date) === year && fits(hit, title)).slice(0, 3)
    const found = (await Promise.all(hits.map((hit) => details(hit.id)))).filter((film) => film?.year === year)
    if (found.length) return found
    const other = anyYear.find((hit) => sameWords(hit, title))
    const elsewhere = other ? await details(other.id) : null
    return elsewhere ? [elsewhere] : []
  }
}

/**
 * TMDB first; OMDb when TMDB finds nothing of that title or fails, within OMDb's daily allowance (the count takes in
 * every title asked, so it is on the safe side). Without TMDB, OMDb alone, as before.
 */
export function createImdbFilmSearch({ tmdb = null, omdb = null, titlesToday = async () => 0, perDay = 250, log = console.warn } = {}) {
  if (!tmdb && !omdb) return null
  return async function films(key, year) {
    let tmdbError = null
    if (tmdb) {
      try {
        const found = await tmdb(key, year)
        if (found.length || !omdb) return found
      } catch (error) {
        if (!omdb) throw error
        tmdbError = error
        log(`TMDB film lookup failed, asking OMDb: ${error.message}`)
      }
    }
    if ((await titlesToday()) >= perDay) {
      if (tmdbError) throw tmdbError
      if (tmdb) return []
      throw new OmdbError('OMDb: enough asked for today', 429)
    }
    return omdb(key, year)
  }
}
