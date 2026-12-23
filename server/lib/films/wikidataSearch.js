// Film search on Wikidata (CC0: free to copy and use commercially, no credit required).
// One SPARQL request both searches Wikidata (labels and aliases in every language and script)
// and returns what TwoTickets stores for each film. Only films are returned: the search is
// limited to film items, and the type is checked again in SPARQL.
const ENDPOINT = 'https://query.wikidata.org/sparql'
const FILM_TYPES = ['Q11424', 'Q24869', 'Q202866', 'Q93204', 'Q20650540', 'Q29168811', 'Q226730', 'Q1257444']
// The names a film is stored under (so local search finds it in any of these scripts): English, the
// shared label, and the world's big film languages, South Asian, East Asian, European and others alike.
const NAME_LANGUAGES = ['en', 'mul', 'hi', 'ml', 'ta', 'te', 'kn', 'bn', 'mr', 'ko', 'ja', 'zh', 'es', 'pt', 'fr', 'de', 'it', 'ru', 'ar', 'fa', 'tr', 'th', 'id']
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

// Accent-free form, so "amelie" finds "Amélie". Only Latin accents are removed: vowel signs in
// Malayalam, Hindi and other scripts are part of the word.
export function foldName(name) {
  return String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase()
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

const LANGUAGE_NAMES = { 'Mandarin Chinese': 'Mandarin', 'Standard Chinese': 'Mandarin', Chinese: 'Mandarin', 'Yue Chinese': 'Cantonese', 'Modern Standard Arabic': 'Arabic' }
export function catalogLanguage(label) {
  if (!label) return null
  const name = label.replace(/ language$/i, '').trim()
  const titled = name.charAt(0).toUpperCase() + name.slice(1)
  return LANGUAGE_NAMES[titled] || titled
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

// Films on Wikidata matching the search key. Throws WikidataError on rate limits, outages and timeouts.
export async function fetchWikidataFilms(key, { fetchImpl = fetch, userAgent = DEFAULT_USER_AGENT, timeoutMs = 6000 } = {}) {
  let res
  try {
    res = await fetchImpl(`${ENDPOINT}?query=${encodeURIComponent(buildQuery(key))}`, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': userAgent },
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (error) {
    throw new WikidataError(`Wikidata unreachable: ${error?.name || 'error'}`)
  }
  if (!res.ok) throw new WikidataError(`Wikidata ${res.status}`, { status: res.status, retryAfterMs: retryAfterMs(res.headers?.get?.('retry-after')) })
  let body
  try {
    body = await res.json()
  } catch {
    throw new WikidataError('Wikidata sent an unreadable answer', { status: res.status })
  }
  // Keep only films the local search will find with this key; Wikidata's search also matches
  // loosely related items, which would only clutter the table.
  const folded = foldName(key)
  return parseBindings(body?.results?.bindings).filter((film) => film.search_terms.includes(key) || film.search_terms.includes(folded))
}
