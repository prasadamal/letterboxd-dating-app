// One daily ten for everyone: created by the first request of the UTC day and stored in daily_sets,
// so every player, every challenge link and every later day's picker sees the same films.
import { supabase } from '../supabaseClient.js'
import { selectAll, selectAllIn } from '../lib/paging.js'
import { enrichFilm } from '../lib/films/filmFeatures.js'
import { isHidden } from '../lib/films/filmEdits.js'
import { filmEditsReady } from './filmEditsService.js'
import { oddsByFilm } from '../lib/films/filmStats.js'
import { DAILY_COUNT, pickDailySet } from '../lib/films/dailyPicker.js'
import { utcDayNumber } from '../lib/dailyMovies.js'

export const DAILY_ALGORITHM = 'slots-v2'
const HISTORY_DAYS = 150

const dayString = (dayNumber) => new Date(dayNumber * 86_400_000).toISOString().slice(0, 10)
const dayNumberOf = (day) => utcDayNumber(new Date(`${day}T00:00:00Z`))

async function readSet(day) {
  const { data, error } = await supabase.from('daily_sets').select('day, movie_ids, slots, face_off, algorithm').eq('day', day).maybeSingle()
  if (error) throw error
  return data
}

// Everyone's answers so far, for the picker's "how likely is a fan to have seen / liked this" estimates.
async function ratingCounts(ids) {
  const rows = await selectAllIn(ids, (part) =>
    supabase.from('movie_rating_stats').select('movie_id, likes, dislikes, not_seen, so_so').in('movie_id', part).order('movie_id')
  )
  return new Map(rows.map((r) => [r.movie_id, { likes: r.likes || 0, dislikes: r.dislikes || 0, notSeen: r.not_seen || 0, soSo: r.so_so || 0 }]))
}

// Before this table existed, each player's first visit stored the day's films in daily_batches (the old
// picker gave everyone the same ten). If anyone already has today's films, keep them for the whole day.
async function legacyBatch(day) {
  const { data, error } = await supabase
    .from('daily_batches')
    .select('movie_ids')
    .eq('day', day)
    .eq('seq', 0)
    .limit(1)
  if (error) throw error
  return data?.[0]?.movie_ids?.length ? data[0].movie_ids : null
}

/** The days from `dayNumber` on, `days` of them, as they are stored or would be picked now: each one knows the ones before. */
export async function computeDailySets(dayNumber, days = 1) {
  const [catalog, historyRows] = await Promise.all([
    selectAll(() => supabase.from('movies').select('*').eq('in_deck', true).order('id')),
    selectAll(() => supabase.from('daily_sets').select('day, movie_ids').gte('day', dayString(dayNumber - HISTORY_DAYS)).lt('day', dayString(dayNumber)).order('day')),
    filmEditsReady()
  ])
  const films = catalog.filter((film) => !isHidden(film)).map(enrichFilm)
  const [counts, stored] = await Promise.all([
    ratingCounts(films.map((f) => f.id)),
    days > 1 ? selectAll(() => supabase.from('daily_sets').select('day, movie_ids, slots, face_off').gte('day', dayString(dayNumber)).lt('day', dayString(dayNumber + days)).order('day')) : []
  ])
  const odds = oddsByFilm(films, counts)
  const history = historyRows.map((r) => ({ dayNumber: dayNumberOf(r.day), ids: r.movie_ids }))
  const sets = []
  for (let n = dayNumber; n < dayNumber + days; n += 1) {
    const row = stored.find((one) => one.day === dayString(n))
    const picked = row ? null : pickDailySet({ films, odds, dayNumber: n, history, count: DAILY_COUNT })
    const set = row ? { ...row, stored: true } : { day: dayString(n), movie_ids: picked.films.map((f) => f.id), slots: picked.films, face_off: picked.faceOff, stored: false }
    history.push({ dayNumber: n, ids: set.movie_ids })
    sets.push(set)
  }
  return sets
}

export async function computeDailySet(dayNumber) {
  const [set] = await computeDailySets(dayNumber)
  return { films: set.slots, faceOff: set.face_off }
}

// A stored set never changes, and every member asks for today's, so each copy of the server remembers it for a while.
// Whoever asks while it is being read or worked out waits for the same answer: at the start of a day that is everyone.
const SET_TTL_MS = 10 * 60_000
let known = { day: null, set: null, until: 0 }
const askedFor = new Map()

/** The daily set for a UTC day ('YYYY-MM-DD'), creating it on first use. */
export async function getDailySet(day = new Date().toISOString().slice(0, 10)) {
  if (known.day === day && known.until > Date.now()) return known.set
  if (!askedFor.has(day)) {
    askedFor.set(
      day,
      findOrCreateSet(day)
        .then((set) => {
          // Only the newest day's: older ones are asked for by a challenge link now and then.
          if (set.movie_ids?.length && (!known.day || day >= known.day)) known = { day, set, until: Date.now() + SET_TTL_MS }
          return set
        })
        .finally(() => askedFor.delete(day))
    )
  }
  return askedFor.get(day)
}

/** For tests: the next call asks the database again. */
export function forgetDailySet() {
  known = { day: null, set: null, until: 0 }
  setFilms = { key: null, films: null, until: 0 }
}

let setFilms = { key: null, films: null, until: 0 }

/** These films' whole rows, in this order. Today's ten are remembered as the set is. The rows are shared: never change one. */
export async function filmsOfSet(ids) {
  const key = ids.join()
  if (setFilms.key === key && setFilms.until > Date.now()) return setFilms.films
  const { data, error } = await supabase.from('movies').select('*').in('id', ids)
  if (error) throw error
  const byId = new Map((data || []).map((film) => [film.id, film]))
  const films = ids.map((id) => byId.get(id)).filter(Boolean)
  if (films.length === ids.length) setFilms = { key, films, until: Date.now() + SET_TTL_MS }
  return films
}

async function findOrCreateSet(day) {
  const existing = await readSet(day)
  if (existing) return existing

  const legacy = await legacyBatch(day)
  let row
  if (legacy) {
    row = { day, movie_ids: legacy, slots: [], face_off: null, algorithm: 'legacy' }
  } else {
    const picked = await computeDailySet(dayNumberOf(day))
    row = {
      day,
      movie_ids: picked.films.map((f) => f.id),
      slots: picked.films,
      face_off: picked.faceOff,
      algorithm: DAILY_ALGORITHM
    }
  }
  if (!row.movie_ids.length) return row
  const { error } = await supabase.from('daily_sets').insert(row)
  // Two first-visitors at once: the second insert loses and reads the winner's set.
  if (error && error.code !== '23505') throw error
  return (await readSet(day)) || row
}

/** Map<movieId, {slot, label, note?, faceOff?}> for showing each film's slot on its card. */
export function slotInfo(set) {
  return new Map((set?.slots || []).map((s) => [s.id, { slot: s.slot, label: s.label, ...(s.note ? { note: s.note } : {}), ...(s.faceOff ? { faceOff: s.faceOff } : {}) }]))
}

// Which films the daily ten showed on which day, for the film personalities: one small read, kept for a while.
const SHOWN_TTL_MS = 10 * 60_000
let shown = null
let reading = null

async function readShown() {
  const rows = await selectAll(() => supabase.from('daily_sets').select('day, movie_ids').order('day'))
  return { byDay: new Map(rows.map((r) => [r.day, new Set(r.movie_ids)])), readAt: Date.now() }
}

/** Map<'YYYY-MM-DD', Set<film id>>. Empty when it can't be read: personalities then do without. */
export async function dailySetsByDay() {
  if (shown && Date.now() - shown.readAt < SHOWN_TTL_MS) return shown.byDay
  reading ||= readShown()
    .then((value) => (shown = value))
    .finally(() => {
      reading = null
    })
  return (await reading.catch(() => null))?.byDay || shown?.byDay || new Map()
}
