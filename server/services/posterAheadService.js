// Finds the films' posters before anybody asks for them. The first look at a poster takes TMDB two seconds or so; one whose
// address we have is there in a moment.
//
// Like the list of films (filmNewsService.js) nothing starts this at a fixed time: whoever asks the API for films, and the
// daily look of GitHub's "Backend keep-alive", asks whether it is time. The database lets one server have it
// (claim_film_news), which looks up a limited number and goes on two minutes later, until every film has an answer; then it
// looks again twice a day for what has grown old (omdbPosters.js says when). Only addresses are kept, never the pictures.
import { env } from '../config/env.js'
import { supabase } from '../supabaseClient.js'
import { runInBackground } from '../lib/host.js'
import { mapLimit, selectAll } from '../lib/paging.js'
import { posterIdOf } from '../lib/films/filmFeatures.js'
import { chosenPictureThere, findPosterAhead, posterKnown, tmdbPostersEnabled } from '../lib/films/omdbPosters.js'
import { TMDB_KEEPS_MS } from '../lib/films/tmdbPosters.js'
import { refreshFilmEdits } from './filmEditsService.js'

const JOB = 'posters'
const EVERY_MINUTES = 12 * 60
const AGAIN_MINUTES = 2
/** So many in a row without an answer: TMDB is down, or the key is wrong. */
const GIVE_UP_AFTER = 5

/**
 * The poster ids to look up, in the order people will miss them: first films whose poster is an old one (somebody has looked at
 * them), then those never looked up, then those nobody had one of; the best known first.
 */
export function posterIdsDue(films, rows, now = Date.now()) {
  const stored = new Map(rows.map((row) => [row.imdb_id, row]))
  const due = new Map()
  for (const film of films) {
    const id = posterIdOf(film)
    const row = id && stored.get(id)
    if (!id || due.has(id) || posterKnown(row, now)) continue
    due.set(id, { id, turn: row ? (row.source_url ? 0 : 2) : 1, known: Number(film.popularity) || 0 })
  }
  return [...due.values()].sort((a, b) => a.turn - b.turn || b.known - a.known).map((one) => one.id)
}

/** `store`: claim, finish and due (the ids). `look(id)` finds one and keeps it. */
export function createPosterAhead({ store, look, filmsARun = 200, atOnce = 5, maxMs = 60_000, now = Date.now, log = (message) => console.warn(message) }) {
  async function run() {
    if (!(await store.claim())) return { status: 'not-now' }
    const until = now() + maxMs
    const due = await store.due()
    let found = 0
    let failed = 0
    await mapLimit(due.slice(0, filmsARun), atOnce, async (id) => {
      if (failed >= GIVE_UP_AFTER || now() >= until) return
      try {
        await look(id)
        found++
        failed = 0
      } catch {
        failed++
      }
    })
    const left = due.length - found
    // A few that failed are asked again next time; while nothing is answered the rest waits too.
    if (left <= 0) await store.finish()
    return { status: 'done', found, left }
  }
  return {
    run: () =>
      run().catch((error) => {
        log(`Looking for posters failed (${error?.status || error?.code || error?.name || 'error'}); they are found when somebody asks`)
        return { status: 'failed' }
      })
  }
}

// A picture chosen by hand counts as theirs too: nothing of TMDB's is kept longer than six months without asking again.
async function lookAtChosen(id) {
  const there = await chosenPictureThere(id)
  const now = new Date().toISOString()
  const filmId = Number(id.slice(1))
  const { data, error } = await supabase.from('film_edits').select('poster_version').eq('movie_id', filmId).maybeSingle()
  if (error) throw error
  const change = there ? { poster_checked_at: now } : { poster: null, poster_checked_at: null, poster_version: (data?.poster_version || 0) + 1 }
  const { error: failed } = await supabase.from('film_edits').update(change).eq('movie_id', filmId)
  if (failed) throw failed
  if (!there) await refreshFilmEdits().catch(() => null)
}

export const posterAhead = createPosterAhead({
  look: (id) => (id.startsWith('c') ? lookAtChosen(id) : findPosterAhead(id)),
  store: {
    claim: async () => {
      const { data, error } = await supabase.rpc('claim_film_news', { p_job: JOB, p_minutes: EVERY_MINUTES, p_again: AGAIN_MINUTES })
      if (error) throw error
      return data
    },
    finish: async () => {
      const { error } = await supabase.from('film_news_runs').update({ finished: true }).eq('job', JOB)
      if (error) throw error
    },
    due: async () => {
      const old = new Date(Date.now() - TMDB_KEEPS_MS).toISOString()
      const [films, rows, chosen] = await Promise.all([
        selectAll(() => supabase.from('movies').select('id, title, year, imdb_id, popularity').order('id')),
        selectAll(() => supabase.from('film_posters').select('imdb_id, source_url, checked_at').order('imdb_id')),
        // Without the table (before its migration) there are none.
        selectAll(() => supabase.from('film_edits').select('movie_id, poster').lt('poster_checked_at', old).order('movie_id')).catch(() => [])
      ])
      return [...chosen.filter((row) => /^https:/.test(row.poster || '')).map((row) => `c${row.movie_id}`), ...posterIdsDue(films, rows)]
    }
  }
})

let nextAsk = 0
/** Called wherever people ask for films, beside touchFilmNews. */
export function touchPosters() {
  if (env.NODE_ENV === 'test' || !tmdbPostersEnabled() || Date.now() < nextAsk) return
  nextAsk = Date.now() + AGAIN_MINUTES * 60_000
  runInBackground(posterAhead.run())
}
