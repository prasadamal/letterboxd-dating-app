// Film posters from the OMDb Poster API (img.omdbapi.com, a patron-only feature of omdbapi.com).
//
// The API key must never reach the apps, so they load posters from our own signed URL
// (/api/v1/posters/tt0000000.jpg?s=…) and the server fetches from OMDb, keeps a small in-memory copy and
// lets phones cache each image for a month. The signature keeps that route from becoming an open proxy for
// any IMDb id on our OMDb quota. Unconfigured (no key) or switched off (OMDB_POSTERS=off), every film falls
// back to the public-domain poster or the typographic poster the apps draw themselves.
import crypto from 'node:crypto'

const IMDB_ID = /^tt\d{5,10}$/
const POSTER_HEIGHT = 800
const MAX_CACHED = 250 // ~100 KB each: ~25 MB at most
const MISSING_FOR_MS = 24 * 60 * 60 * 1000 // films OMDb has no poster for are asked about again after a day
const FETCH_TIMEOUT_MS = 8000

let config = null
const images = new Map() // imdb id -> { body, type }, oldest first (LRU)
const missing = new Map() // imdb id -> time it was found missing
const inflight = new Map() // imdb id -> promise, so a burst of requests makes one OMDb call

/** Turns OMDb posters on. Left unconfigured (as in tests), poster URLs are never generated. */
export function configureOmdbPosters({ apiKey, baseUrl, secret, enabled = true, fetchImpl = globalThis.fetch } = {}) {
  config = apiKey && baseUrl && secret && enabled ? { apiKey, baseUrl: baseUrl.replace(/\/+$/, ''), secret, fetchImpl } : null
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

export function validPosterSignature(imdbId, signature) {
  if (!config || !isImdbId(imdbId) || typeof signature !== 'string') return false
  const expected = Buffer.from(posterSignature(imdbId))
  const given = Buffer.from(signature)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

/** The app-facing poster URL for an IMDb id, or null when OMDb posters are off or the id is unusable. */
export function omdbPosterUrl(imdbId) {
  if (!config || !isImdbId(imdbId)) return null
  return `${config.baseUrl}/api/v1/posters/${imdbId}.jpg?s=${posterSignature(imdbId)}`
}

function remember(imdbId, image) {
  images.delete(imdbId)
  images.set(imdbId, image)
  while (images.size > MAX_CACHED) images.delete(images.keys().next().value)
}

async function fetchFromOmdb(imdbId) {
  const url = `https://img.omdbapi.com/?apikey=${encodeURIComponent(config.apiKey)}&i=${imdbId}&h=${POSTER_HEIGHT}`
  const res = await config.fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  const type = String(res.headers.get('content-type') || '')
  // OMDb answers a film without a poster with 404 (or an error body that isn't an image).
  if (res.status === 404 || (res.ok && !type.startsWith('image/'))) return null
  if (!res.ok) throw Object.assign(new Error(`OMDb poster request failed (${res.status})`), { status: res.status })
  return { body: Buffer.from(await res.arrayBuffer()), type }
}

/**
 * The poster image for an IMDb id: { body, type }, or null when OMDb has none. Throws when OMDb can't be
 * reached or refuses (bad key, quota), so the caller answers with a temporary error and nothing is cached.
 */
export async function getOmdbPoster(imdbId, now = Date.now()) {
  if (!config || !isImdbId(imdbId)) return null
  const cached = images.get(imdbId)
  if (cached) {
    remember(imdbId, cached)
    return cached
  }
  const missedAt = missing.get(imdbId)
  if (missedAt && now - missedAt < MISSING_FOR_MS) return null
  if (!inflight.has(imdbId)) {
    const request = fetchFromOmdb(imdbId)
      .then((image) => {
        if (image) {
          missing.delete(imdbId)
          remember(imdbId, image)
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
