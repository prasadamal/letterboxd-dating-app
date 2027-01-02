// What the algorithms know about a film beyond its catalog row: primary genre, language group, decade,
// director and family (franchise or studio), and whether it is art-house or a blockbuster.
import { filmFacts } from '../../data/filmFacts.js'
import wikidataFile from '../../data/wikidataFacts.json' with { type: 'json' }
import postersFile from '../../data/posters.json' with { type: 'json' }
import { chosenPosterUrl, isImdbId, namedPosterUrl, omdbPosterUrl } from './omdbPosters.js'
import { editOf, factsKey } from './filmEdits.js'

export { factsKey }

// Director, cast, runtime, countries and IMDb id imported from Wikidata (CC0); see scripts/importWikidata.js.
// Imported rather than read from disk, so the Supabase function, which has no files of its own, has them too.
const wikidata = wikidataFile.films || {}

// Free-to-use posters from Wikimedia Commons (public domain only so far); see scripts/importPosters.js.
const posters = postersFile.films || {}

/** The Wikidata facts imported for a catalog film (qid, imdb, directors, cast...), or null. */
export function wikidataFacts(film) {
  return wikidata[factsKey(film)] || null
}

/**
 * A real poster image for this film, or null (the apps then draw the typographic poster): the one chosen in the admin app;
 * a public-domain poster from Wikimedia Commons; the one TMDB or OMDb has (when configured) for the film's IMDb id, or
 * TMDB for its name.
 */
export function posterUrl(film) {
  const chosen = chosenPoster(film)
  return chosen !== undefined ? chosen : automaticPosterUrl(film)
}

/** The same without the owner's choice. */
export const automaticPosterUrl = (film) => freePoster(film) || omdbPosterUrl(imdbIdOf(film)) || (imdbIdOf(film) ? null : namedPosterUrl(film?.id))

/** What the film's poster is looked up by, or null when it has one that needs no looking up. */
export function posterIdOf(film) {
  if (freePoster(film)) return null
  return imdbIdOf(film) || (Number.isInteger(film?.id) ? `f${film.id}` : null)
}

/** The public-domain poster we know of for this film, or null. */
export const freePoster = (film) => posters[factsKey(film)]?.image || null

// Undefined: none chosen, or one that can't be shown now (its source is switched off).
function chosenPoster(film) {
  const edit = editOf(film)
  if (!edit?.poster) return undefined
  if (edit.poster === 'none') return null
  return edit.poster === freePoster(film) ? edit.poster : chosenPosterUrl(film.id, edit.poster, edit.poster_version) || undefined
}

const imdbIdOf = (film) => (isImdbId(film?.imdb_id) ? film.imdb_id : wikidata[factsKey(film)]?.imdb)
/** The film's IMDb id, from its row or our files, or null. */
export const imdbOf = (film) => imdbIdOf(film) || null

/** posterUrl without the posters that have to be looked for by name. */
export function knownPosterUrl(film) {
  const chosen = chosenPoster(film)
  return chosen !== undefined ? chosen : freePoster(film) || omdbPosterUrl(imdbIdOf(film))
}

/** Public details for a film card: director(s), up to three cast members, runtime in minutes. */
export function filmDetails(film) {
  const w = wikidata[factsKey(film)]
  const mine = editOf(film)?.fields
  const director = (mine?.directors ? mine.directors.join(' & ') : filmFacts[factsKey(film)]?.d || w?.directors?.join(' & ')) || null
  return { director, cast: (mine?.actors || w?.cast || []).slice(0, 3), runtime: w?.runtime || null }
}

// Every cinema is treated the same way: a film's language is its own taste signal ("Korean cinema",
// "Tamil cinema", "French cinema"), and its region groups neighbouring cinemas. No region is the home
// market: TwoTickets is for film fans anywhere.
const REGIONS = {
  'South Asia': ['Hindi', 'Malayalam', 'Tamil', 'Telugu', 'Kannada', 'Bengali', 'Marathi', 'Punjabi', 'Gujarati', 'Assamese', 'Urdu', 'Sinhala', 'Nepali'],
  'East Asia': ['Japanese', 'Korean', 'Mandarin', 'Cantonese', 'Chinese', 'Taiwanese'],
  'Southeast Asia': ['Thai', 'Indonesian', 'Filipino', 'Tagalog', 'Vietnamese', 'Malay'],
  Europe: ['French', 'Italian', 'German', 'Swedish', 'Danish', 'Norwegian', 'Finnish', 'Russian', 'Polish', 'Dutch', 'Greek', 'Hungarian', 'Czech', 'Romanian', 'Macedonian', 'Icelandic', 'Irish'],
  'Latin America & Iberia': ['Spanish', 'Portuguese', 'Catalan'],
  'Middle East & Africa': ['Arabic', 'Persian', 'Turkish', 'Hebrew', 'Swahili', 'Amharic', 'Yoruba', 'Zulu', 'Wolof', 'Kurdish']
}
const REGION_OF = new Map(Object.entries(REGIONS).flatMap(([region, languages]) => languages.map((l) => [l, region])))
// Kept for the older label: languages counted as South Asian (Indian) cinema.
export const SOUTH_ASIAN_LANGUAGES = new Set(REGIONS['South Asia'])
const BLOCKBUSTER_FAMILIES = new Set([
  'Marvel', 'DC', 'Star Wars', 'The Lord of the Rings', 'Harry Potter', 'Indiana Jones', 'Avatar', 'Baahubali',
  'The Matrix', 'Mad Max', 'Dune', 'Spider-Verse', 'Godzilla', 'Alien', 'Pixar', 'Disney Animation'
])
const BIG_GENRES = new Set(['Action', 'Sci-Fi', 'Fantasy', 'Adventure'])
export const DARK_GENRES = new Set(['Horror', 'Thriller', 'Crime', 'Mystery'])
export const LIGHT_GENRES = new Set(['Comedy', 'Romance', 'Musical', 'Animation'])

// Franchises and shared universes, recognised from the title for films that have no hand-written facts
// (films added on demand from Wikidata search). First match wins, so the longer names come first.
const TITLE_FAMILIES = [
  [/\b(avengers|iron man|captain america|thor\b|guardians of the galaxy|black panther|doctor strange|ant-man|captain marvel|black widow|shang-chi|eternals|the marvels|deadpool|wolverine|x-men)\b|^logan$/i, 'Marvel'],
  [/\bspider-man\b(?!.*spider-verse)/i, 'Marvel'],
  [/\bspider-verse\b/i, 'Spider-Verse'],
  [/\b(batman|dark knight|superman|man of steel|wonder woman|justice league|aquaman|the flash|shazam|suicide squad|black adam)\b|^joker(: folie à deux)?$/i, 'DC'],
  [/\b(star wars|rogue one|the mandalorian)\b/i, 'Star Wars'],
  [/\b(harry potter|fantastic beasts)\b/i, 'Harry Potter'],
  [/\b(lord of the rings|the hobbit)\b/i, 'The Lord of the Rings'],
  [/\bjames bond\b|^(dr\. no|goldfinger|skyfall|spectre|casino royale|quantum of solace|no time to die|goldeneye)$/i, 'James Bond'],
  [/\bmission: impossible\b/i, 'Mission: Impossible'],
  [/\b(fast & furious|fast and furious|the fast and the furious|furious \d|fast five|fast x)\b/i, 'Fast & Furious'],
  [/\bjohn wick\b/i, 'John Wick'],
  [/\b(jurassic park|jurassic world)\b/i, 'Jurassic Park'],
  [/\btransformers\b/i, 'Transformers'],
  [/\bpirates of the caribbean\b/i, 'Pirates of the Caribbean'],
  [/\b(toy story|finding nemo|finding dory|the incredibles|incredibles 2|inside out|monsters, inc)\b|^cars( \d)?$/i, 'Pixar'],
  [/\bthe matrix\b/i, 'The Matrix'],
  [/\bmad max\b/i, 'Mad Max'],
  [/\bindiana jones\b/i, 'Indiana Jones'],
  [/^(alien|aliens|alien 3|alien: .+|prometheus)$/i, 'Alien'],
  [/\bgodzilla\b/i, 'Godzilla'],
  [/\bdune\b/i, 'Dune'],
  [/\bavatar\b/i, 'Avatar'],
  [/\bbaahubali\b/i, 'Baahubali'],
  [/\bk\.?g\.?f\b/i, 'KGF'],
  [/\bpushpa\b/i, 'Pushpa'],
  [/\bdhoom\b/i, 'Dhoom'],
  [/\b(singham|sooryavanshi|simmba)\b/i, 'Cop Universe'],
  [/\bdrishyam\b/i, 'Drishyam'],
  [/\b(lucifer|l2: empuraan|empuraan)\b/i, 'Lucifer'],
  [/\bip man\b/i, 'Ip Man'],
  [/\b(train to busan|peninsula)\b/i, 'Train to Busan'],
  [/\b(the conjuring|annabelle|the nun)\b/i, 'The Conjuring'],
  [/\bscream\b/i, 'Scream'],
  [/\bshrek\b/i, 'Shrek'],
  [/\b(despicable me|minions)\b/i, 'Despicable Me'],
  [/\b(the hunger games|mockingjay|catching fire)\b/i, 'The Hunger Games'],
  [/\btwilight\b/i, 'Twilight'],
  [/\b(rocky|creed)\b/i, 'Rocky'],
  [/\bterminator\b/i, 'The Terminator'],
  [/\bthe godfather\b/i, 'The Godfather']
]

// Franchises made in one language: a Tamil film called "Joker" is not DC.
const FAMILY_LANGUAGE = { Baahubali: 'Telugu', KGF: 'Kannada', Pushpa: 'Telugu', Dhoom: 'Hindi', 'Cop Universe': 'Hindi', Drishyam: null, Lucifer: 'Malayalam', 'Ip Man': 'Cantonese', 'Train to Busan': 'Korean' }

function findFamily(title, language) {
  const name = String(title || '')
  for (const [pattern, family] of TITLE_FAMILIES) {
    if (!pattern.test(name)) continue
    const expected = family in FAMILY_LANGUAGE ? FAMILY_LANGUAGE[family] : 'English'
    if (language && expected && expected !== language && !(family === 'KGF' && ['Kannada', 'Hindi', 'Telugu', 'Tamil'].includes(language))) return null
    return family
  }
  return null
}

// Remembered per title: this tries dozens of patterns, for the same films again and again.
const families = new Map()
const FAMILIES_MAX = 20_000

/** The franchise a title belongs to (Marvel, DC, James Bond, KGF...), or null. */
export function familyFromTitle(title, language) {
  const key = `${language || ''}|${title}`
  if (!families.has(key)) {
    if (families.size >= FAMILIES_MAX) families.clear()
    families.set(key, findFamily(title, language))
  }
  return families.get(key)
}

/** The film's lead actors (top-billed two), from Wikidata. A star-led taste ("anything with Vijay") shows up here. */
export function leadStars(film) {
  return (editOf(film)?.fields?.actors || wikidata[factsKey(film)]?.cast || []).slice(0, 2)
}

// Marquee stars: top-billed in at least MARQUEE_FILMS catalog films (Rajinikanth, Shah Rukh Khan,
// Leonardo DiCaprio, Song Kang-ho…). A big action or fantasy film led by one is a crowd-pleaser in its
// market even when its worldwide popularity estimate is modest, so it counts as a blockbuster too.
const MARQUEE_FILMS = 4
const MARQUEE = (() => {
  const counts = new Map()
  for (const facts of Object.values(wikidata)) {
    const lead = facts?.cast?.[0]
    if (lead) counts.set(lead, (counts.get(lead) || 0) + 1)
  }
  return new Set([...counts].filter(([, n]) => n >= MARQUEE_FILMS).map(([name]) => name))
})()
export const isMarqueeStar = (name) => MARQUEE.has(name)

/** The film's region: English, South Asia, East Asia, Southeast Asia, Europe, Latin America & Iberia, Middle East & Africa or Other. */
export function languageGroup(language) {
  if (!language || language === 'English') return 'English'
  return REGION_OF.get(language) || 'Other'
}

/** One film with everything the picker and matching need. Pure; safe to call on any catalog row. */
export function enrichFilm(film) {
  const facts = filmFacts[factsKey(film)] || {}
  const genres = Array.isArray(film.genres) ? film.genres : []
  const primaryGenre = genres[0] || 'Drama'
  const popularity = Number.isFinite(film.popularity) ? film.popularity : 55
  const tags = new Set(film.tags || [])
  const language = film.origin_language || 'English'
  const family = facts.f || familyFromTitle(film.title, film.origin_language)
  const arthouse =
    Boolean(facts.art) ||
    ((tags.has('canon') || tags.has('world')) && popularity <= 62 && ['Drama', 'Romance'].includes(primaryGenre))
  // Franchises and big studio animation, or a big crowd-pleasing spectacle from 1975 on, in any language
  // (Hollywood, Telugu, Korean or Hong Kong): famous worldwide, or led by a marquee star. Not indie (A24).
  const group = languageGroup(language)
  const lead = leadStars(film)[0]
  const blockbuster =
    family !== 'A24' &&
    ((family && BLOCKBUSTER_FAMILIES.has(family) && popularity >= 55) ||
      (BIG_GENRES.has(primaryGenre) && (film.year || 0) >= 1975 && (popularity >= 78 || (lead && MARQUEE.has(lead) && popularity >= 44))))
  return {
    id: film.id,
    title: film.title,
    year: film.year,
    genres,
    primaryGenre,
    language,
    group,
    decade: Math.floor((film.year || 2000) / 10) * 10,
    popularity,
    tags,
    director: editOf(film)?.fields?.directors?.[0] || facts.d || wikidata[factsKey(film)]?.directors?.[0] || null,
    stars: leadStars(film),
    family,
    duplicateOf: facts.dup || null,
    arthouse,
    blockbuster: Boolean(blockbuster),
    divisive: tags.has('divisive') || tags.has('debated'),
    inDeck: film.in_deck !== false
  }
}

/** Feature tokens for the taste-vector channel of matching (see lib/tasteMatch.js). */
export function featureTokens(film) {
  const f = film.primaryGenre ? film : enrichFilm(film)
  // Language and region both: a Tamil-cinema fan and a Telugu-cinema fan share South Asia; a Korean
  // thriller fan and a Japanese anime fan share East Asia; English-language films are one "language".
  const tokens = [`g:${f.primaryGenre}`, `l:${f.language}`, `d:${f.decade}`]
  if (f.group !== 'English') tokens.push(`r:${f.group}`)
  for (const genre of f.genres.slice(1, 3)) tokens.push(`g2:${genre}`)
  if (f.director) tokens.push(`dir:${f.director}`)
  for (const star of f.stars || []) tokens.push(`star:${star}`)
  if (f.family) tokens.push(`fam:${f.family}`)
  if (f.arthouse) tokens.push('style:arthouse')
  if (f.blockbuster) tokens.push('style:blockbuster')
  tokens.push(f.popularity >= 75 ? 'pop:mainstream' : f.popularity >= 55 ? 'pop:known' : 'pop:niche')
  return tokens
}
