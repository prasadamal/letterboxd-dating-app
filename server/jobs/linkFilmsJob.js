// Films added to the catalog by hand carry a title, a year and a language, but no IMDb id, and the poster is
// found through that id. While the server is up, this asks Wikidata about them one at a time, best known first,
// and keeps the id and every other name of the film (which search then finds too). Each film is asked about once
// per refresh period (movie_search_lookups), so once all are linked it does nothing.
import { knownPosterUrl, wikidataFacts } from '../lib/films/filmFeatures.js'

export const needsLink = (film) => film.source !== 'wikidata' && !film.imdb_id && !wikidataFacts(film)?.imdb && !knownPosterUrl(film)

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref?.())

export async function linkFilms({ films, link, gapMs = 15_000, max = 200, wait = pause, log = () => null }) {
  const todo = films.filter(needsLink).sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
  let linked = 0
  let asked = 0
  let failed = 0
  for (const film of todo) {
    if (asked >= max) break
    const { status, imported } = await link(film)
    if (status === 'skipped') break
    if (status === 'cached') continue
    if (status === 'unavailable' || status === 'paused' || status === 'limited') {
      failed += 1
      // Wikidata isn't answering: leave it for the next start.
      if (failed >= 3) break
      await wait(gapMs * 4)
      continue
    }
    failed = 0
    asked += 1
    linked += imported
    await wait(gapMs)
  }
  if (asked) log('Linked catalog films', { linked, asked, left: todo.length - linked })
  return { linked, asked }
}
