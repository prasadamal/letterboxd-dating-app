// How Today's ten and Explore's editorial picks mix the world's films. One place to change it.
//
// Amal, 20 Dec 2026: a global mix (no country first), and half series, anime and K-dramas.
// `home` null means no home market: no country gets extra places. `seriesShare` is the share of places
// for series, anime series and K-dramas; it applies only as far as the catalogue has them (catalogue rows
// with `kind` set to something other than 'film'). The catalogue holds films only today, so every place
// goes to a film until series are added.
export const DECK_MIX = Object.freeze({ home: null, seriesShare: 0.5 })

/** Places for series out of `count`, never more than the catalogue can fill. */
export function seriesPlaces(count, seriesAvailable, share = DECK_MIX.seriesShare) {
  if (!(share > 0) || seriesAvailable <= 0) return 0
  return Math.min(seriesAvailable, Math.round(count * Math.min(1, share)))
}
