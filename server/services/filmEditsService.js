// Reads what the owner set for films by hand (lib/films/filmEdits.js) and saves it. A handful of small rows, read once per
// copy of the server and then again in the background, so a change reaches everybody within a few minutes.
import { supabase } from '../supabaseClient.js'
import { selectAll } from '../lib/paging.js'
import { useFilmEdits } from '../lib/films/filmEdits.js'

const TTL_MS = 3 * 60_000
/** After a failure (or without the table, before its migration) the films go without, and it is tried again. */
const RETRY_MS = 60_000
let until = 0
let known = false
let reading = null

async function read() {
  const rows = await selectAll(() => supabase.from('film_edits').select('movie_id, fields, first, poster, poster_version, hidden').order('movie_id'))
  useFilmEdits(rows)
  known = true
  until = Date.now() + TTL_MS
}

/** Reads the table again now. Throws when it can't be read. */
export function refreshFilmEdits() {
  reading = read().finally(() => {
    reading = null
  })
  return reading
}

/** Before films are shown: waits only the first time, so nobody gets a film as it was before. Never fails. */
export async function filmEditsReady() {
  if (Date.now() < until) return
  const asked = reading || refreshFilmEdits()
  const done = asked.catch(() => {
    until = Date.now() + RETRY_MS
  })
  if (!known) await done
}

/** For tests: as a server that has just started. */
export function forgetFilmEdits() {
  useFilmEdits([])
  known = false
  until = 0
}
