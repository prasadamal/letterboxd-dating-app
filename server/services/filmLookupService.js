// Brings films the database doesn't have yet in from Wikidata, then they stay in the database.
// The search route always reads the database; this only adds rows. Rules, so Wikidata is asked
// rarely and the app never depends on it:
// - a search key is sent at most once per refresh period (default 30 days), remembered in the database;
// - identical searches at the same moment share one request (set synchronously, before any await);
// - at most `perMinute` requests per server and `perUserPerMinute` per member;
// - a rate limit pauses lookups (Retry-After, else one minute); other failures pause them for five seconds,
//   doubling to a minute while they go on, so one slow answer doesn't stop the next search;
// - a search that found nothing is asked again after `emptyRefreshDays`: new films come out every week;
// - a member who is still typing: a search is sent only once they pause (`settleMs`), and never when they have
//   already typed on, so "thug", "thugs", "thugs of" cost nothing;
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
  emptyRefreshDays = 3,
  cooldownMs = MINUTE,
  settleMs = 0,
  name = 'Wikidata',
  log = (message) => console.warn(message)
}) {
  const inFlight = new Map()
  const recent = []
  const recentByUser = new Map()
  let pausedUntil = 0
  let failures = 0
  // What each member typed last, with a way to let go of the search before it.
  const typing = new Map()
  // Searches this server already has the answer to, so asking again costs nothing: key → when it goes stale.
  const answered = new Map()

  /** Nothing new can come of this search for now: it was answered, or it is too short to ask. */
  function knows(query) {
    const key = lookupKey(query)
    if (!enabled || !key) return true
    return (answered.get(key) || 0) > now()
  }
  function remember(key, found, at = now()) {
    if (answered.size > 5000) answered.clear()
    answered.set(key, at + (found === 0 ? emptyRefreshDays : refreshDays) * DAY)
  }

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

  /** The member searched for something else: a search of theirs still waiting for a pause is dropped. */
  function typed(userId, query) {
    const key = lookupKey(query)
    const waiting = typing.get(userId)
    if (waiting && waiting.key !== key) waiting.settle(false)
  }

  // True once the member has paused on this search, false as soon as they type on.
  function settled(userId, key) {
    const before = typing.get(userId)
    // The app asking again for the same search joins the wait.
    if (before?.key === key) return before.promise
    if (before) before.settle(false)
    const entry = { key }
    entry.promise = new Promise((resolve) => {
      const timer = setTimeout(() => entry.settle(true), settleMs)
      entry.settle = (still) => {
        clearTimeout(timer)
        if (typing.get(userId) === entry) typing.delete(userId)
        resolve(still)
      }
      typing.set(userId, entry)
    })
    return entry.promise
  }

  async function run(key, userId, options) {
    let prior
    try {
      prior = await getLookup(key)
    } catch {
      return { status: 'unavailable', imported: 0 }
    }
    const lookedUpAt = prior ? Date.parse(prior.looked_up_at) : NaN
    // A film of ours that Wikidata didn't know (`film`) isn't asked about again every few days, only a new search is.
    const days = prior?.found === 0 && !options?.film ? emptyRefreshDays : refreshDays
    if (Number.isFinite(lookedUpAt) && now() - lookedUpAt < days * DAY) {
      remember(key, prior.found, lookedUpAt)
      return { status: 'cached', imported: 0, found: prior.found, lookedUpAt }
    }
    if (!withinLimits(userId)) return { status: 'limited', imported: 0 }

    let films
    try {
      films = await fetchFilms(key, options)
      failures = 0
    } catch (error) {
      if (error?.status === 429 || error?.status >= 500 || !error?.status) {
        failures += 1
        const pause = error?.status === 429 ? cooldownMs : Math.min(cooldownMs, 5000 * 2 ** (failures - 1))
        pausedUntil = now() + (error?.retryAfterMs || pause)
      }
      log(`${name} film lookup failed (${error?.status || error?.name || 'error'}); showing stored films only`)
      return { status: 'unavailable', imported: 0 }
    }

    let ids = []
    try {
      if (films.length) ids = await importFilms(films, options)
    } catch (error) {
      log(`Storing ${name} films failed (${error?.code || error?.name || 'error'})`)
      return { status: 'unavailable', imported: 0 }
    }
    // Remembered only after the films are stored; a failure to remember just allows one more lookup later.
    await Promise.resolve()
      .then(() => saveLookup(key, ids.length))
      .catch(() => null)
    remember(key, ids.length)
    return { status: 'imported', imported: ids.length }
  }

  function start(key, userId, options) {
    const pending = inFlight.get(key)
    if (pending) return pending
    if (now() < pausedUntil) return Promise.resolve({ status: 'paused', imported: 0 })
    const promise = run(key, userId, options).finally(() => inFlight.delete(key))
    inFlight.set(key, promise)
    return promise
  }

  // Returns { status: 'skipped' | 'superseded' | 'paused' | 'cached' | 'limited' | 'unavailable' | 'imported', imported },
  // and with 'cached' also { found, lookedUpAt }: what that earlier lookup brought, and when.
  // `immediately: true` skips the wait for a pause in typing; other options go to fetchFilms and importFilms.
  function lookup(query, userId, { immediately = settleMs === 0, ...options } = {}) {
    const key = lookupKey(query)
    if (!enabled || !key) return Promise.resolve({ status: 'skipped', imported: 0 })
    if (immediately || inFlight.has(key)) return start(key, userId, options)
    return settled(userId, key).then((still) => (still ? start(key, userId, options) : { status: 'superseded', imported: 0 }))
  }

  return { lookup, typed, knows }
}
