// Film search on Wikidata (CC0: free to copy and use commercially, no credit required).
// Two ways to ask, both limited to film items:
//  1. Wikidata's own search and item API: search, then read the items found (two or three small requests).
//  2. The SPARQL query service, one big request. It was the only way until 24 Dec 2026, but it often took
//     more than six seconds, so it is now the spare for when the first way gives an answer we can't use.
import { lastDayOf } from './releaseDate.js'
import { foldName, indexNames, matchTier, prepareQuery } from './titleMatch.js'

export { foldName }

const ENDPOINT = 'https://query.wikidata.org/sparql'
const API = 'https://www.wikidata.org/w/api.php'
export const FILM_TYPES = ['Q11424', 'Q24869', 'Q202866', 'Q93204', 'Q20650540', 'Q29168811', 'Q226730', 'Q1257444']
// The names a film is stored under (so local search finds it in any of these scripts): English, the
// shared label, and the world's big film languages, South Asian, East Asian, European and others alike.
export const NAME_LANGUAGES = ['en', 'mul', 'hi', 'ml', 'ta', 'te', 'kn', 'bn', 'mr', 'ko', 'ja', 'zh', 'es', 'pt', 'fr', 'de', 'it', 'ru', 'ar', 'fa', 'tr', 'th', 'id']
const MAX_RESULTS = 15
export const DEFAULT_USER_AGENT = 'TwoTickets/1.2 (film search; https://www.wikidata.org/wiki/Wikidata:Data_access)'

export class WikidataError extends Error {
  constructor(message, { status = 0, retryAfterMs = 0 } = {}) {
    super(message)
    this.name = 'WikidataError'
    this.status = status
    this.retryAfterMs = retryAfterMs
  }
}

// Lowercase, single-spaced, letters/numbers/marks only (marks keep Malayalam, Hindi and other
// scripts intact). Lowercasing also turns search operators such as OR into plain words.
export function lookupKey(query) {
  const key = String(query || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}'’&.\- ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return [...key].length >= 3 ? key : ''
}

// Every name of a film, lowercased, with accent-free variants: what the local search looks in.
export function searchTermsFor(names) {
  const terms = new Set()
  for (const name of names) {
    const lower = String(name || '').normalize('NFC').toLowerCase().trim()
    if (!lower) continue
    terms.add(lower)
    terms.add(foldName(lower))
  }
  return [...terms].join(' | ').slice(0, 2000)
}

export function buildQuery(key) {
  const types = FILM_TYPES.map((q) => `wd:${q}`).join(' ')
  const search = `${key} haswbstatement:${FILM_TYPES.map((q) => `P31=${q}`).join('|')}`
  const langs = NAME_LANGUAGES.map((l) => JSON.stringify(l)).join(', ')
  return `SELECT ?f (SAMPLE(?en) AS ?enLabel) (SAMPLE(?mul) AS ?mulLabel) (MIN(YEAR(?d)) AS ?year)
  (SAMPLE(?langLabel) AS ?language) (GROUP_CONCAT(DISTINCT ?genreLabel; separator="|") AS ?genres)
  (SAMPLE(?imdb) AS ?imdbId) (SAMPLE(?sl) AS ?links) (GROUP_CONCAT(DISTINCT ?name; separator="|") AS ?names)
  (GROUP_CONCAT(DISTINCT STR(?type); separator="|") AS ?types) WHERE {
  SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "Search";
    mwapi:srsearch ${JSON.stringify(search)}; mwapi:srlimit "${MAX_RESULTS}". ?f wikibase:apiOutputItem mwapi:title. }
  VALUES ?type { ${types} } ?f wdt:P31 ?type .
  OPTIONAL { ?f rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?f rdfs:label ?mul FILTER(LANG(?mul) = "mul") }
  OPTIONAL { ?f wdt:P577 ?d }
  OPTIONAL { ?f wdt:P364 ?lang . ?lang rdfs:label ?langLabel FILTER(LANG(?langLabel) = "en") }
  OPTIONAL { ?f wdt:P136 ?g . ?g rdfs:label ?genreLabel FILTER(LANG(?genreLabel) = "en") }
  OPTIONAL { ?f wdt:P345 ?imdb }
  OPTIONAL { ?f wikibase:sitelinks ?sl }
  OPTIONAL { { ?f rdfs:label ?name } UNION { ?f skos:altLabel ?name } FILTER(LANG(?name) IN (${langs})) }
} GROUP BY ?f`
}

// Wikidata's genre names ("crime thriller film") folded into the catalog's genres, first match wins.
const GENRE_RULES = [
  [/documentary/, 'Documentary'],
  [/anim|anime/, 'Animation'],
  [/science fiction|sci-fi/, 'Sci-Fi'],
  [/horror|slasher|zombie/, 'Horror'],
  [/thriller|suspense/, 'Thriller'],
  [/mystery|detective/, 'Mystery'],
  [/crime|gangster|heist|noir/, 'Crime'],
  [/action|martial arts|superhero/, 'Action'],
  [/adventure/, 'Adventure'],
  [/fantasy/, 'Fantasy'],
  [/war film|war drama|military/, 'War'],
  [/western/, 'Western'],
  [/musical|dance film/, 'Musical'],
  [/romanc|romantic/, 'Romance'],
  [/comedy|satire|parody/, 'Comedy'],
  [/drama|biographical/, 'Drama']
]

export function catalogGenres(labels, types = []) {
  const genres = []
  const add = (genre) => genre && !genres.includes(genre) && genres.push(genre)
  if (types.some((t) => ['Q202866', 'Q20650540', 'Q29168811'].includes(t))) add('Animation')
  if (types.includes('Q93204')) add('Documentary')
  for (const label of labels) add(GENRE_RULES.find(([pattern]) => pattern.test(label.toLowerCase()))?.[1])
  return genres.slice(0, 3)
}

// Wikidata lists pornographic films as films too. They are never stored, so a search can't bring one
// (or its poster) into the shared catalog. Erotic thrillers and dramas are ordinary films and stay.
const ADULT_GENRE = /porn|hentai/i
export function isAdultFilm(labels) {
  return labels.some((label) => ADULT_GENRE.test(label))
}

const LANGUAGE_NAMES = { 'Mandarin Chinese': 'Mandarin', 'Standard Chinese': 'Mandarin', Chinese: 'Mandarin', 'Yue Chinese': 'Cantonese', 'Modern Standard Arabic': 'Arabic', Bangla: 'Bengali', Castilian: 'Spanish' }
// The way a country speaks it: "Brazilian Portuguese", "Quebec French", "British English". Old and Low ones are languages of their own.
const COUNTRYS_OWN = /^(?!(?:Old|Middle|Low|Ancient) )\S+ (English|French|German|Portuguese|Spanish|Arabic|Dutch)$/
export function catalogLanguage(label) {
  if (!label) return null
  const name = label.replace(/ language$/i, '').trim()
  const titled = name.charAt(0).toUpperCase() + name.slice(1)
  if (/mandarin/i.test(titled)) return 'Mandarin' // "Standard Taiwanese Mandarin"
  if (/^(?:multiple|various|no|undetermined)\b/i.test(titled)) return null
  return LANGUAGE_NAMES[titled] || COUNTRYS_OWN.exec(titled)?.[1] || titled
}

// Sitelinks (how many Wikipedias cover the film) as a rough 5-60 popularity. Imported films stay
// below the catalog's well-known films and never join the daily deck.
export function popularityFromLinks(links) {
  const n = Number(links) || 0
  return Math.max(5, Math.min(60, Math.round(5 + n * 1.2)))
}

const value = (binding, key) => binding?.[key]?.value
const qidOf = (uri) => String(uri || '').split('/').pop()

export function parseBindings(bindings) {
  const films = []
  for (const b of bindings || []) {
    const wikidataId = qidOf(value(b, 'f'))
    const year = Number(value(b, 'year'))
    const names = (value(b, 'names') || '').split('|').filter(Boolean)
    const title = value(b, 'enLabel') || value(b, 'mulLabel') || names[0]
    if (!/^Q\d{1,12}$/.test(wikidataId) || !title || !Number.isInteger(year) || year < 1870 || year > 2100) continue
    const types = (value(b, 'types') || '').split('|').map(qidOf)
    const genreLabels = (value(b, 'genres') || '').split('|').filter(Boolean)
    if (isAdultFilm(genreLabels)) continue
    const imdb = value(b, 'imdbId')
    films.push({
      wikidata_id: wikidataId,
      title: title.slice(0, 200),
      year,
      origin_language: catalogLanguage(value(b, 'language')),
      genres: catalogGenres(genreLabels, types),
      imdb_id: /^tt\d{5,10}$/.test(imdb || '') ? imdb : null,
      popularity: popularityFromLinks(value(b, 'links')),
      search_terms: searchTermsFor([title, ...names])
    })
  }
  return films
}

function retryAfterMs(header) {
  const seconds = Number(header)
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) * 1000 : 0
}

export async function ask(url, { fetchImpl, userAgent, signal, accept }) {
  let res
  try {
    res = await fetchImpl(url, { headers: { Accept: accept, 'User-Agent': userAgent }, signal })
  } catch (error) {
    throw new WikidataError(`Wikidata unreachable: ${error?.name || 'error'}`)
  }
  if (!res.ok) throw new WikidataError(`Wikidata ${res.status}`, { status: res.status, retryAfterMs: retryAfterMs(res.headers?.get?.('retry-after')) })
  try {
    return await res.json()
  } catch {
    throw new WikidataError('Wikidata sent an unreadable answer', { status: res.status })
  }
}

const apiUrl = (params) => `${API}?${new URLSearchParams({ format: 'json', ...params })}`
const typeFilter = `haswbstatement:${FILM_TYPES.map((q) => `P31=${q}`).join('|')}`

export function searchUrl(key) {
  return apiUrl({ action: 'query', list: 'search', srsearch: `${key} ${typeFilter}`, srnamespace: '0', srlimit: String(MAX_RESULTS), srprop: '', srinfo: '' })
}
export function itemsUrl(ids, props, languages) {
  return apiUrl({ action: 'wbgetentities', ids: ids.join('|'), props, languages: languages.join('|') })
}

const statements = (item, property) =>
  (Array.isArray(item?.claims?.[property]) ? item.claims[property] : [])
    .filter((c) => c?.rank !== 'deprecated')
    .map((c) => c?.mainsnak?.datavalue?.value)
    .filter(Boolean)

/**
 * The first day in cinemas as exactly as Wikidata has it (2027-04-14, 2027-05 or 2027), or null. A date its editors
 * prefer comes before the others: for a film put off, the old one often stays there.
 */
function firstRelease(item) {
  const claims = (Array.isArray(item?.claims?.P577) ? item.claims.P577 : []).filter((c) => c?.rank !== 'deprecated')
  const preferred = claims.filter((c) => c?.rank === 'preferred')
  const dates = (preferred.length ? preferred : claims)
    .map((c) => c?.mainsnak?.datavalue?.value)
    .map((v) => {
      const date = /^\+?(\d{4}-\d{2}-\d{2})T/.exec(v?.time || '')?.[1]
      // Precision: 11 is a day, 10 a month, anything less a year.
      return date ? date.slice(0, v.precision >= 11 ? 10 : v.precision === 10 ? 7 : 4) : null
    })
    .filter(Boolean)
  return dates.sort((a, b) => (lastDayOf(a) < lastDayOf(b) ? -1 : 1))[0] || null
}
/** The items a film points to with this property (its genres, cast…), in the order they stand there. */
export const linkedIds = (item, property) => statements(item, property).map((v) => v.id).filter(Boolean)

/**
 * Wikidata items (wbgetentities) in the shape the catalog stores; `labelOf` names genres and languages. A film without a
 * date is left out, unless `undatedYear` says which year to give it (a film just announced). `filmTypes`: what counts as a film.
 */
export function parseItems(items, labelOf, { undatedYear = null, filmTypes = FILM_TYPES } = {}) {
  const films = []
  for (const item of items) {
    const types = linkedIds(item, 'P31')
    if (!/^Q\d{1,12}$/.test(item?.id || '') || !types.some((t) => filmTypes.includes(t))) continue
    const labels = item.labels || {}
    const names = [
      ...Object.values(labels).map((l) => l?.value),
      ...Object.values(item.aliases || {}).flatMap((list) => (Array.isArray(list) ? list : []).map((a) => a?.value))
    ].filter(Boolean)
    const title = labels.en?.value || labels.mul?.value || names[0]
    const years = statements(item, 'P577').map((v) => Number(/^\+?(\d{4})-/.exec(v.time || '')?.[1])).filter((y) => y >= 1870 && y <= 2100)
    if (!years.length && undatedYear) years.push(undatedYear)
    if (!title || !years.length) continue
    const genreLabels = linkedIds(item, 'P136').map(labelOf).filter(Boolean)
    if (isAdultFilm(genreLabels)) continue
    const imdb = statements(item, 'P345').find((v) => /^tt\d{5,10}$/.test(v))
    films.push({
      wikidata_id: item.id,
      title: title.slice(0, 200),
      year: Math.min(...years),
      // Every year it came out in somewhere: a festival film is often in cinemas the year after.
      years: [...new Set(years)].sort(),
      out_on: firstRelease(item),
      origin_language: catalogLanguage(linkedIds(item, 'P364').map(labelOf).find(Boolean)),
      genres: catalogGenres(genreLabels, types),
      imdb_id: imdb || null,
      popularity: popularityFromLinks(Object.keys(item.sitelinks || {}).length),
      search_terms: searchTermsFor([title, ...names])
    })
  }
  return films
}

// Names of genres and languages, kept while the server runs: a few hundred cover nearly every film.
const labelCache = new Map()

/** Learns the names of these items (genres, languages, people), 50 a request with `get(url)`; afterwards `labelOf` knows them. */
export async function learnLabels(ids, get) {
  const unknown = [...new Set(ids)].filter((id) => !labelCache.has(id))
  if (labelCache.size > 5000) labelCache.clear()
  for (let i = 0; i < unknown.length; i += 50) {
    const part = unknown.slice(i, i + 50)
    const named = await get(itemsUrl(part, 'labels', ['en', 'mul']))
    for (const id of part) {
      const labels = named?.entities?.[id]?.labels
      labelCache.set(id, labels?.en?.value || labels?.mul?.value || '')
    }
  }
}
export const labelOf = (id) => labelCache.get(id)

async function filmsFromApi(key, options) {
  const found = await ask(searchUrl(key), { ...options, accept: 'application/json' })
  const hits = found?.query?.search
  if (!Array.isArray(hits)) throw new WikidataError(`Wikidata search refused: ${found?.error?.code || 'unknown answer'}`)
  const ids = hits.map((h) => h?.title).filter((id) => /^Q\d{1,12}$/.test(id || ''))
  if (!ids.length) return []
  const answer = await ask(itemsUrl(ids, 'labels|aliases|claims|sitelinks', NAME_LANGUAGES), { ...options, accept: 'application/json' })
  if (!answer?.entities) throw new WikidataError(`Wikidata items refused: ${answer?.error?.code || 'unknown answer'}`)
  const items = ids.map((id) => answer.entities[id]).filter(Boolean)
  const unknown = [...new Set(items.flatMap((item) => [...linkedIds(item, 'P136'), ...linkedIds(item, 'P364')]))].filter((id) => !labelCache.has(id)).slice(0, 50)
  if (unknown.length) {
    // Only nicer to have: without it the films are kept with no genre or language.
    const named = await ask(itemsUrl(unknown, 'labels', ['en', 'mul']), { ...options, accept: 'application/json' })
    if (labelCache.size > 2000) labelCache.clear()
    for (const id of unknown) {
      const labels = named?.entities?.[id]?.labels
      labelCache.set(id, labels?.en?.value || labels?.mul?.value || '')
    }
  }
  return parseItems(items, (id) => labelCache.get(id))
}

async function filmsFromSparql(key, options) {
  const body = await ask(`${ENDPOINT}?query=${encodeURIComponent(buildQuery(key))}`, { ...options, accept: 'application/sparql-results+json' })
  return parseBindings(body?.results?.bindings)
}

// Films on Wikidata matching the search key. Throws WikidataError on rate limits, outages and timeouts.
// `wanted` is what the films must be called, when it isn't the search itself ("zero 2018" looks for "Zero").
export async function fetchWikidataFilms(key, { fetchImpl = fetch, userAgent = DEFAULT_USER_AGENT, timeoutMs = 6000, wanted = key } = {}) {
  const options = () => ({ fetchImpl, userAgent, signal: AbortSignal.timeout(timeoutMs) })
  let films
  try {
    films = await filmsFromApi(key, options())
  } catch (error) {
    // Told to slow down: ask nothing more. Anything else (an answer we can't read, or none): try the other way.
    if (error?.status === 429) throw error
    films = await filmsFromSparql(key, options())
  }
  // Keep only films our own search will find with these words; Wikidata's search also matches
  // loosely related items, which would only clutter the table.
  const query = prepareQuery(wanted)
  return films.filter((film) => matchTier(indexNames(film), query) !== null)
}
