// Brings films the database doesn't have yet in from Wikidata, then they stay in the database.
// The search route always reads the database; this only adds rows. Rules, so Wikidata is asked
// rarely and the app never depends on it:
// - a search key is sent at most once per refresh period (default 30 days), remembered in the database;
// - identical searches at the same moment share one request (set synchronously, before any await);
// - at most `perMinute` requests per server and `perUserPerMinute` per member;
// - a rate limit or outage pauses lookups (Retry-After, else one minute);
// - any failure just means the member sees the films already stored. Failed lookups are not remembered,
//   so the same search can try again later.
import { lookupKey } from '../lib/films/wikidataSearch.js'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

export function createFilmLookup({
  fetchFilms,
  importFilms,
  getLookup,
  saveLookup,
  enabled = true,
  now = Date.now,
  perMinute = 20,
  perUserPerMinute = 6,
  refreshDays = 30,
  cooldownMs = MINUTE,
  log = (message) => console.warn(message)
}) {
  const inFlight = new Map()
  const recent = []
  const recentByUser = new Map()
  let pausedUntil = 0

  function withinLimits(userId) {
    const since = now() - MINUTE
    while (recent.length && recent[0] <= since) recent.shift()
    for (const [user, times] of recentByUser) {
      const kept = times.filter((t) => t > since)
      if (kept.length) recentByUser.set(user, kept)
      else recentByUser.delete(user)
    }
    const mine = recentByUser.get(userId) || []
    if (recent.length >= perMinute || mine.length >= perUserPerMinute) return false
    recent.push(now())
    recentByUser.set(userId, [...mine, now()])
    return true
  }

  async function run(key, userId) {
    let prior
    try {
      prior = await getLookup(key)
    } catch {
      return { status: 'unavailable', imported: 0 }
    }
    const lookedUpAt = prior ? Date.parse(prior.looked_up_at) : NaN
    if (Number.isFinite(lookedUpAt) && now() - lookedUpAt < refreshDays * DAY) return { status: 'cached', imported: 0 }
    if (!withinLimits(userId)) return { status: 'limited', imported: 0 }

    let films
    try {
      films = await fetchFilms(key)
    } catch (error) {
      if (error?.status === 429 || error?.status >= 500 || !error?.status) {
        pausedUntil = now() + (error?.retryAfterMs || cooldownMs)
      }
      log(`Wikidata film lookup failed (${error?.status || error?.name || 'error'}); showing stored films only`)
      return { status: 'unavailable', imported: 0 }
    }

    let ids = []
    try {
      if (films.length) ids = await importFilms(films)
    } catch (error) {
      log(`Storing Wikidata films failed (${error?.code || error?.name || 'error'})`)
      return { status: 'unavailable', imported: 0 }
    }
    // Remembered only after the films are stored; a failure to remember just allows one more lookup later.
    await Promise.resolve()
      .then(() => saveLookup(key, ids.length))
      .catch(() => null)
    return { status: 'imported', imported: ids.length }
  }

  // Returns { status: 'skipped' | 'paused' | 'cached' | 'limited' | 'unavailable' | 'imported', imported }.
  function lookup(query, userId) {
    const key = lookupKey(query)
    if (!enabled || !key) return Promise.resolve({ status: 'skipped', imported: 0 })
    const pending = inFlight.get(key)
    if (pending) return pending
    if (now() < pausedUntil) return Promise.resolve({ status: 'paused', imported: 0 })
    const promise = run(key, userId).finally(() => inFlight.delete(key))
    inFlight.set(key, promise)
    return promise
  }

  return { lookup }
}
