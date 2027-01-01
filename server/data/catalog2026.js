// Films released in 2026, added on 31 December 2026. Title, year, language and IMDb id checked that day against each
// film's own IMDb page, directors (filmFacts.js) against that page or the film's reviews. Genre and how well known a
// film is are editorial. Searched, rated and matched like any film, and Explore keeps places for them among its
// editorial picks (lib/films/starterPicks.js); none joins the daily ten.
// A film Wikidata knows by another name is recognised by its IMDb id (asStored in services/filmService.js).
// Ids run on from data/catalogIndian2026Dec.js and are stored with people's ratings: only ever add at the end.
const FIRST_ID = 2730

/** The year of the game "My top 10 of 2026" (services/yearListService.js, mobile/lib/topTen). */
export const LIST_YEAR = 2026

// Title, language, genres (the main one first), how well known (5-60), IMDb id.
const ROWS = [
  ['Baththa', 'Tamil', ['Comedy', 'Drama', 'Action'], 44, 'tt44090278'],
  ['Bethlehem Kudumba Unit', 'Malayalam', ['Romance', 'Comedy'], 50, 'tt37535100'],
  ['Irandu Vaanam', 'Tamil', ['Romance', 'Fantasy'], 42, 'tt26439541'],
  ['Dorothy', 'Tamil', ['Drama', 'Crime'], 42, 'tt38915678'],
  ['Makkal Kaavalan', 'Tamil', ['Action', 'Drama'], 40, 'tt43748976'],
  ['DC', 'Tamil', ['Action', 'Romance'], 46, 'tt37501035'],
  ['Mollywood Times', 'Malayalam', ['Comedy', 'Drama'], 42, 'tt29959401'],
  ['Many Many Happy Returns', 'Malayalam', ['Romance', 'Comedy'], 36, 'tt39390509'],
  ['Aakasamlo Oka Tara', 'Telugu', ['Drama', 'Romance'], 46, 'tt33044571'],
  ['Ramayana: Part 1', 'Hindi', ['Fantasy', 'Action'], 60, 'tt27988879'],
  ['Dhurandhar: The Revenge', 'Hindi', ['Action', 'Thriller'], 60, 'tt39139925'],
  ['Bharathanatyam 2 Mohiniyattam', 'Malayalam', ['Comedy', 'Crime'], 42, 'tt37541677'],
  ['Main Vaapas Aaunga', 'Hindi', ['Romance', 'Drama'], 46, 'tt37333137'],
  // 1 January 2027
  ['Modha Rathiri', 'Tamil', ['Comedy', 'Drama'], 38, 'tt42262473']
]

/** The film people talk about now: Explore opens with it until they have answered it. In cinemas since 25 December. */
export const leadFilm = FIRST_ID + ROWS.findIndex(([title]) => title === 'Irandu Vaanam')

export const films2026 = ROWS.map(([title, language, genres, popularity, imdb], i) => ({
  id: FIRST_ID + i,
  title,
  year: 2026,
  genres,
  origin_language: language,
  popularity,
  in_deck: false,
  tags: language === 'Malayalam' ? ['indian', 'malayalam'] : ['indian'],
  imdb_id: imdb
}))
