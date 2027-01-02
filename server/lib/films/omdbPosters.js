// Film posters: from TMDB when there is a key for it (tmdbPosters.js), then from the OMDb API (omdbapi.com).
//
// Their answer for a film includes a link to its poster image. The API keys must never reach the apps, so they load
// posters from our own signed URL (/api/v1/posters/tt0000000.jpg?s=…): the server looks the film up once, keeps the
// poster link in the film_posters table (a free OMDb key allows 1,000 lookups a day; services/posterAheadService.js does it
// before anybody asks), fetches the image in the width asked for (&w=780), keeps a small in-memory copy and lets phones
// cache it for a month. The signature keeps the route from becoming an open proxy for
// any film. A film without an IMDb id goes by our own number (f3010), and only TMDB can be asked about it. One whose poster
// was chosen in the admin app goes by c3010, and its address has the number of the choice (&v=2), so that a phone that has
// kept the picture before asks again. Unconfigured
// (no key) or switched off (TMDB_POSTERS=off, OMDB_POSTERS=off), every film falls back to the public-domain poster or
// the typographic poster the apps draw themselves.
import crypto from 'node:crypto'
import { runInBackground } from '../host.js'
import { createTmdb, isTmdbPicture, TMDB_KEEPS_MS, tmdbPictureAt } from './tmdbPosters.js'

const IMDB_ID = /^tt\d{5,10}$/
const OUR_ID = /^f\d{1,9}$/
const CHOSEN_ID = /^c\d{1,9}$/
// Poster links OMDb gives point at IMDb's image host; nothing else is fetched.
const IMAGE_HOST = /(^|\.)(media-amazon\.com|ssl-images-amazon\.com|media-imdb\.com)$/
const POSTER_WIDTH = 600 // OMDb links are 300 or 380px wide; the image host serves any width from the same link
/** The widths a poster can be asked for in (&w=…); the app takes the one that fits the place (mobile/lib/posterSize.ts). */
export const POSTER_WIDTHS = [185, 342, 500, 780]
const USUAL_WIDTH = 500
const MAX_CACHED = 200 // ~80 KB each: ~16 MB at most
const MISSING_FOR_MS = 24 * 60 * 60 * 1000 // in memory: a film without a poster isn't looked up again for a day
const RECHECK_MISSING_MS = 3 * 24 * 60 * 60 * 1000 // stored: asked again after three days; an announced film gets its poster any day
const RECHECK_OMDB_MS = 30 * 24 * 60 * 60 * 1000 // a poster OMDb gave: TMDB is asked whether it has one
// Whatever was found, or not found, before this was mostly looked up without TMDB, and never with subtitles: asked once more.
const ASKED_ANEW_SINCE = Date.parse('2027-01-02T04:35:00Z')
const FETCH_TIMEOUT_MS = 8000

let config = null
const images = new Map() // poster id (an IMDb id, or ours) and width -> { body, type }, oldest first (LRU)
const missing = new Map() // poster id -> time it was found missing
const inflight = new Map() // poster id and width -> promise, so a burst of requests makes one download
const lookups = new Map() // poster id -> promise, and one lookup

/** A store for poster links that lives only as long as the process (tests, local runs without a database). */
export function memoryPosterStore() {
  const rows = new Map()
  return {
    rows,
    films: new Map(),
    async film(id) { return this.films.get(id) || null },
    chosen: async () => null,
    async get(imdbId) { return rows.get(imdbId) || null },
    async put(imdbId, sourceUrl, checkedAt = new Date()) { rows.set(imdbId, { source_url: sourceUrl, checked_at: checkedAt.toISOString() }) }
  }
}

/**
 * Turns posters on: `apiKey` is OMDb's, `tmdbKey` TMDB's, and one is enough. Left unconfigured (as in most tests), poster URLs
 * are never generated.
 */
export function configureOmdbPosters({ apiKey, tmdbKey, baseUrl, secret, previousSecret = null, enabled = true, tmdbEnabled = true, store = memoryPosterStore(), fetchImpl = globalThis.fetch, logger = null } = {}) {
  const omdb = enabled ? apiKey : null
  const tmdb = tmdbKey && tmdbEnabled ? createTmdb({ key: tmdbKey, fetchImpl }) : null
  config = (omdb || tmdb) && baseUrl && secret ? { apiKey: omdb, tmdb, baseUrl: baseUrl.replace(/\/+$/, ''), secret, previousSecret, store, fetchImpl, logger } : null
  images.clear()
  missing.clear()
  inflight.clear()
  lookups.clear()
  return Boolean(config)
}

export function omdbPostersEnabled() {
  return Boolean(config)
}

export const tmdbPostersEnabled = () => Boolean(config?.tmdb)

export function isImdbId(value) {
  return typeof value === 'string' && IMDB_ID.test(value)
}

/** What a poster is asked for by: a film's IMDb id, "f" and our own number for it, or "c" and that number: the chosen one. */
export const isPosterId = (value) => isImdbId(value) || (typeof value === 'string' && (OUR_ID.test(value) || CHOSEN_ID.test(value)))

export function posterSignature(imdbId, secret = config?.secret) {
  return crypto.createHmac('sha256', String(secret)).update(`omdb-poster:${imdbId}`).digest('base64url').slice(0, 16)
}

function sameSignature(given, expected) {
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

// New links are signed with the current secret; links signed with the previous one (JWT_SECRET, before
// POSTER_SIGNING_SECRET was set) still work, so posters phones have cached don't break.
export function validPosterSignature(imdbId, signature) {
  if (!config || !isPosterId(imdbId) || typeof signature !== 'string') return false
  const given = Buffer.from(signature)
  if (sameSignature(given, Buffer.from(posterSignature(imdbId)))) return true
  return Boolean(config.previousSecret) && sameSignature(given, Buffer.from(posterSignature(imdbId, config.previousSecret)))
}

const addressOf = (posterId, version = 0) => `${config.baseUrl}/api/v1/posters/${posterId}.jpg?s=${posterSignature(posterId)}${version ? `&v=${version}` : ''}&w=${USUAL_WIDTH}`

/** The same poster for a place that is as wide as the phone. Any other address stays as it is. */
export const largePoster = (address) => (address ? address.replace(/(\/posters\/[a-z]+\d+\.jpg\?s=[\w-]+(?:&v=\d+)?&w=)\d+$/, `$1${POSTER_WIDTHS.at(-1)}`) : address)

/** The width in a request (?w=780): one of ours, or the usual one. */
export const posterWidth = (value) => (POSTER_WIDTHS.includes(Number(value)) ? Number(value) : USUAL_WIDTH)

/** The number of the choice in a request (?v=2), 0 without. */
export const posterVersion = (value) => (/^\d{1,6}$/.test(String(value ?? '')) ? Number(value) : 0)

/** The app-facing poster URL for an IMDb id, or null when posters are off or the id is unusable. */
export function omdbPosterUrl(imdbId) {
  return config && isImdbId(imdbId) ? addressOf(imdbId) : null
}

/** The same for a film without an IMDb id, by our own number for it. Null without TMDB: nobody else can be asked by name. */
export function namedPosterUrl(filmId) {
  return config?.tmdb && isPosterId(`f${filmId}`) ? addressOf(`f${filmId}`) : null
}

/** The address of a poster chosen by hand (`link`, its `version`), or null when its source is switched off. */
export function chosenPosterUrl(filmId, link, version) {
  const usable = config && posterImageUrl(link)
  return usable && (config.tmdb || !isTmdbPicture(new URL(usable))) ? addressOf(`c${filmId}`, version) : null
}

/** A usable https link on TMDB's or IMDb's image host (there at POSTER_WIDTH); anything else is null. */
export function posterImageUrl(link) {
  let url
  try {
    url = new URL(String(link))
  } catch {
    return null
  }
  if (isTmdbPicture(url)) return url.toString()
  if (url.protocol !== 'https:' || !IMAGE_HOST.test(url.hostname)) return null
  // "…._V1_SX300.jpg", and since December 2026 "…._V1_QL75_UX380_CR0,0,380,562_.jpg": what follows _V1_ is how it is cut.
  url.pathname = url.pathname.replace(/(\._V1_)[^/]*(\.jpg)$/i, `$1SX${POSTER_WIDTH}$2`)
  return url.toString()
}

/** The address that picture has in this width. */
function pictureAt(link, width) {
  return isTmdbPicture(new URL(link)) ? tmdbPictureAt(link, width) : link.replace(new RegExp(`_SX${POSTER_WIDTH}(\\.jpg)$`, 'i'), `_SX${width}$1`)
}

const fail = (message, status) => Object.assign(new Error(message), { status })

// OMDb's answer for one film: its poster link, or null when it has none. Throws on a bad key or a used-up quota.
async function lookUpPosterLink(imdbId) {
  const url = `https://www.omdbapi.com/?i=${imdbId}&apikey=${encodeURIComponent(config.apiKey)}`
  const res = await config.fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  const body = await res.json().catch(() => null)
  if (body?.Response === 'False') {
    // "Error getting data." is what it says about an id it doesn't have, as most announced films'.
    if (/not found|incorrect imdb id|error getting data/i.test(String(body.Error))) return null
    throw fail(`OMDb lookup refused: ${String(body.Error).slice(0, 80)}`, res.status) // invalid key, limit reached
  }
  if (!res.ok || !body) throw fail(`OMDb lookup failed (${res.status})`, res.status)
  return body.Poster && body.Poster !== 'N/A' ? body.Poster : null
}

async function fetchImage(link) {
  const res = await config.fetchImpl(link, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  if (res.status === 404 || res.status === 410) return null
  const type = String(res.headers.get('content-type') || '')
  if (!res.ok || !type.startsWith('image/')) throw fail(`Poster image request failed (${res.status})`, res.status)
  return { body: Buffer.from(await res.arrayBuffer()), type }
}

async function storedLink(imdbId) {
  try {
    return await config.store.get(imdbId)
  } catch (error) {
    config.logger?.warn('Poster link read failed', { imdbId, error: error.message })
    return null
  }
}

async function storeLink(imdbId, link, now) {
  try {
    await config.store.put(imdbId, link, new Date(now))
  } catch (error) {
    config.logger?.warn('Poster link write failed', { imdbId, error: error.message })
  }
}

// TMDB's poster; `undefined` when it couldn't be asked, so that "it has none" is never stored by mistake.
async function askTmdb(posterId) {
  if (!config.tmdb) return null
  try {
    if (isImdbId(posterId)) return await config.tmdb.byImdbId(posterId)
    const film = await config.store.film(Number(posterId.slice(1)))
    return film ? await config.tmdb.byName(film) : null
  } catch (error) {
    config.logger?.warn('TMDB poster lookup failed', { posterId, status: error.status, error: error.message })
    return undefined
  }
}

// Theirs is never kept longer than six months, whatever happens.
const tooOld = (link, age) => isTmdbPicture(new URL(link)) && (!config.tmdb || age > TMDB_KEEPS_MS + 10 * 24 * 60 * 60 * 1000)

// TMDB first, then OMDb. Throws when nobody could say. `waits`: nobody is looking, so while TMDB is away OMDb's lookups for the
// day aren't spent in its place.
async function findLink(posterId, { waits = false } = {}) {
  const fromTmdb = await askTmdb(posterId)
  if (fromTmdb) return fromTmdb
  if (waits && fromTmdb === undefined) throw fail('TMDB could not be asked', 503)
  let fromOmdb = null
  try {
    if (config.apiKey && isImdbId(posterId)) fromOmdb = posterImageUrl(await lookUpPosterLink(posterId))
  } catch (error) {
    if (!waits) throw error
    // TMDB has none, and OMDb doesn't say: what it gave before stays, and the next film gets its turn.
    config.logger?.warn('OMDb poster lookup failed', { posterId, status: error.status, error: error.message })
    const before = posterImageUrl((await storedLink(posterId))?.source_url)
    fromOmdb = before && !isTmdbPicture(new URL(before)) ? before : null
  }
  if (!fromOmdb && fromTmdb === undefined) throw fail('TMDB could not be asked', 503)
  return fromOmdb
}

// How long a stored answer holds: "nobody has one", a few days; TMDB's, as long as its rules allow and not once it is switched
// off; OMDb's, until TMDB is asked too.
function holds(link, checkedAt, now) {
  const age = now - checkedAt
  if (link && isTmdbPicture(new URL(link))) return Boolean(config.tmdb) && age < TMDB_KEEPS_MS
  if (config.tmdb && checkedAt < ASKED_ANEW_SINCE) return false
  return link ? !config.tmdb || age < RECHECK_OMDB_MS : age < RECHECK_MISSING_MS
}

/** Whether what is stored about a film's poster is good for now. `row`: source_url and checked_at, or nothing at all. */
export function posterKnown(row, now = Date.now()) {
  if (!row) return false
  const link = posterImageUrl(row.source_url)
  return link || !row.source_url ? holds(link, Date.parse(row.checked_at), now) : false
}

// Asks for the film's poster link and keeps it. Answers as soon as it is found; `kept` is through when it is stored.
function lookUp(posterId, now, { keep = true } = {}) {
  if (!lookups.has(posterId)) {
    const asked = findLink(posterId)
      .then((link) => {
        if (link) missing.delete(posterId)
        return { link, kept: keep ? storeLink(posterId, link, now) : Promise.resolve() }
      })
      .finally(() => lookups.delete(posterId))
    lookups.set(posterId, asked)
  }
  return lookups.get(posterId)
}

/** Finds a film's poster before anybody asks for it, by its poster id. Throws when nobody could say. */
export async function findPosterAhead(posterId, now = Date.now()) {
  if (!config || !isPosterId(posterId)) return null
  const link = await findLink(posterId, { waits: true })
  if (link) missing.delete(posterId)
  await storeLink(posterId, link, now)
  return link
}

// The picture chosen by hand. Gone at its source: none, and the daily look for posters goes back to the automatic one.
async function chosenPicture(posterId, width) {
  const link = posterImageUrl(await config.store.chosen(Number(posterId.slice(1))))
  if (!link || (isTmdbPicture(new URL(link)) && !config.tmdb)) return null
  const image = await fetchImage(pictureAt(link, width))
  return image && { ...image, lasting: true }
}

/** Whether a chosen picture is still there. Throws when nobody could say. */
export const chosenPictureThere = async (posterId) => Boolean(await chosenPicture(posterId, POSTER_WIDTHS[0]))

/** All there is to choose from for a film: [{ from, link, preview, language, width, height }]. `tmdbId`: that film's instead. */
export async function posterChoices(film, { imdbId = null, tmdbId = null } = {}) {
  if (!config) return { tmdbId: null, choices: [], failed: [] }
  const failed = []
  const ask = (name, promise) => promise.catch((error) => (failed.push(name), config.logger?.warn('Poster choices failed', { name, error: error.message }), null))
  const [tmdb, omdb] = await Promise.all([
    config.tmdb ? ask('TMDB', config.tmdb.choices(film, { imdbId, tmdbId })) : null,
    config.apiKey && isImdbId(imdbId) ? ask('OMDb', lookUpPosterLink(imdbId)) : null
  ])
  const fromOmdb = posterImageUrl(omdb)
  return {
    tmdbId: tmdb?.id || null,
    failed,
    choices: [
      ...(fromOmdb ? [{ from: 'OMDb', link: fromOmdb, preview: pictureAt(fromOmdb, 342), language: null, width: null, height: null }] : []),
      ...(tmdb?.posters || []).map((one) => ({ from: 'TMDB', ...one, preview: tmdbPictureAt(one.link, 342) }))
    ]
  }
}

async function resolvePoster(imdbId, now, width) {
  const row = await storedLink(imdbId)
  const stored = posterImageUrl(row?.source_url)
  const age = row ? now - Date.parse(row.checked_at) : 0
  let link = stored
  let kept = null
  let lasting = true
  if (row?.source_url && !stored) {
    // A stored link that isn't on a picture host is never fetched, whoever wrote it there.
    await storeLink(imdbId, null, now)
  } else if (!posterKnown(row, now)) {
    if (stored && !tooOld(stored, age)) {
      // Nobody waits for a better one: this is shown now, and the next time it is the new one.
      lasting = false
      runInBackground(lookUp(imdbId, now).then((found) => found.kept))
    } else {
      // Where TMDB isn't asked, a poster another server found there stays in the table.
      const found = await lookUp(imdbId, now, { keep: Boolean(config.tmdb) || !stored || !isTmdbPicture(new URL(stored)) })
      link = found.link
      kept = found.kept
    }
  }
  if (!link) {
    await kept
    return null
  }
  const [image] = await Promise.all([fetchImage(pictureAt(link, width)), kept])
  if (!image) await storeLink(imdbId, null, now) // the link went stale: look the film up again in a few days
  return image && { ...image, lasting }
}

/**
 * The poster image for a film, by its poster id: { body, type, lasting }, or null when nobody has one. `lasting: false`: a
 * better one is being looked for. Throws when they or the image host can't be reached or refuse (bad key, quota), so the
 * caller answers with a temporary error.
 */
export async function getOmdbPoster(imdbId, now = Date.now(), width = USUAL_WIDTH, version = 0) {
  if (!config || !isPosterId(imdbId)) return null
  // Another choice is another picture, also for a copy of the server that has the one before.
  const film = version ? `${imdbId} v${version}` : imdbId
  const key = `${film} ${width}`
  const cached = images.get(key)
  if (cached) {
    images.delete(key)
    images.set(key, cached)
    return cached
  }
  const missedAt = missing.get(film)
  if (missedAt && now - missedAt < MISSING_FOR_MS) return null
  if (!inflight.has(key)) {
    const request = (CHOSEN_ID.test(imdbId) ? chosenPicture(imdbId, width) : resolvePoster(imdbId, now, width))
      .then((image) => {
        if (!image) missing.set(film, now)
        else {
          missing.delete(film)
          if (image.lasting) images.set(key, image)
          while (images.size > MAX_CACHED) images.delete(images.keys().next().value)
        }
        return image
      })
      .finally(() => inflight.delete(key))
    inflight.set(key, request)
  }
  return inflight.get(key)
}
