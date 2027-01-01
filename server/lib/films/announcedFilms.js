// Films that have been announced, and what is known of any film we have: from Wikidata (CC0) and from the box at the top of
// its article on English Wikipedia (only the facts in it: names, dates, language). The daily check
// (services/filmNewsService.js) asks a few hundred films at a time, one request after the other.
import { articleFilmTitle, readArticle } from './filmArticle.js'
import { isOut, latestYear } from './releaseDate.js'
import { ask as askOnce, catalogLanguage, DEFAULT_USER_AGENT, FILM_TYPES, itemsUrl, labelOf, learnLabels, linkedIds, NAME_LANGUAGES, parseItems, searchTermsFor } from './wikidataSearch.js'

const SPARQL = 'https://query.wikidata.org/sparql'
const WIKIPEDIA = 'https://en.wikipedia.org/w/api.php'
// Wikipedia's editors put a film here once it is really being made, with or without a date, and take it out when it is out.
const CATEGORY = 'Category:Upcoming films'
// Wikidata calls many a film that is still being made a "film project"; it is renamed once it is out. A search doesn't look for
// those: most of them are plans of long ago. These are on a list of films that are coming.
const ANNOUNCED_TYPES = [...FILM_TYPES, 'Q18011172']
const DAY = 24 * 60 * 60 * 1000
// Films that came out this long ago are looked for too: many get a page, or a date, only around their release.
const LOOK_BACK_DAYS = 60
/** The most one request may name, on both sites. */
export const AT_ONCE = 50

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Many programs share a cloud server's address, so both sites answer "too many requests, wait" often (they count per minute),
// even to the first question. Nobody waits for this answer: it asks again when they say, a few times, until `until`.
const TRIES = 6
const LONGEST_PAUSE = 65_000
async function ask(url, options) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await askOnce(url, { ...options(), accept: options.accept })
    } catch (error) {
      const busy = error.status === 429 || error.status === 503
      const pause = Math.max(error.retryAfterMs || 0, options.pauseMs * 2 ** (attempt - 1))
      if (!busy || attempt === TRIES || pause > LONGEST_PAUSE || Date.now() + pause >= options.until) throw error
      await wait(pause)
    }
  }
}

const wikipediaUrl = (params) => `${WIKIPEDIA}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`
const isId = (id) => /^Q\d{1,12}$/.test(id || '')
const day = (time) => new Date(time).toISOString().slice(0, 10)

/** Films with a release date from two months ago on, that at least one Wikipedia has an article about. */
export function datedQuery(now = Date.now()) {
  return `SELECT DISTINCT ?f WHERE {
  VALUES ?type { ${ANNOUNCED_TYPES.map((q) => `wd:${q}`).join(' ')} }
  ?f wdt:P577 ?d . FILTER(?d >= "${day(now - LOOK_BACK_DAYS * DAY)}T00:00:00Z"^^xsd:dateTime && ?d < "${latestYear(now) + 6}-01-01T00:00:00Z"^^xsd:dateTime)
  ?f wdt:P31 ?type ; wikibase:sitelinks ?links . FILTER(?links > 0)
}`
}

async function datedIds(options, now) {
  const body = await ask(`${SPARQL}?query=${encodeURIComponent(datedQuery(now))}`, options.for('application/sparql-results+json'))
  return (body?.results?.bindings || []).map((row) => String(row?.f?.value || '').split('/').pop()).filter(isId)
}

async function listedIds(options) {
  const ids = []
  let next = {}
  // 500 a page; the category holds one to three thousand.
  for (let page = 0; page < 12 && next; page += 1) {
    const body = await ask(
      wikipediaUrl({ action: 'query', generator: 'categorymembers', gcmtitle: CATEGORY, gcmnamespace: '0', gcmlimit: '500', prop: 'pageprops', ppprop: 'wikibase_item', ...next }),
      options
    )
    for (const article of body?.query?.pages || []) if (isId(article?.pageprops?.wikibase_item)) ids.push(article.pageprops.wikibase_item)
    next = body?.continue || null
  }
  return ids
}

/** What goes with every question; called again for each try, so that each has its own time. */
function asking({ fetchImpl = fetch, userAgent = DEFAULT_USER_AGENT, timeoutMs = 20_000, pauseMs = 1500, until = Infinity }) {
  const withAccept = (accept) => Object.assign(() => ({ fetchImpl, userAgent, signal: AbortSignal.timeout(timeoutMs) }), { accept, pauseMs, until, for: withAccept })
  return withAccept('application/json')
}

/** The Wikidata ids of every film announced, with a date or without. One place not answering leaves the other's. */
export async function announcedIds({ now = Date.now(), ...given } = {}) {
  const options = asking({ timeoutMs: 45_000, ...given })
  const answers = await Promise.allSettled([datedIds(options, now), listedIds(options)])
  if (answers.every((answer) => answer.status === 'rejected')) throw answers[0].reason
  return [...new Set(answers.flatMap((answer) => answer.value || []))]
}

/** The first section of these articles, by title. */
async function articles(titles, options) {
  const out = new Map()
  if (!titles.length) return out
  const body = await ask(wikipediaUrl({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', rvsection: '0', titles: titles.join('|') }), options)
  for (const page of body?.query?.pages || []) {
    const text = page?.revisions?.[0]?.slots?.main?.content
    if (text) out.set(page.title, text)
  }
  return out
}

/** The more exact of two dates that agree, else the article's: its editors follow a film more closely. */
const bestDate = (article, item) => (article && item?.startsWith(article) ? item : article || item || null)

/**
 * Put off without a new date: its article names none, and Wikidata still has the old one ("Dhruva Natchathiram", 2017).
 * A date of the last weeks stands: a film that has just come out can be there first.
 */
const putOff = (box, item, now) => Boolean(box && !box.out_on && item && isOut(item, now) && item < day(now - LOOK_BACK_DAYS * DAY))

/**
 * What is known of these films (at most 50 ids), as store_film_news takes it. `announced` tells of an id whether the film
 * is on the list of announced ones: without a date, only that says it isn't out. Ids that are no film (any more) are left out.
 */
export async function readFilms(ids, { announced = () => false, now = Date.now(), ...given } = {}) {
  const options = asking(given)
  const answer = await ask(itemsUrl(ids, 'labels|aliases|claims|sitelinks', NAME_LANGUAGES), options)
  // An item merged into another comes back under the old id and names the new one: for us it stays the one we asked for.
  const items = ids.map((id) => answer?.entities?.[id] && { ...answer.entities[id], id }).filter((item) => item?.claims)
  const pageOf = (item) => item.sitelinks?.enwiki?.title
  // Cast and dates are only nicer to have from there: without them Wikidata's own are used.
  const texts = await articles(items.map(pageOf).filter(Boolean), options).catch(() => new Map())
  const boxes = new Map(items.map((item) => [item.id, readArticle(texts.get(pageOf(item)))]))

  const people = (item, property, max) => linkedIds(item, property).slice(0, max)
  const wanted = (item) => {
    const box = boxes.get(item.id)
    return [
      ...linkedIds(item, 'P136'),
      ...linkedIds(item, 'P364'),
      ...(box?.directors.length ? [] : people(item, 'P57', 3)),
      ...(box?.actors.length ? [] : people(item, 'P161', 5)),
      ...(box?.music.length ? [] : people(item, 'P86', 2))
    ]
  }
  await learnLabels(items.flatMap(wanted), (url) => ask(url, options))
  const names = (item, property, max) => [...new Set(people(item, property, max).map(labelOf).filter(Boolean))]

  const byId = new Map(items.map((item) => [item.id, item]))
  return parseItems(items, labelOf, { undatedYear: latestYear(now), filmTypes: ANNOUNCED_TYPES }).map((film) => {
    const item = byId.get(film.wikidata_id)
    const box = boxes.get(item.id)
    const undated = announced(item.id) && putOff(box, film.out_on, now)
    const on = undated ? null : bestDate(box?.out_on, film.out_on)
    // "untitled Ocean's Eleven prequel" begins a line here.
    const title = (item.labels?.en || item.labels?.mul ? film.title : articleFilmTitle(pageOf(item)) || film.title).replace(/^untitled /, 'Untitled ')
    const coming = on ? !isOut(on, now) : announced(item.id)
    return {
      ...film,
      title,
      source_title: title,
      search_terms: searchTermsFor([...new Set([title, articleFilmTitle(pageOf(item)), ...film.search_terms.split(' | ')])]),
      // A film put off is a film of its new year.
      year: undated ? latestYear(now) : coming && on ? Number(on.slice(0, 4)) : film.year,
      out_on: on,
      coming,
      origin_language: film.origin_language || catalogLanguage(box?.language),
      directors: box?.directors.length ? box.directors : names(item, 'P57', 3),
      actors: box?.actors.length ? box.actors : names(item, 'P161', 5),
      music: box?.music.length ? box.music : names(item, 'P86', 2)
    }
  })
}
