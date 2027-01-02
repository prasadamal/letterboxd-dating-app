// The whole film list and how the community answered it, read from the database once and shared by everything
// that needs all of it: matching, charts, collections, hot takes.
//
// The server runs in many short-lived copies (Supabase starts one with nothing in memory and ends it after
// minutes), and what it reads from the database counts towards the monthly allowance. So the list is read once
// per copy, not once per feature, and people's answers are read without their films (see db.js).
import { supabase } from '../supabaseClient.js'
import { PAGE_SIZE, selectAll, selectAllIn } from '../lib/paging.js'
import { isHidden } from '../lib/films/filmEdits.js'
import { filmEditsReady } from './filmEditsService.js'

export const FILM_COLUMNS = 'id, title, year, genres, origin_language, tags, popularity, imdb_id'
const TTL_MS = 5 * 60_000

const NO_LIST = { byId: new Map() }

let cached = null
let pending = null

// The database works these counts out from everybody's answers each time it is asked. So the next page starts after the
// last film of the one before: asked for by its number, it would count all the films of the pages before it once more.
async function readStats() {
  const rows = []
  for (let after = 0; ; after = rows[rows.length - 1].movie_id) {
    const { data, error } = await supabase
      .from('movie_rating_stats')
      .select('movie_id, likes, dislikes, not_seen, so_so')
      .gt('movie_id', after)
      .order('movie_id')
      .limit(PAGE_SIZE)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

async function read() {
  const [all, stats] = await Promise.all([
    selectAll(() => supabase.from('movies').select(FILM_COLUMNS).order('id')),
    readStats(),
    filmEditsReady()
  ])
  // Taken out in the admin app: in no list any more. By its id it is still there, for whoever rated it.
  const films = all.filter((film) => !isHidden(film))
  const counts = new Map(
    stats.map((r) => [r.movie_id, { likes: r.likes || 0, dislikes: r.dislikes || 0, notSeen: r.not_seen || 0, soSo: r.so_so || 0 }])
  )
  return { films, byId: new Map(all.map((film) => [film.id, film])), counts, readAt: Date.now() }
}

/**
 * { films: rows in id order, byId: Map<id, row>, counts: Map<id, { likes, dislikes, notSeen, soSo }> }, at most
 * five minutes old. The same object until it is read again, so whatever is worked out from it can be kept with
 * it. The rows are shared: never change one.
 */
export async function getFilmCatalogue() {
  if (cached && Date.now() - cached.readAt < TTL_MS) return cached
  pending ||= read()
    .then((value) => (cached = value))
    .finally(() => {
      pending = null
    })
  return pending
}

/** For tests: the next call reads the list again. */
export function forgetFilmCatalogue() {
  cached = null
}

/**
 * Map<id, row> for these films, from the shared list; one added since it was read (from Wikidata, say) is looked
 * up on its own. `fromList: false` (a handful of films for one person) doesn't read the whole list for them.
 */
export async function filmRowsById(ids, { fromList = true } = {}) {
  const wanted = [...new Set(ids)].filter((id) => id != null)
  const found = new Map()
  if (!wanted.length) return found
  // Without the list (the database didn't answer), the films asked for are still worth a try.
  const { byId } = fromList ? await getFilmCatalogue().catch(() => NO_LIST) : cached || NO_LIST
  const newer = []
  for (const id of wanted) {
    const film = byId.get(id)
    if (film) found.set(id, film)
    else newer.push(id)
  }
  if (newer.length) {
    const rows = await selectAllIn(newer, (part) => supabase.from('movies').select(FILM_COLUMNS).in('id', part).order('id'))
    for (const film of rows) found.set(film.id, film)
  }
  return found
}
