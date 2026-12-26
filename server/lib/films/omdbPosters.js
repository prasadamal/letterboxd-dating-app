// Film posters found through the OMDb API (omdbapi.com).
//
// OMDb's answer for a film (by IMDb id) includes a link to its poster image. The API key must never reach the
// apps, so they load posters from our own signed URL (/api/v1/posters/tt0000000.jpg?s=…): the server looks the
// film up once, keeps the poster link in the film_posters table (a free key allows 1,000 lookups a day), fetches
// the image, keeps a small in-memory copy and lets phones cache it for a month. The signature keeps the route
// from becoming an open proxy for any IMDb id. Unconfigured (no key) or switched off (OMDB_POSTERS=off), every
// film falls back to the public-domain poster or the typographic poster the apps draw themselves.
import crypto from 'node:crypto'

const IMDB_ID = /^tt\d{5,10}$/
// Poster links OMDb gives point at IMDb's image host; nothing else is fetched.
const IMAGE_HOST = /(^|\.)(media-amazon\.com|ssl-images-amazon\.com|media-imdb\.com)$/
const POSTER_WIDTH = 600 // OMDb links are 300px wide; the image host serves any width from the same link
const MAX_CACHED = 250 // ~60 KB each: ~15 MB at most
const MISSING_FOR_MS = 24 * 60 * 60 * 1000 // in memory: a film without a poster isn't looked up again for a day
const RECHECK_MISSING_MS = 30 * 24 * 60 * 60 * 1000 // stored: OMDb is asked again after 30 days
const FETCH_TIMEOUT_MS = 8000

let config = null
const images = new Map() // imdb id -> { body, type }, oldest first (LRU)
const missing = new Map() // imdb id -> time it was found missing
const inflight = new Map() // imdb id -> promise, so a burst of requests makes one lookup

/** A store for poster links that lives only as long as the process (tests, local runs without a database). */
export function memoryPosterStore() {
  const rows = new Map()
  return {
    rows,
    async get(imdbId) { return rows.get(imdbId) || null },
    async put(imdbId, sourceUrl, checkedAt = new Date()) { rows.set(imdbId, { source_url: sourceUrl, checked_at: checkedAt.toISOString() }) }
  }
}

/** Turns OMDb posters on. Left unconfigured (as in most tests), poster URLs are never generated. */
export function configureOmdbPosters({ apiKey, baseUrl, secret, previousSecret = null, enabled = true, store = memoryPosterStore(), fetchImpl = globalThis.fetch, logger = null } = {}) {
  config = apiKey && baseUrl && secret && enabled ? { apiKey, baseUrl: baseUrl.replace(/\/+$/, ''), secret, previousSecret, store, fetchImpl, logger } : null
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

export function posterSignature(imdbId, secret = config?.secret) {
  return crypto.createHmac('sha256', String(secret)).update(`omdb-poster:${imdbId}`).digest('base64url').slice(0, 16)
}

function sameSignature(given, expected) {
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

// New links are signed with the current secret; links signed with the previous one (JWT_SECRET, before
// POSTER_SIGNING_SECRET was set) still work, so posters phones have cached don't break.
export function validPosterSignature(imdbId, signature) {
  if (!config || !isImdbId(imdbId) || typeof signature !== 'string') return false
  const given = Buffer.from(signature)
  if (sameSignature(given, Buffer.from(posterSignature(imdbId)))) return true
  return Boolean(config.previousSecret) && sameSignature(given, Buffer.from(posterSignature(imdbId, config.previousSecret)))
}

/** The app-facing poster URL for an IMDb id, or null when OMDb posters are off or the id is unusable. */
export function omdbPosterUrl(imdbId) {
  if (!config || !isImdbId(imdbId)) return null
  return `${config.baseUrl}/api/v1/posters/${imdbId}.jpg?s=${posterSignature(imdbId)}`
}

/** A usable https link on IMDb's image host, asked for at POSTER_WIDTH; anything else is null. */
export function posterImageUrl(link) {
  let url
  try {
    url = new URL(String(link))
  } catch {
    return null
  }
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

async function resolvePoster(imdbId, now) {
  const row = await storedLink(imdbId)
  const fresh = row && now - Date.parse(row.checked_at) < RECHECK_MISSING_MS
  if (row && row.source_url === null && fresh) return null
  let link = row?.source_url || null
  if (!link) {
    link = posterImageUrl(await lookUpPosterLink(imdbId))
    await storeLink(imdbId, link, now)
    if (!link) return null
  }
  // A stored link that isn't on the picture host is never fetched, whoever wrote it there.
  const address = posterImageUrl(link)
  const image = address ? await fetchImage(address) : null
  if (!image) await storeLink(imdbId, null, now) // the link went stale: look the film up again in 30 days
  return image
}

/**
 * The poster image for an IMDb id: { body, type }, or null when OMDb has none. Throws when OMDb or the image
 * host can't be reached or refuses (bad key, quota), so the caller answers with a temporary error.
 */
export async function getOmdbPoster(imdbId, now = Date.now()) {
  if (!config || !isImdbId(imdbId)) return null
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
