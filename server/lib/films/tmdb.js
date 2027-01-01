// A small client for the TMDB API (themoviedb.org), for the films typed into "My top 10 of 2026" (tmdbFilms.js).
// Posters have their own TMDB code (tmdbPosters.js). Both read the one key, TMDB_API_KEY: TMDB's short "API Key"
// (sent as api_key) or its long "API Read Access Token" (sent as a Bearer header), whichever was pasted. The key
// stays on the server and never appears in an error message.

const API = 'https://api.themoviedb.org/3'

export class TmdbError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'TmdbError'
    this.status = status
  }
}

/** The long Read Access Token is a JWT (three parts with dots); the short API Key is 32 hex letters. */
export const isReadToken = (key) => String(key || '').split('.').length === 3

/**
 * A TMDB client, or null without a key. `get(path, params)` answers TMDB's JSON, null for "not found", and throws a
 * TmdbError when TMDB can't be reached or refuses (bad key, too many requests).
 */
export function createTmdbClient({ key = null, fetchImpl = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const value = String(key || '').trim()
  if (!value) return null
  const token = isReadToken(value)
  async function get(path, params = {}) {
    const query = new URLSearchParams(params)
    if (!token) query.set('api_key', value)
    const headers = { accept: 'application/json', ...(token ? { authorization: `Bearer ${value}` } : {}) }
    let res
    try {
      res = await fetchImpl(`${API}${path}?${query}`, { headers, signal: AbortSignal.timeout(timeoutMs) })
    } catch (error) {
      throw new TmdbError(`TMDB unreachable: ${error?.name || 'error'}`)
    }
    if (res.status === 404) return null
    const body = await res.json().catch(() => null)
    if (!res.ok || !body) throw new TmdbError(`TMDB refused (${res.status})`, res.status)
    return body
  }
  return { get }
}
