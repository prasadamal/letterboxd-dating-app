// The second place a film is looked up in, for "My top 10 of 2026" (services/yearListService.js): IMDb's data through
// the OMDb API (omdbapi.com), which knows many small and very new films before Wikidata does. Only the words of the
// title are sent. The same key as the posters' (omdbPosters.js), and a free one allows 1,000 questions a day for both, so
// this takes at most `perDay` of them per copy of the server; filmLookupService asks each title once.
import { catalogGenres, catalogLanguage, isAdultFilm } from './wikidataSearch.js'
import { indexNames, matchTier, prepareQuery, TIER } from './titleMatch.js'

const ENDPOINT = 'https://www.omdbapi.com/'
const IMDB_ID = /^tt\d{5,10}$/
const DAY = 24 * 60 * 60 * 1000

export class OmdbError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'OmdbError'
    this.status = status
  }
}

const listOf = (text) => String(text || '').split(',').map((part) => part.trim()).filter((part) => part && part !== 'N/A')

/** How well known, 5 to 60 like every imported film, from IMDb's number of votes. */
export function popularityFromVotes(votes) {
  const n = Number(String(votes || '').replace(/,/g, '')) || 0
  return Math.max(5, Math.min(60, Math.round(5 + 9 * Math.log10(n + 1))))
}

/** OMDb's answer about one film in the shape the catalog stores, or null when it isn't a film of `year` to list. */
export function parseOmdbFilm(body, year) {
  const genres = listOf(body?.Genre)
  if (body?.Type !== 'movie' || !IMDB_ID.test(body.imdbID || '') || String(body.Year) !== String(year)) return null
  if (!body.Title || body.Title === 'N/A' || isAdultFilm(genres) || genres.some((genre) => /^(adult|short)$/i.test(genre))) return null
  return {
    imdb_id: body.imdbID,
    title: String(body.Title).slice(0, 200),
    year,
    origin_language: catalogLanguage(listOf(body.Language)[0]),
    genres: catalogGenres(genres),
    popularity: popularityFromVotes(body.imdbVotes)
  }
}

/** Only the same words, or the same words spelled another way: the person typing confirms anything less than exact. */
const fits = (title, wanted) => (matchTier(indexNames({ title }), prepareQuery(wanted)) ?? TIER.TYPO) < TIER.TYPO

export function createOmdbSearch({ apiKey, fetchImpl = globalThis.fetch, timeoutMs = 4000, perDay = 150, now = Date.now }) {
  let day = 0
  let asked = 0

  async function ask(params) {
    if (Math.floor(now() / DAY) !== day) {
      day = Math.floor(now() / DAY)
      asked = 0
    }
    if (asked >= perDay) throw new OmdbError('OMDb: enough asked for today', 429)
    asked += 1
    let res
    try {
      res = await fetchImpl(`${ENDPOINT}?${new URLSearchParams({ ...params, type: 'movie', apikey: apiKey })}`, { signal: AbortSignal.timeout(timeoutMs) })
    } catch (error) {
      throw new OmdbError(`OMDb unreachable: ${error?.name || 'error'}`)
    }
    const body = await res.json().catch(() => null)
    if (body?.Response === 'True') return body
    // "Movie not found!", "Too many results.": an answer. A bad key or a used-up allowance isn't.
    if (body?.Response === 'False' && /not found|too many results/i.test(String(body.Error))) return null
    throw new OmdbError(`OMDb refused (${res.status})`, res.status)
  }

  /** Films of `year` called `title` (at most three), best match first. One question when the title is typed in full. */
  return async function films(title, year) {
    const whole = parseOmdbFilm(await ask({ t: title, y: year }), year)
    if (whole && fits(whole.title, title)) return [whole]
    const list = (await ask({ s: title, y: year }))?.Search
    const ids = (Array.isArray(list) ? list : []).filter((hit) => String(hit?.Year) === String(year) && IMDB_ID.test(hit.imdbID || '') && fits(hit.Title, title)).map((hit) => hit.imdbID)
    const found = []
    for (const id of [...new Set(ids)].slice(0, 3)) {
      const film = parseOmdbFilm(await ask({ i: id }), year)
      if (film) found.push(film)
    }
    return found
  }
}
