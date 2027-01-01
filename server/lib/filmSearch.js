// Film search beyond titles: the people who made a film (directors and cast, from Wikidata and the
// curated facts), its language and its genre. Typing "Nolan", "Fahadh", "Malayalam" or "horror"
// finds films, not just a title that happens to contain those letters. Pure functions: the service
// runs the queries, these decide what matches and in which order.

/** Lower case without accents, so "Amelie" finds "Amélie" and "satyajit" finds "Satyajit Ray". */
export function fold(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * Everyone named in the films' facts: name → the films they directed, acted in or made the music for.
 * `wikidataFilms` and `curatedFacts` have the same key for the same film. Directors win over cast for a film.
 */
export function buildPeopleIndex(wikidataFilms = {}, curatedFacts = {}) {
  const index = new Map()
  const add = (rawName, key, role) => {
    const name = String(rawName || '').trim()
    if (!name) return
    const id = fold(name)
    if (!index.has(id)) index.set(id, { name, films: new Map() })
    const films = index.get(id).films
    if (!films.has(key) || role === 'director') films.set(key, role)
  }
  for (const [key, facts] of Object.entries(wikidataFilms || {})) {
    for (const director of facts?.directors || []) add(director, key, 'director')
    for (const actor of (facts?.cast || []).slice(0, 5)) add(actor, key, 'cast')
    for (const composer of facts?.music || []) add(composer, key, 'music')
  }
  for (const [key, facts] of Object.entries(curatedFacts || {})) {
    if (facts?.d) for (const director of String(facts.d).split(' & ')) add(director, key, 'director')
  }
  return index
}

/**
 * People whose name matches what was typed (3+ letters): a word of their name starts with it
 * ("nolan", "fahad"), or the whole name contains it when it has a space ("lijo jose").
 * The people with the most films in the catalog come first.
 */
export function matchPeople(term, index, max = 6) {
  const q = fold(term).trim()
  if (q.length < 3 || !index) return []
  const hits = []
  for (const person of index.values()) {
    const name = fold(person.name)
    const words = name.split(/[\s.'’-]+/)
    if (words.some((word) => word.startsWith(q)) || (q.includes(' ') && name.includes(q))) hits.push(person)
  }
  return hits.sort((a, b) => b.films.size - a.films.size || a.name.localeCompare(b.name)).slice(0, max)
}

/** The matched people's films: key → why it matched ("Directed by …", "With …", "Music by …"). */
export function peopleFilms(people) {
  const out = new Map()
  for (const person of people || []) {
    for (const [key, role] of person.films) {
      const note = `${{ director: 'Directed by', cast: 'With', music: 'Music by' }[role]} ${person.name}`
      const before = out.get(key)
      if (!before || (role === 'director' && !before.startsWith('Directed'))) out.set(key, note)
    }
  }
  return out
}

/** A language typed in full or from its first three letters: "mal" → Malayalam, "korean" → Korean. */
export function matchLanguage(term, languages) {
  const q = fold(term).trim()
  if (q.length < 3) return null
  return [...(languages || [])].find((language) => fold(language).startsWith(q)) || null
}

/**
 * The films that aren't out yet, asked for as such: "upcoming", "coming soon", "upcoming malayalam films", or a year that
 * has just begun or is still to come ("2028"). `{ language, year }` (each may be null), or null for any other search.
 */
export function matchComing(term, languages, thisYear) {
  const asked = fold(term).replace(/\s+/g, ' ').trim()
  const words = asked.replace(/\b(upcoming|coming soon|films?|movies?)\b/g, ' ').replace(/\s+/g, ' ').trim()
  const named = /\b(upcoming|coming soon)\b/.test(asked)
  const year = Number(/^20\d\d$/.exec(words)?.[0]) || null
  if (year && (named || year >= thisYear)) return { language: null, year }
  if (!named) return null
  if (!words) return { language: null, year: null }
  const language = matchLanguage(words, languages)
  return language ? { language, year: null } : null
}

const letters = (text) => fold(text).replace(/[^a-z]/g, '')
const GENRE_WORDS = { sciencefiction: 'Sci-Fi', scifi: 'Sci-Fi', romcom: 'Romance', animated: 'Animation', anime: 'Animation', scary: 'Horror', funny: 'Comedy', musicals: 'Musical', documentaries: 'Documentary' }

/** A genre typed by name or from its first letters: "horror", "sci-fi", "science fiction", "rom". */
export function matchGenre(term, genres) {
  const q = letters(term)
  if (q.length < 3) return null
  if (GENRE_WORDS[q] && [...(genres || [])].includes(GENRE_WORDS[q])) return GENRE_WORDS[q]
  return [...(genres || [])].find((genre) => letters(genre).startsWith(q)) || null
}

/**
 * One list from several kinds of match, best first: titles, then people, then genre, then language.
 * Each film appears once, with the note of its first (best) match.
 */
export function mergeResults(groups, limit = 20) {
  const seen = new Set()
  const out = []
  for (const group of groups) {
    for (const item of group || []) {
      if (!item?.film || seen.has(item.film.id)) continue
      seen.add(item.film.id)
      out.push(item)
      if (out.length >= limit) return out
    }
  }
  return out
}
