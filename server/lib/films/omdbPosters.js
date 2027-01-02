// Film posters: from TMDB when there is a key for it (tmdbPosters.js), then from the OMDb API (omdbapi.com).
//
// Their answer for a film includes a link to its poster image. The API keys must never reach the apps, so they load
// posters from our own signed URL (/api/v1/posters/tt0000000.jpg?s=…): the server looks the film up once, keeps the
// poster link in the film_posters table (a free OMDb key allows 1,000 lookups a day), fetches the image, keeps a small
// in-memory copy and lets phones cache it for a month. The signature keeps the route from becoming an open proxy for
// any film. A film without an IMDb id goes by our own number (f3010), and only TMDB can be asked about it. Unconfigured
// (no key) or switched off (TMDB_POSTERS=off, OMDB_POSTERS=off), every film falls back to the public-domain poster or
// the typographic poster the apps draw themselves.
import crypto from 'node:crypto'
import { createTmdb, isTmdbPicture, TMDB_KEEPS_MS } from './tmdbPosters.js'

const IMDB_ID = /^tt\d{5,10}$/
const OUR_ID = /^f\d{1,9}$/
// Poster links OMDb gives point at IMDb's image host; nothing else is fetched.
const IMAGE_HOST = /(^|\.)(media-amazon\.com|ssl-images-amazon\.com|media-imdb\.com)$/
const POSTER_WIDTH = 600 // OMDb links are 300px wide; the image host serves any width from the same link
const MAX_CACHED = 250 // ~60 KB each: ~15 MB at most
const MISSING_FOR_MS = 24 * 60 * 60 * 1000 // in memory: a film without a poster isn't looked up again for a day
const RECHECK_MISSING_MS = 3 * 24 * 60 * 60 * 1000 // stored: asked again after three days; an announced film gets its poster any day
const RECHECK_OMDB_MS = 30 * 24 * 60 * 60 * 1000 // a poster OMDb gave: TMDB is asked whether it has one
const FETCH_TIMEOUT_MS = 8000

let config = null
const images = new Map() // poster id (an IMDb id, or ours) -> { body, type }, oldest first (LRU)
const missing = new Map() // poster id -> time it was found missing
const inflight = new Map() // poster id -> promise, so a burst of requests makes one lookup

/** A store for poster links that lives only as long as the process (tests, local runs without a database). */
export function memoryPosterStore() {
  const rows = new Map()
  return {
    rows,
    films: new Map(),
    async film(id) { return this.films.get(id) || null },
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
  return Boolean(config)
}

export function omdbPostersEnabled() {
  return Boolean(config)
}

export function isImdbId(value) {
  return typeof value === 'string' && IMDB_ID.test(value)
}

/** What a poster is asked for by: a film's IMDb id, or "f" and our own number for it. */
export const isPosterId = (value) => isImdbId(value) || (typeof value === 'string' && OUR_ID.test(value))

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

const addressOf = (posterId) => `${config.baseUrl}/api/v1/posters/${posterId}.jpg?s=${posterSignature(posterId)}`

/** The app-facing poster URL for an IMDb id, or null when posters are off or the id is unusable. */
export function omdbPosterUrl(imdbId) {
  return config && isImdbId(imdbId) ? addressOf(imdbId) : null
}

/** The same for a film without an IMDb id, by our own number for it. Null without TMDB: nobody else can be asked by name. */
export function namedPosterUrl(filmId) {
  return config?.tmdb && isPosterId(`f${filmId}`) ? addressOf(`f${filmId}`) : null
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
  url.pathname = url.pathname.replace(/_SX\d+(\.jpg)$/i, `_SX${POSTER_WIDTH}$1`)
  return url.toString()
}

const fail = (message, status) => Object.assign(new Error(message), { status })

// OMDb's answer for one film: its poster link, or null when it has none. Throws on a bad key or a used-up quota.
async function lookUpPosterLink(imdbId) {
  const url = `https://www.omdbapi.com/?i=${imdbId}&apikey=${encodeURIComponent(config.apiKey)}`
  const res = await config.fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  const body = await res.json().catch(() => null)
  if (body?.Response === 'False') {
    if (/not found|incorrect imdb id/i.test(String(body.Error))) return null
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

// TMDB first, then OMDb. Throws when nobody could say.
async function findLink(posterId) {
  const fromTmdb = await askTmdb(posterId)
  if (fromTmdb) return fromTmdb
  const fromOmdb = config.apiKey && isImdbId(posterId) ? posterImageUrl(await lookUpPosterLink(posterId)) : null
  if (!fromOmdb && fromTmdb === undefined) throw fail('TMDB could not be asked', 503)
  return fromOmdb
}

// How long a stored answer holds: "nobody has one", a few days; TMDB's, as long as its rules allow and not once it is switched
// off; OMDb's, until TMDB is asked too.
function holds(link, age) {
  if (!link) return age < RECHECK_MISSING_MS
  if (isTmdbPicture(new URL(link))) return Boolean(config.tmdb) && age < TMDB_KEEPS_MS
  return !config.tmdb || age < RECHECK_OMDB_MS
}

async function resolvePoster(imdbId, now) {
  const row = await storedLink(imdbId)
  const stored = posterImageUrl(row?.source_url)
  const age = row ? now - Date.parse(row.checked_at) : 0
  let link = stored
  if (row?.source_url && !stored) {
    // A stored link that isn't on a picture host is never fetched, whoever wrote it there.
    await storeLink(imdbId, null, now)
  } else if (!row || !holds(stored, age)) {
    try {
      link = await findLink(imdbId)
      await storeLink(imdbId, link, now)
    } catch (error) {
      // While nobody answers, the poster we have is better than none.
      if (!stored || tooOld(stored, age)) throw error
    }
  }
  if (!link) return null
  const image = await fetchImage(link)
  if (!image) await storeLink(imdbId, null, now) // the link went stale: look the film up again in a few days
  return image
}

/**
 * The poster image for a film, by its poster id: { body, type }, or null when nobody has one. Throws when they or the
 * image host can't be reached or refuse (bad key, quota), so the caller answers with a temporary error.
 */
export async function getOmdbPoster(imdbId, now = Date.now()) {
  if (!config || !isPosterId(imdbId)) return null
  const cached = images.get(imdbId)
  if (cached) {
    images.delete(imdbId)
    images.set(imdbId, cached)
    return cached
  }
  const missedAt = missing.get(imdbId)
  if (missedAt && now - missedAt < MISSING_FOR_MS) return null
  if (!inflight.has(imdbId)) {
    const request = resolvePoster(imdbId, now)
      .then((image) => {
        if (image) {
          missing.delete(imdbId)
          images.set(imdbId, image)
          while (images.size > MAX_CACHED) images.delete(images.keys().next().value)
        } else {
          missing.set(imdbId, now)
        }
        return image
      })
      .finally(() => inflight.delete(imdbId))
    inflight.set(imdbId, request)
  }
  return inflight.get(imdbId)
}
