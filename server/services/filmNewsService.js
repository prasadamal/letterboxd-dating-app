// The film list keeps itself up to date: films that are announced are added, and of every film that isn't out yet (or has
// just come out) the name, date, cast and crew are read again every two days; of all others every three months.
//
// Nothing starts this at a fixed time. Whoever asks the API for films, and the daily look of GitHub's "Backend keep-alive",
// asks whether it is time (`touchFilmNews`); the database lets one server have it, twice a day. Each time it reads a
// limited number of films and goes on a few minutes later until it is through. Any failure leaves the list as it is.
import { env } from '../config/env.js'
import { supabase } from '../supabaseClient.js'
import { runInBackground } from '../lib/host.js'
import { chunk, selectAll } from '../lib/paging.js'
import { announcedIds, AT_ONCE, readFilms } from '../lib/films/announcedFilms.js'
import { latestYear } from '../lib/films/releaseDate.js'
import { plainName } from '../lib/films/titleMatch.js'
import { DEFAULT_USER_AGENT } from '../lib/films/wikidataSearch.js'
import { forgetReleaseDates } from './comingService.js'
import { allCredits, creditsOf, forgetCredits } from './creditsService.js'
import { forgetFilmCatalogue } from './filmCatalogueService.js'
import { asStored, filmIndex, inTurn, isSameFilm } from './filmService.js'

const JOB = 'announced'
const EVERY_MINUTES = 12 * 60
// Not through yet, or the last try failed.
const AGAIN_MINUTES = 5
// store_film_news takes this many at a time.
const STORED_AT_ONCE = 25
// An old film shown in cinemas again has a new date too. Whoever looks for it finds it by its name; the list doesn't take it in.
const NEW_FOR_YEARS = 2

const lower = (name) => String(name).toLowerCase()
/**
 * One film that stands at the source twice, under two numbers: same name and language, at most a year apart, and a director
 * in common. Two IMDb ids are two films, and so is the same name by somebody else.
 */
const isSecondEntry = (film, other) =>
  isSameFilm(film, other) &&
  !(film.imdb_id && other.imdb_id && film.imdb_id !== other.imdb_id) &&
  (film.directors || []).some((name) => (other.directors || []).some((theirs) => lower(theirs) === lower(name)))

/**
 * `source`: announcedIds and readFilms. `store`: claim, finish, listed (the announced ids, when they were read a short while
 * ago, else null), keep (those ids), missing (of these ids, the ones we don't have), linked (the films we have from there, with
 * their directors), due (`{ ids, waiting }`), save and skip.
 * `filmsARun` and `maxMs` keep one round small: it runs beside people's requests.
 */
export function createFilmNews({ source, store, after = async () => null, filmsARun = 200, maxMs = 110_000, now = Date.now, log = (message) => console.warn(message) }) {
  async function run() {
    if (!(await store.claim())) return { status: 'not-now' }
    const until = now() + maxMs
    // The list takes the source half a minute, so the rounds after the first use the same one.
    let list = await store.listed()
    if (!list) {
      list = await source.announcedIds({ now: now(), until })
      await store.keep(list)
    }
    const announced = new Set(list)
    const unknown = await store.missing([...announced])
    const due = await store.due(filmsARun)
    // New films first, then those to read again.
    const ids = [...unknown, ...due.ids].slice(0, filmsARun)
    const have = new Map()
    const remember = (film) => have.set(plainName(film.title), [...(have.get(plainName(film.title)) || []), film])
    if (unknown.length) for (const film of await store.linked()) remember(film)
    let read = 0
    let added = 0
    for (const part of chunk(ids, AT_ONCE)) {
      if (now() >= until) break
      let films
      try {
        films = await source.readFilms(part, { announced: (id) => announced.has(id), now: now(), until })
      } catch (error) {
        // Too many questions for now: what is stored stays, and the next round goes on from here.
        if (error?.status === 429) break
        throw error
      }
      films = films.filter((film) => film.coming || film.year >= latestYear(now()) - NEW_FOR_YEARS || !unknown.includes(film.wikidata_id))
      // Of two new entries of one film, the better known one stays; of a new one and one we have, ours.
      const twice = new Set()
      for (const film of films.filter((one) => unknown.includes(one.wikidata_id)).sort((a, b) => (b.popularity || 0) - (a.popularity || 0))) {
        if ((have.get(plainName(film.title)) || []).some((other) => isSecondEntry(film, other))) twice.add(film)
        else remember(film)
      }
      films = films.filter((film) => !twice.has(film))
      // Ours under our own name and year.
      for (const few of chunk(films, STORED_AT_ONCE)) await store.save(few)
      const found = new Set(films.map((film) => film.wikidata_id))
      await store.skip(part.filter((id) => !found.has(id)))
      read += part.length
      added += part.filter((id) => found.has(id) && unknown.includes(id)).length
    }
    const left = unknown.length + due.waiting - read
    if (left <= 0) await store.finish()
    if (read) await after()
    return { status: 'done', read, added, left: Math.max(0, left) }
  }

  return {
    run: () =>
      run().catch((error) => {
        log(`Looking for film news failed (${error?.status || error?.code || error?.name || 'error'}); the list stays as it is`)
        return { status: 'failed' }
      })
  }
}

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data
}

const userAgent = env.WIKIDATA_USER_AGENT || DEFAULT_USER_AGENT

export const filmNews = createFilmNews({
  source: {
    announcedIds: (options) => announcedIds({ userAgent, ...options }),
    readFilms: (ids, options) => readFilms(ids, { userAgent, ...options })
  },
  store: {
    claim: () => rpc('claim_film_news', { p_job: JOB, p_minutes: EVERY_MINUTES, p_again: AGAIN_MINUTES }),
    finish: async () => {
      const { error } = await supabase.from('film_news_runs').update({ finished: true }).eq('job', JOB)
      if (error) throw error
    },
    listed: async () => {
      const since = new Date(Date.now() - (EVERY_MINUTES / 2) * 60_000).toISOString()
      const { data, error } = await supabase.from('film_news_runs').select('listed').eq('job', JOB).gt('listed_at', since).maybeSingle()
      if (error) throw error
      return data?.listed?.length ? data.listed : null
    },
    keep: async (ids) => {
      const { error } = await supabase.from('film_news_runs').update({ listed: ids, listed_at: new Date().toISOString() }).eq('job', JOB)
      if (error) throw error
    },
    // The database answers with at most 1000 rows, so it is asked about fewer.
    missing: async (ids) => {
      const missing = []
      for (const part of chunk(ids, 500)) missing.push(...((await rpc('film_news_missing', { qids: part })) || []))
      return missing
    },
    linked: async () => {
      forgetCredits()
      const [films, credits] = await Promise.all([
        selectAll(() => supabase.from('movies').select('id, title, year, origin_language, imdb_id').not('wikidata_id', 'is', null).order('id')),
        allCredits()
      ])
      return films.map((film) => ({ ...film, directors: creditsOf(film, credits).directors }))
    },
    due: async (limit) => {
      const rows = (await rpc('film_news_due', { p_limit: limit })) || []
      return { ids: rows.map((row) => row.qid), waiting: Number(rows[0]?.waiting || 0) }
    },
    save: (films) => inTurn(() => rpc('store_film_news', { films: asStored(films) })),
    skip: async (ids) => {
      if (ids.length) await rpc('skip_film_news', { qids: ids })
    }
  },
  after: async () => {
    forgetFilmCatalogue()
    forgetReleaseDates()
    forgetCredits()
    await filmIndex.refresh().catch(() => null)
  }
})

const enabled = env.WIKIDATA_LOOKUP !== 'off' && env.NODE_ENV !== 'test'
let nextAsk = 0
/** Called wherever people ask for films: when it is time, one server looks for news after its answer has gone out. */
export function touchFilmNews() {
  if (!enabled || Date.now() < nextAsk) return
  nextAsk = Date.now() + AGAIN_MINUTES * 60_000
  runInBackground(filmNews.run())
}
