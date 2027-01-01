// Films that weren't out yet on 1 January 2027, so people can find them and save them for later. Nobody can rate one, log
// it or pick it as a favourite before it is out (services/comingService.js); from its day on it is a film like any other.
// Titles and dates were checked that day against film news and release calendars. A full date stands only where the
// sources agree; where they differ, or only a month or a year is known, only that stands here. null: nobody has said.
// English-language films have their date in the United States, the others in their own country. Genres are left out where
// no source names one. What Wikidata says later fills in what is missing here (upcoming_films in the database).
// Ids are stored with people's watchlists: only ever add at the end. They leave room for data/catalog2026.js to grow.
const FIRST_ID = 3001
export const LOOKED_ON = '2027-01-01'

// Title, language, genres (the main one first), how well known (5-60), out on (2027-01-31, 2027-01, 2027 or null), IMDb id.
const ROWS = [
  // Malayalam
  ['Padayaatra', 'Malayalam', ['Drama'], 46, '2027-01-08'],
  ['Harivarasanam', 'Malayalam', [], 30, '2027-01-15'],
  ['Operation Tral', 'Malayalam', ['Action', 'Thriller'], 38, '2027-01-22'],
  ['Tiki Taka', 'Malayalam', ['Action', 'Thriller'], 44, '2027-03-10'],
  ['Nedumkandam Miracle', 'Malayalam', [], 48, '2027'],
  ['Kathanar: The Wild Sorcerer', 'Malayalam', ['Fantasy', 'Action'], 48, '2027'],
  ['Lokah Chapter 2', 'Malayalam', ['Fantasy', 'Action'], 54, '2027'],
  ['L368', 'Malayalam', ['Comedy', 'Action'], 44, '2027'],
  ['Operation Ganga', 'Malayalam', [], 40, '2027'],
  ['Odiyan: The Age of Illusion', 'Malayalam', ['Horror', 'Fantasy'], 46, null],
  ['Mattancherry Mafia', 'Malayalam', [], 48, null],
  // Tamil
  ['Asareeri', 'Tamil', ['Thriller'], 42, '2027-01'],
  ['Inji Vellam', 'Tamil', ['Romance'], 50, '2027-01-29'],
  ['Dharman', 'Tamil', ['Action'], 54, '2027-04'],
  ['Vettuvam', 'Tamil', ['Sci-Fi', 'Drama'], 42, '2027'],
  ['Arasan', 'Tamil', ['Action', 'Crime'], 50, '2027'],
  ['Dare Devil', 'Tamil', ['Action'], 50, '2027'],
  // Telugu
  ['Mysaa', 'Telugu', ['Action', 'Drama'], 44, '2027-01-01'],
  ['Fauzi', 'Telugu', ['Action', 'War'], 54, '2027-04-14'],
  ['Dragon', 'Telugu', ['Action'], 54, '2027-06-11'],
  ['Karikaala Part 1', 'Telugu', ['Fantasy', 'Adventure'], 38, '2027-07-02'],
  ['Spirit', 'Telugu', ['Action', 'Crime'], 56, '2027-10-29'],
  ['Varanasi', 'Telugu', ['Action', 'Adventure'], 60, '2027'],
  ['Raaka', 'Telugu', ['Action'], 54, '2027'],
  ['Sambarala Yeti Gattu', 'Telugu', ['Action'], 40, '2027'],
  // Hindi
  ['Golmaal 5', 'Hindi', ['Comedy'], 54, '2027-01-08'],
  ['Love & War', 'Hindi', ['Romance', 'War'], 58, '2027-01-21'],
  ['Silaa', 'Hindi', ['Romance', 'Action'], 34, '2027-02-05'],
  ['Raftaar', 'Hindi', [], 38, '2027-02-26'],
  ['Ranger', 'Hindi', ['Action'], 44, '2027-05-14'],
  ['Captain India', 'Hindi', ['Action', 'Drama'], 46, '2027-08-13', 'tt15096380'],
  ['Tumbbad 2', 'Hindi', ['Horror', 'Fantasy'], 52, '2027-12-03'],
  ['Khosla Ka Ghosla 2', 'Hindi', ['Comedy'], 40, '2027'],
  ['Ramayana: Part 2', 'Hindi', ['Fantasy', 'Action'], 58, '2028'],
  // Kannada
  ['Sathya S/O Harishchandra', 'Kannada', [], 32, '2027-01-22'],
  // English
  ['Ice Age: Boiling Point', 'English', ['Animation', 'Comedy'], 50, '2027-02-05'],
  ["Narnia: The Magician's Nephew", 'English', ['Fantasy', 'Adventure'], 52, '2027-02-12'],
  ['Sonic the Hedgehog 4', 'English', ['Adventure', 'Comedy'], 50, '2027-03-19'],
  ['Godzilla x Kong: Supernova', 'English', ['Action', 'Sci-Fi'], 54, '2027-03-26'],
  ['The Legend of Zelda', 'English', ['Fantasy', 'Adventure'], 54, '2027-04-30'],
  ['How to Train Your Dragon 2', 'English', ['Fantasy', 'Adventure'], 52, '2027-05-21'],
  ['Star Wars: Starfighter', 'English', ['Sci-Fi', 'Adventure'], 54, '2027-05-28'],
  ['Spider-Man: Beyond the Spider-Verse', 'English', ['Animation', 'Action'], 60, '2027-06-18'],
  ['Shrek 5', 'English', ['Animation', 'Comedy'], 58, '2027-06-30'],
  ['Man of Tomorrow', 'English', ['Action', 'Sci-Fi'], 56, '2027-07-09'],
  ['A Minecraft Movie Squared', 'English', ['Adventure', 'Comedy'], 50, '2027-07-23'],
  ['A Quiet Place Part III', 'English', ['Horror', 'Sci-Fi'], 50, '2027-07-30'],
  ['The Simpsons Movie 2', 'English', ['Animation', 'Comedy'], 50, '2027-09-03'],
  ['Frozen 3', 'English', ['Animation', 'Musical'], 58, '2027-11-24'],
  ['Avengers: Secret Wars', 'English', ['Action', 'Sci-Fi'], 60, '2027-12-17'],
  ['The Lord of the Rings: The Hunt for Gollum', 'English', ['Fantasy', 'Adventure'], 58, '2027-12-17'],
  ["The Housemaid's Secret", 'English', ['Thriller'], 46, '2027-12-17'],
  ['The Batman: Part II', 'English', ['Crime', 'Action'], 58, '2028-02-18'],
  // Korean and Japanese
  ['Ally', 'Korean', ['Animation'], 44, '2027-07'],
  ['Medalist: The Movie', 'Japanese', ['Animation'], 30, '2027-02-19'],
  ['The Eminence in Shadow: Lost Echoes', 'Japanese', ['Animation', 'Fantasy'], 32, '2027-05'],
  ['Haikyu!! The Movie: VS The Little Giant', 'Japanese', ['Animation'], 42, '2027-06-04'],
  ['One Piece Film: God Valley', 'Japanese', ['Animation', 'Adventure'], 48, '2027'],
  ['Demon Slayer: Infinity Castle Part 2', 'Japanese', ['Animation', 'Action'], 54, null]
]
/** The year a film without a date stands under: it was announced for about then. */
const YEAR_WITHOUT_DATE = 2027

/** As in movieCatalog.js, and `out_on`: what is known of its first day in cinemas. */
export const upcomingFilms = ROWS.map(([title, language, genres, popularity, out_on, imdb = null], i) => ({
  id: FIRST_ID + i,
  title,
  year: out_on ? Number(out_on.slice(0, 4)) : YEAR_WITHOUT_DATE,
  genres,
  origin_language: language,
  popularity,
  in_deck: false,
  tags: { Malayalam: ['indian', 'malayalam'], English: [], Korean: [], Japanese: [] }[language] || ['indian'],
  imdb_id: imdb,
  out_on
}))
