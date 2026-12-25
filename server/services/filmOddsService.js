// The community's smoothed "seen" and "liked" odds for every catalog film (lib/films/filmStats.js): matching
// reads them for every comparison. Worked out once for each reading of the film list (filmCatalogueService).
import { oddsByFilm } from '../lib/films/filmStats.js'
import { getFilmCatalogue } from './filmCatalogueService.js'

let last = { catalogue: null, odds: null }

/** Map<movieId, {pSeen, pLove, votes}>. Falls back to the last good copy (or catalog priors) on error. */
export async function getCommunityOdds() {
  try {
    const catalogue = await getFilmCatalogue()
    if (last.catalogue !== catalogue) last = { catalogue, odds: oddsByFilm(catalogue.films, catalogue.counts) }
    return last.odds
  } catch {
    return last.odds || new Map()
  }
}
