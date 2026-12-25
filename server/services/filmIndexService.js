// Every stored film, kept in memory for search. Search used to ask the database two to five times per
// letter typed; now the films are read once and matched here, so an answer costs no database read at all
// (a few thousand films are a few megabytes). The list is refreshed in the background every ten
// minutes and right after a search adds films. Several copies of the server run at once and any of them can add
// films: `readAt` tells how old this copy's list is.
import { indexNames, matchTier, prepareQuery, TIER } from '../lib/films/titleMatch.js'

export function createFilmIndex({ loadFilms, ttlMs = 10 * 60_000, now = Date.now, log = (message) => console.warn(message) }) {
  let entries = null
  let expires = 0
  let read = 0
  let loading = null
  let generation = 0
  let loaded = -1

  function load() {
    const mine = generation
    const started = now()
    const promise = loadFilms()
      .then((films) => {
        const fresh = films.map((film) => ({ film, names: indexNames(film) }))
        // An older read that comes in late never replaces a newer one.
        if (mine < loaded) return entries
        loaded = mine
        entries = fresh
        read = started
        expires = now() + ttlMs
        return fresh
      })
      .finally(() => {
        if (loading === promise) loading = null
      })
    loading = promise
    return promise
  }

  /** All films; an old list is used while a new one is on its way. */
  async function all() {
    if (!entries) return loading || load()
    if (now() >= expires && !loading) load().catch((error) => log(`Refreshing the film list failed (${error?.code || error?.name || 'error'})`))
    return entries
  }

  /** Read the films again now (some were just added). */
  async function refresh() {
    generation += 1
    // Not the read already under way: it may have started before the films were stored.
    return load()
  }

  /** When the list in use was read (0: none yet). */
  const readAt = () => read

  function clear() {
    generation += 1
    loaded = generation
    entries = null
    expires = 0
    read = 0
    loading = null
  }

  /** Films whose name matches, best first: [{ film, tier }]. Guesses (typos) only when nothing else matches. */
  async function match(query) {
    const q = prepareQuery(query)
    if (!q.raw) return []
    const hits = []
    for (const { film, names } of await all()) {
      const tier = matchTier(names, q)
      if (tier !== null) hits.push({ film, tier })
    }
    const sure = hits.filter((hit) => hit.tier < TIER.TYPO)
    return (sure.length ? sure : hits).sort(
      (a, b) => a.tier - b.tier || (b.film.popularity || 0) - (a.film.popularity || 0) || (b.film.year || 0) - (a.film.year || 0)
    )
  }

  return { all, match, refresh, readAt, clear }
}
