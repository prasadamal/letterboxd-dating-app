// Import from a member's own Letterboxd export (Letterboxd: Settings → Data → Export your data). The app
// reads the CSV files on the phone and sends only names, years, star ratings, likes and dates; nothing
// is fetched from Letterboxd. Films are matched to the catalogue by title and year; films TwoTickets
// doesn't have yet are reported back, not looked up. Anything already in TwoTickets wins: an existing
// rating, diary entry or watchlist film is never changed, so importing twice adds nothing.
import { supabase } from '../supabaseClient.js'
import { AppError } from '../middleware/errors.js'
import { selectAll } from '../lib/paging.js'
import { foldName } from '../lib/films/wikidataSearch.js'
import { DIARY_LIMIT, latestDiaryDay } from './diaryService.js'
import { WATCHLIST_LIMIT } from './watchlistService.js'
import { posterUrl } from '../lib/films/filmFeatures.js'

export const IMPORT_LIMITS = { ratings: 10000, likes: 10000, diary: DIARY_LIMIT, watchlist: 2000 }
const BATCH = 500

const invalid = (message) => new AppError(message, 400, 'VALIDATION_ERROR')

/** Lower case, accents folded (Latin only), punctuation as spaces: "Amélie" and "amelie" agree. */
export function titleKey(value) {
  return foldName(String(value || '').normalize('NFC').toLowerCase())
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || value < '1900-01-01' ? null : value
}

function film(item) {
  if (!item || typeof item !== 'object') return null
  const name = typeof item.name === 'string' ? item.name.trim().slice(0, 300) : ''
  const year = Number.isInteger(item.year) && item.year >= 1870 && item.year <= 2100 ? item.year : null
  return name ? { name, year } : null
}

function stars(value) {
  // Letterboxd ratings are 0.5 to 5 in half stars; stored as 1 to 10.
  const n = Number(value)
  return Number.isFinite(n) && n >= 0.5 && n <= 5 ? Math.round(n * 2) : null
}

/**
 * Checks and trims what the app sent. Unknown fields are ignored; bad rows are dropped, not fatal. A diary day
 * that hasn't happened yet is a bad row, as it is when a member logs a film by hand.
 */
export function parseImport(body, now = new Date()) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('Nothing to import')
  const list = (key) => {
    const value = body[key]
    if (value === undefined) return []
    if (!Array.isArray(value)) throw invalid('That file could not be read')
    if (value.length > IMPORT_LIMITS[key]) throw invalid(`Up to ${IMPORT_LIMITS[key]} ${key} at a time`)
    return value
  }
  const ratings = list('ratings').map((r) => { const f = film(r); const s = stars(r?.rating); return f && s ? { ...f, stars: s, date: day(r.date) } : null }).filter(Boolean)
  const likes = list('likes').map((r) => { const f = film(r); return f ? { ...f, date: day(r.date) } : null }).filter(Boolean)
  const diary = list('diary')
    .map((r) => { const f = film(r); const on = day(r?.watchedOn); return f && on && on <= latestDiaryDay(now) ? { ...f, watchedOn: on, stars: stars(r.rating), rewatch: r.rewatch === true } : null })
    .filter(Boolean)
  const watchlist = list('watchlist').map(film).filter(Boolean)
  if (!ratings.length && !likes.length && !diary.length && !watchlist.length) throw invalid('No films found in that file')
  return { ratings, likes, diary, watchlist }
}

/** Title + year → film id, from every name a film has (search_terms holds its other names). */
export function buildCatalogIndex(movies) {
  const exact = new Map()
  for (const m of movies) {
    const names = new Set([m.title, ...String(m.search_terms || '').split(' | ')])
    for (const name of names) {
      const key = titleKey(name)
      if (!key) continue
      const k = `${key}|${m.year ?? ''}`
      if (!exact.has(k)) exact.set(k, [])
      if (!exact.get(k).includes(m.id)) exact.get(k).push(m.id)
    }
  }
  return exact
}

/** The one film with this name and year (or a year either side, if only one fits), else null. */
export function findFilm(index, { name, year }) {
  const key = titleKey(name)
  const one = (ids) => (ids && ids.length === 1 ? ids[0] : null)
  if (year == null) return one(index.get(`${key}|`))
  const hit = index.get(`${key}|${year}`)
  if (hit) return one(hit)
  const near = [...(index.get(`${key}|${year - 1}`) || []), ...(index.get(`${key}|${year + 1}`) || [])]
  return one([...new Set(near)])
}

/**
 * What the import will do, worked out without the database: Letterboxd stars become TwoTickets answers
 * (3.5+ or a heart: liked it; 2 or less: didn't; 2.5-3: seen it, so-so, which counts as seen but never as
 * liked or not), and nothing already in TwoTickets changes.
 */
export function planImport(data, { findId, existing, now = new Date() }) {
  const today = now.toISOString().slice(0, 10)
  const notFound = new Map()
  const idFor = (item) => {
    const id = findId(item)
    if (!id) notFound.set(`${item.name}|${item.year ?? ''}`, item.year ? `${item.name} (${item.year})` : item.name)
    return id
  }
  const answers = new Map() // movie id → { rating, at }
  for (const r of data.ratings) {
    const id = idFor(r)
    if (!id) continue
    const rating = r.stars >= 7 ? 'love' : r.stars <= 4 ? 'hate' : 'meh'
    answers.set(id, { rating, at: r.date })
  }
  for (const l of data.likes) {
    const id = idFor(l)
    if (!id) continue
    const before = answers.get(id)
    if (!before || before.rating === 'meh') answers.set(id, { rating: 'love', at: before?.at || l.date })
  }
  const ratingRows = [...answers.entries()]
    .filter(([id]) => !existing.rated.has(id))
    .map(([id, a]) => ({ movie_id: id, rating: a.rating, rated_at: a.at && a.at <= today ? `${a.at}T12:00:00.000Z` : new Date().toISOString() }))

  const diaryKeys = new Set(existing.diary)
  const diaryRows = []
  for (const d of data.diary) {
    const id = idFor(d)
    if (!id) continue
    const key = `${id}|${d.watchedOn}`
    if (diaryKeys.has(key)) continue
    diaryKeys.add(key)
    diaryRows.push({ movie_id: id, watched_on: d.watchedOn, stars: d.stars, rewatch: d.rewatch, note: null })
  }

  const seen = new Set([...existing.seen, ...diaryRows.map((r) => r.movie_id)])
  for (const [id, a] of answers) if (a.rating !== 'skip') seen.add(id)
  const watchRows = []
  for (const w of data.watchlist) {
    const id = idFor(w)
    if (!id || seen.has(id) || existing.watchlist.has(id) || watchRows.some((r) => r.movie_id === id)) continue
    watchRows.push({ movie_id: id })
  }
  return { ratingRows, diaryRows, watchRows, notFound: [...notFound.values()] }
}

/**
 * Every film of the export that is in TwoTickets, for the "your imported films" list: its answer in
 * TwoTickets now (what the member had before wins), the Letterboxd stars and heart, and what this import
 * added. Most recent first. `added` holds the rows actually written (the diary and watchlist can be full).
 */
export function importedFilms(data, { findId, movies, before, added }) {
  const films = new Map()
  const entry = (item) => {
    const id = findId(item)
    if (!id || !movies.has(id)) return null
    if (!films.has(id)) films.set(id, { id, stars: null, liked: false, at: null, order: films.size })
    return films.get(id)
  }
  const touch = (f, date) => { if (date && (!f.at || date > f.at)) f.at = date }
  for (const r of data.ratings) { const f = entry(r); if (f) { f.stars = r.stars; touch(f, r.date) } }
  for (const l of data.likes) { const f = entry(l); if (f) { f.liked = true; touch(f, l.date) } }
  for (const d of data.diary) { const f = entry(d); if (f) { if (f.stars == null && d.stars) f.stars = d.stars; touch(f, d.watchedOn) } }
  for (const w of data.watchlist) entry(w)

  const newAnswer = new Map(added.ratingRows.map((r) => [r.movie_id, r.rating]))
  const newDiary = new Map()
  for (const r of added.diaryRows) newDiary.set(r.movie_id, (newDiary.get(r.movie_id) || 0) + 1)
  const newWatch = new Set(added.watchRows.map((r) => r.movie_id))

  return [...films.values()]
    .sort((a, b) => (a.at && b.at ? b.at.localeCompare(a.at) : a.at ? -1 : b.at ? 1 : 0) || a.order - b.order)
    .map((f) => {
      const movie = movies.get(f.id)
      const answer = before.answers.get(f.id) ?? newAnswer.get(f.id) ?? null
      const logged = newDiary.get(f.id) || 0
      return {
        id: f.id,
        title: movie.title,
        year: movie.year ?? null,
        poster_url: posterUrl(movie) || null,
        answer,
        stars: f.stars,
        liked: f.liked,
        watchedOn: f.at,
        onWatchlist: before.watchlist.has(f.id) || newWatch.has(f.id),
        added: { answer: newAnswer.has(f.id), diary: logged, watchlist: newWatch.has(f.id) }
      }
    })
}

async function insertInBatches(table, rows, options) {
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH)
    const query = options ? supabase.from(table).upsert(part, options) : supabase.from(table).insert(part)
    const { error } = await query
    if (error) throw error
  }
}

export async function importLetterboxd(userId, body) {
  const data = parseImport(body)
  const [movies, rated, diary, watchlist] = await Promise.all([
    selectAll(() => supabase.from('movies').select('id, title, year, search_terms, imdb_id').order('id')),
    selectAll(() => supabase.from('user_ratings').select('movie_id, rating').eq('user_id', userId).order('movie_id')),
    selectAll(() => supabase.from('diary_entries').select('movie_id, watched_on').eq('user_id', userId).order('id')),
    selectAll(() => supabase.from('watchlist').select('movie_id').eq('user_id', userId).order('movie_id'))
  ])
  const index = buildCatalogIndex(movies)
  const plan = planImport(data, {
    findId: (item) => findFilm(index, item),
    existing: {
      rated: new Set(rated.map((r) => r.movie_id)),
      seen: new Set([...rated.filter((r) => r.rating !== 'skip').map((r) => r.movie_id), ...diary.map((d) => d.movie_id)]),
      diary: diary.map((d) => `${d.movie_id}|${d.watched_on}`),
      watchlist: new Set(watchlist.map((w) => w.movie_id))
    }
  })

  const diaryRoom = Math.max(0, DIARY_LIMIT - diary.length)
  const watchRoom = Math.max(0, WATCHLIST_LIMIT - watchlist.length)
  const diaryRows = plan.diaryRows.slice(0, diaryRoom)
  const watchRows = plan.watchRows.slice(0, watchRoom)

  // Each step is safe to repeat: ratings and the watchlist skip rows that exist, and diary rows were
  // checked against the member's entries above. If a step fails, the member can simply import again.
  await insertInBatches('user_ratings', plan.ratingRows.map((r) => ({ ...r, user_id: userId })), { onConflict: 'user_id,movie_id', ignoreDuplicates: true })
  await insertInBatches('diary_entries', diaryRows.map((r) => ({ ...r, user_id: userId })))
  await insertInBatches('watchlist', watchRows.map((r) => ({ ...r, user_id: userId })), { onConflict: 'user_id,movie_id', ignoreDuplicates: true })

  const films = importedFilms(data, {
    findId: (item) => findFilm(index, item),
    movies: new Map(movies.map((m) => [m.id, m])),
    before: { answers: new Map(rated.map((r) => [r.movie_id, r.rating])), watchlist: new Set(watchlist.map((w) => w.movie_id)) },
    added: { ratingRows: plan.ratingRows, diaryRows, watchRows }
  })

  return {
    films,
    rated: plan.ratingRows.length,
    liked: plan.ratingRows.filter((r) => r.rating === 'love').length,
    disliked: plan.ratingRows.filter((r) => r.rating === 'hate').length,
    logged: diaryRows.length,
    watchlisted: watchRows.length,
    diaryFull: diaryRows.length < plan.diaryRows.length,
    watchlistFull: watchRows.length < plan.watchRows.length,
    notFoundCount: plan.notFound.length,
    notFound: plan.notFound.slice(0, 50)
  }
}
