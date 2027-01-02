// Films in the admin app (ariyoo.app/control): find one, set its facts by hand, choose its poster, add it, hide it, or make
// two of the same into one. What is set by hand lies in film_edits and wins over every automatic update (see the migration
// 20270103090000_admin_app.sql).
import { supabase } from '../supabaseClient.js'
import { env } from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { automaticPosterUrl, freePoster, imdbOf, posterUrl } from '../lib/films/filmFeatures.js'
import { editOf } from '../lib/films/filmEdits.js'
import { posterChoices, posterImageUrl } from '../lib/films/omdbPosters.js'
import { createTmdbClient } from '../lib/films/tmdb.js'
import { parseTmdbFilm, tmdbLanguage } from '../lib/films/tmdbFilms.js'
import { catalogGenres } from '../lib/films/wikidataSearch.js'
import { laterDate } from '../lib/films/releaseDate.js'
import { LOOKED_ON, upcomingFilms } from '../data/upcomingFilms.js'
import { forgetFilmCatalogue } from './filmCatalogueService.js'
import { creditsFor, creditsOf, forgetCredits } from './creditsService.js'
import { forgetReleaseDates } from './comingService.js'
import { forgetDailySet } from './dailySetService.js'
import { filmIndex, isSameFilm } from './filmService.js'
import { filmEditsReady, refreshFilmEdits } from './filmEditsService.js'
import { yearList } from './yearListService.js'
import { filmListsOn } from './filmListsService.js'

export const FILM_FILTERS = ['all', 'added', 'new', 'upcoming', 'daily', 'edited', 'hidden']
const PAGE = 30
const notFound = () => new AppError('Film not found', 404, 'NOT_FOUND')
const fail = (error) => {
  if (error.code === 'P0002') throw notFound()
  throw error
}

/** A film in a list. */
const listed = (row) => ({
  id: row.id, title: row.title, year: row.year, language: row.origin_language || '', genres: row.genres || [], poster: posterUrl(row),
  daily: row.in_deck, outOn: row.out_on ?? null, added: Number(row.added || 0), edited: Boolean(row.edited), hidden: Boolean(row.hidden), answers: Number(row.answers || 0)
})

export async function findFilms({ search = '', filter = 'all', page = 0 }) {
  const [{ data, error }] = await Promise.all([supabase.rpc('admin_find_films', { p_search: search, p_filter: filter, p_limit: PAGE, p_offset: page * PAGE }), filmEditsReady()])
  if (error) throw error
  const total = Number(data?.[0]?.total || 0)
  return { films: (data || []).map(listed), total, more: (page + 1) * PAGE < total }
}

async function rowOf(id) {
  const { data, error } = await supabase.from('movies').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw notFound()
  return data
}

const ourDate = new Map(upcomingFilms.map((film) => [film.id, film.out_on]))

/** Everything about one film. */
export async function getFilm(id) {
  await refreshFilmEdits()
  const [row, numbers, coming, credits, marks] = await Promise.all([
    rowOf(id),
    supabase.rpc('admin_film_numbers', { p_movie: id }),
    supabase.from('upcoming_films').select('out_on, moved').eq('movie_id', id).maybeSingle(),
    creditsFor([id]),
    supabase.from('year_list_films').select('year, times, hidden').eq('movie_id', id).order('year')
  ])
  for (const { error } of [numbers, coming, marks]) if (error) throw error
  const edit = editOf(row)
  const makers = creditsOf(row, credits)
  const ours = ourDate.get(id)
  const said = coming.data?.out_on ?? null
  return {
    id: row.id,
    title: row.title,
    year: row.year,
    language: row.origin_language || '',
    genres: row.genres || [],
    names: edit?.fields?.names || [],
    directors: makers.directors,
    actors: makers.actors,
    music: makers.music,
    outOn: ourDate.has(id) && !coming.data?.moved ? (coming.data ? laterDate(ours, said, LOOKED_ON) : ours) : said,
    daily: row.in_deck,
    hidden: Boolean(edit?.hidden),
    /** Names of what was set by hand. */
    edited: Object.keys(edit?.fields || {}),
    source: row.source,
    imdbId: imdbOf(row),
    wikidataId: row.wikidata_id || null,
    poster: posterUrl(row),
    posterKind: edit?.poster ? (edit.poster === 'none' ? 'none' : 'chosen') : 'automatic',
    numbers: numbers.data,
    yearLists: marks.data || [],
    // A film that came from elsewhere can be made one with another; the app's own list stays as it is.
    canMerge: row.id >= 1_000_000
  }
}

// Every list of films here is read again. Other copies of the server have theirs for a few minutes more.
async function filmsChanged() {
  forgetFilmCatalogue()
  forgetCredits()
  forgetReleaseDates()
  forgetDailySet()
  yearList.forget()
  await refreshFilmEdits()
  await filmIndex.refresh().catch(() => null)
}

/** `fields`: a value sets it, null gives it back to the automatic updates. */
export async function saveFilm(id, { hidden = null, ...fields }) {
  // The year goes with the release date, unless it is set itself.
  const given = fields.outOn !== undefined && fields.outOn !== null && fields.year === undefined ? { ...fields, year: Number(fields.outOn.slice(0, 4)) } : fields
  const { outOn, ...rest } = given
  const { error } = await supabase.rpc('save_film_edits', { p_movie_id: id, p_fields: { ...rest, ...(outOn !== undefined ? { out_on: outOn } : {}) }, p_hidden: hidden })
  if (error) fail(error)
  await filmsChanged()
  return getFilm(id)
}

/** What can be its poster, and which one is. */
export async function getPosterChoices(id, { tmdbId = null } = {}) {
  await refreshFilmEdits()
  const row = await rowOf(id)
  const imdbId = imdbOf(row)
  const { choices, failed, tmdbId: from } = await posterChoices(row, { imdbId, tmdbId })
  const free = freePoster(row)
  const edit = editOf(row)
  return {
    now: posterUrl(row),
    automatic: automaticPosterUrl(row),
    chosen: edit?.poster || null,
    tmdbId: from,
    failed,
    choices: [...(free ? [{ from: 'Wikimedia', link: free, preview: free, language: null, width: null, height: null }] : []), ...choices]
  }
}

/** `poster`: an address from getPosterChoices, 'none' for the one the apps draw, or null for the automatic one. */
export async function choosePoster(id, poster) {
  const row = await rowOf(id)
  let link = poster
  if (poster && poster !== 'none') {
    link = poster === freePoster(row) ? poster : posterImageUrl(poster)
    if (!link) throw new AppError('Choose a picture from TMDB, OMDb or Wikimedia', 400, 'NOT_A_POSTER')
  }
  const { error } = await supabase.rpc('save_film_poster', { p_movie_id: id, p_poster: link })
  if (error) fail(error)
  await filmsChanged()
  return getFilm(id)
}

// ---- Adding --------------------------------------------------------------------------------------------------------------
const tmdb = createTmdbClient({ key: env.TMDB_API_KEY })
const PICTURE = /^\/[A-Za-z0-9_-]{5,60}\.(jpg|png)$/
const yearOf = (date) => Number(/^(\d{4})-/.exec(String(date || ''))?.[1]) || null

/** The film we have that this one would be, or null. */
async function ourFilm({ title, year, language = '', imdbId = null }) {
  const known = (await filmIndex.all()).map(({ film }) => film)
  return known.find((film) => imdbId && film.imdb_id === imdbId) || known.find((film) => isSameFilm(film, { title, year, origin_language: language })) || null
}
const named = (film) => film && { id: film.id, title: film.title, year: film.year }

/** TMDB's films of this name, each with ours when we have it. Null without a TMDB key. */
export async function lookUpFilms(title, year, { client = tmdb } = {}) {
  if (!client) return null
  const body = await client.get('/search/movie', { query: title, include_adult: 'false', ...(year ? { primary_release_year: String(year) } : {}) })
  const hits = (body?.results || []).filter((hit) => hit?.title).slice(0, 12)
  return Promise.all(
    hits.map(async (hit) => ({
      tmdbId: hit.id,
      title: hit.title,
      original: hit.original_title !== hit.title ? hit.original_title : null,
      year: yearOf(hit.release_date),
      date: hit.release_date || null,
      language: tmdbLanguage(hit) || '',
      preview: PICTURE.test(String(hit.poster_path || '')) ? `https://image.tmdb.org/t/p/w185${hit.poster_path}` : null,
      ours: yearOf(hit.release_date) ? named(await ourFilm({ title: hit.title, year: yearOf(hit.release_date), language: tmdbLanguage(hit) || '' })) : null
    }))
  )
}

const names = (people, test = () => true, most = 8) => [...new Set((people || []).filter(test).map((one) => String(one.name || '').trim()).filter(Boolean))].slice(0, most)

/** Adds the film TMDB has under this number, with its cast, crew and date. Returns { id, added }: false when we had it. */
export async function addFromTmdb(tmdbId, { client = tmdb } = {}) {
  if (!client) throw new AppError('TMDB isn’t set up', 503, 'TMDB_OFF')
  const body = await client.get(`/movie/${tmdbId}`, { append_to_response: 'external_ids,credits' })
  if (!body || body.adult) throw notFound()
  const parsed = parseTmdbFilm(body)
  const film = { title: String(body.title || '').trim().slice(0, 200), year: yearOf(body.release_date), language: tmdbLanguage(body) || '', genres: catalogGenres((body.genres || []).map((genre) => String(genre?.name || ''))), imdbId: parsed?.imdb_id || null }
  if (!film.title || !film.year) throw new AppError('TMDB has no year for this film yet. Add it by hand.', 422, 'NO_YEAR')
  const had = await ourFilm(film)
  if (had) return { id: had.id, added: false }
  const { data: id, error } = await supabase.rpc(...(parsed ? ['import_imdb_film', { film: parsed }] : ['add_film_by_hand', { film }]))
  if (error) throw error
  const crew = (job) => names(body.credits?.crew, (one) => one.job === job, 3)
  const credits = { movie_id: id, directors: crew('Director'), actors: names(body.credits?.cast), music: crew('Original Music Composer') }
  const { error: creditsError } = await supabase.from('film_credits').upsert(credits, { onConflict: 'movie_id', ignoreDuplicates: true })
  if (creditsError) throw creditsError
  if (Date.parse(body.release_date) > Date.now()) {
    const { error: dateError } = await supabase.from('upcoming_films').upsert({ movie_id: id, out_on: body.release_date }, { onConflict: 'movie_id', ignoreDuplicates: true })
    if (dateError) throw dateError
  }
  await filmsChanged()
  return { id, added: true }
}

/** Adds a film nobody else knows. `anyway`: although one of ours looks the same. */
export async function addByHand({ title, year, language = '', genres = [], directors, actors, music, outOn, anyway = false }) {
  const same = anyway ? null : await ourFilm({ title, year, language })
  if (same) throw Object.assign(new AppError(`${same.title} (${same.year}) is there already`, 409, 'FILM_EXISTS'), { details: { film: named(same) } })
  const { data: id, error } = await supabase.rpc('add_film_by_hand', { film: { title, year, language, genres } })
  if (error) throw error
  const more = { ...(directors?.length ? { directors } : {}), ...(actors?.length ? { actors } : {}), ...(music?.length ? { music } : {}), ...(outOn ? { outOn, year } : {}) }
  if (Object.keys(more).length) await saveFilm(id, more)
  else await filmsChanged()
  return { id, added: true }
}

/** Two rows of one film become one: what people did with `id` goes to `into`. */
export async function mergeFilm(id, into) {
  const { data, error } = await supabase.rpc(filmListsOn() ? 'merge_films_and_lists' : 'merge_films', { p_from: id, p_into: into })
  if (error?.code === '22023') throw new AppError('This film is in the app’s own list and stays. Open the other one and merge it into this.', 409, 'FILM_STAYS')
  if (error) fail(error)
  await filmsChanged()
  return { into, moved: data }
}

/** In or out of the list of the year ("My top 10 of 2026"). */
export async function hideFromYearList(id, year, hidden) {
  const { data, error } = await supabase.from('year_list_films').update({ hidden }).eq('movie_id', id).eq('year', year).select('movie_id')
  if (error) throw error
  if (!data?.length) throw notFound()
  yearList.forget()
  return getFilm(id)
}
