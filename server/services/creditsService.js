// Who makes a film: director, cast and music. What the daily check read is in the database table film_credits and comes
// first; the older films of the catalog have theirs in data/wikidataFacts.json and data/filmFacts.js.
import { supabase } from '../supabaseClient.js'
import { selectAll, selectAllIn } from '../lib/paging.js'
import { filmFacts } from '../data/filmFacts.js'
import { editOf } from '../lib/films/filmEdits.js'
import { factsKey, wikidataFacts } from '../lib/films/filmFeatures.js'

const TTL_MS = 10 * 60_000
const COLUMNS = 'movie_id, directors, actors, music'

let cached = null
let pending = null

async function read() {
  // Without the table (or an answer), what the catalog knows still holds.
  const rows = await selectAll(() => supabase.from('film_credits').select(COLUMNS).order('movie_id')).catch(() => [])
  cached = { rows: new Map(rows.map((row) => [row.movie_id, row])), readAt: Date.now() }
  return cached.rows
}

/** Map<film id, { directors, actors, music }> of every film read so far; the same object until it is read again. */
export async function allCredits() {
  if (cached && Date.now() - cached.readAt < TTL_MS) return cached.rows
  pending ||= read().finally(() => {
    pending = null
  })
  return pending
}

/** The same for a handful of films, without reading them all. */
export async function creditsFor(ids) {
  if (cached || !ids.length) return cached ? allCredits() : new Map()
  const rows = await selectAllIn(ids, (part) => supabase.from('film_credits').select(COLUMNS).in('movie_id', part).order('movie_id')).catch(() => [])
  return new Map(rows.map((row) => [row.movie_id, row]))
}

/** After the daily check, and for tests: the next call reads the table again. */
export function forgetCredits() {
  cached = null
}

/** `{ directors, actors, music }` of a film, each a list (may be empty). */
export function creditsOf(film, rows) {
  const stored = rows.get(film.id)
  const facts = wikidataFacts(film)
  const director = filmFacts[factsKey(film)]?.d
  const mine = editOf(film)?.fields
  return {
    // What was set in the admin app, even to nobody; the directors written down by hand; the newest reading; the import.
    directors: mine?.directors || (director ? director.split(' & ') : stored?.directors?.length ? stored.directors : facts?.directors || []),
    actors: mine?.actors || (stored?.actors?.length ? stored.actors : facts?.cast || []),
    music: mine?.music || stored?.music || []
  }
}

/** What a film's row in the app shows: the first three of the cast, who directs, who makes the music. Undefined: nobody known. */
export function shownCredits(film, rows) {
  const { directors, actors, music } = creditsOf(film, rows)
  if (!directors.length && !actors.length && !music.length) return undefined
  return { directors: directors.slice(0, 2), cast: actors.slice(0, 3), music: music.slice(0, 1) }
}
