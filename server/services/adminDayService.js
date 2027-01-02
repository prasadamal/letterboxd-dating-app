// The day's ten in the admin app: today and the days after, and one film swapped for another.
//
// A day that hasn't come is worked out as the picker would pick it now, and stored only when the owner changes something in
// it; then it stays as it is until its day. Days begin at 00:00 UTC (half past five in the morning in India).
import { supabase } from '../supabaseClient.js'
import { AppError } from '../middleware/errors.js'
import { enrichFilm, posterUrl } from '../lib/films/filmFeatures.js'
import { isHidden } from '../lib/films/filmEdits.js'
import { utcDayNumber } from '../lib/dailyMovies.js'
import { DAILY_ALGORITHM, computeDailySets, forgetDailySet, getDailySet } from './dailySetService.js'
import { dailyNumber } from './dailyService.js'
import { filmRowsById } from './filmCatalogueService.js'
import { refreshFilmEdits } from './filmEditsService.js'
import { comingFilms } from './comingService.js'

export const DAYS_AHEAD = 7
const OURS = 'Our pick today'
/** Labels that say something about the film itself: with another film they are written anew. */
const ABOUT_THE_FILM = {
  spotlight: (film) => (film.language !== 'English' ? `Spotlight: ${film.language} cinema` : OURS),
  world: (film) => (film.language !== 'English' ? `World cinema: ${film.language}` : OURS),
  auteur: (film) => (film.director ? `Director's pick: ${film.director}` : OURS)
}

const numberOf = (day) => utcDayNumber(new Date(`${day}T00:00:00Z`))

/** Today and the next days: [{ day, number, today, changed, films }]. */
export async function getDays(now = new Date()) {
  const today = now.toISOString().slice(0, 10)
  // Today's is made on its first use; looking at it here may be that.
  await getDailySet(today)
  const sets = await computeDailySets(utcDayNumber(now), DAYS_AHEAD)
  const rows = await filmRowsById(sets.flatMap((set) => set.movie_ids))
  return sets.map((set) => ({
    day: set.day,
    number: dailyNumber(new Date(`${set.day}T00:00:00Z`)),
    today: set.day === today,
    changed: set.slots.some((slot) => slot.byHand),
    faceOff: set.face_off,
    films: set.movie_ids.map((id) => {
      const film = rows.get(id)
      const slot = set.slots.find((one) => one.id === id)
      return { id, title: film?.title || `Film ${id}`, year: film?.year ?? null, language: film?.origin_language || '', poster: film ? posterUrl(film) : null, label: slot?.label || '', note: slot?.note || '', byHand: Boolean(slot?.byHand) }
    })
  }))
}

/** The day's list with `film` in the place of `old`. A face-off is two films: with one of them gone it is none. */
export function withSwap(slots, old, film, label) {
  const place = slots.find((slot) => slot.id === old)
  return slots.map((slot) => {
    if (slot.id === old) return { id: film.id, slot: slot.slot, label: label || (ABOUT_THE_FILM[slot.slot] ? ABOUT_THE_FILM[slot.slot](film) : OURS), byHand: true }
    if (!place?.faceOff || !slot.faceOff) return slot
    const { faceOff: _, note: __, ...rest } = slot
    return { ...rest, label: OURS }
  })
}

/** Puts film `into` in the place of `old` on that day. Returns how many people who had opened the day get it too. */
export async function swapFilm(day, old, into, label = '', now = new Date()) {
  const today = utcDayNumber(now)
  const number = numberOf(day)
  if (!Number.isInteger(number) || number < today || number >= today + DAYS_AHEAD) throw new AppError('Only today and the next six days can be changed', 400, 'NOT_THAT_DAY')
  await refreshFilmEdits()
  const { data: row, error } = await supabase.from('movies').select('*').eq('id', into).maybeSingle()
  if (error) throw error
  if (!row) throw new AppError('Film not found', 404, 'NOT_FOUND')
  if (isHidden(row)) throw new AppError('This film is hidden. Show it again first.', 409, 'FILM_HIDDEN')
  // Out by then is what counts, so a film can be one of the ten on its first day.
  if ((await comingFilms())(row) && !(await outBy(row, day))) throw new AppError('This film isn’t out on that day yet', 409, 'FILM_NOT_OUT')

  if (number === today) await getDailySet(day)
  const sets = await computeDailySets(today, number - today + 1)
  const set = sets[sets.length - 1]
  if (!set.movie_ids.includes(old)) throw new AppError('The day has changed meanwhile. Look at it again.', 409, 'DAY_CHANGED')
  if (set.movie_ids.includes(into)) throw new AppError('This film is one of that day’s ten already', 409, 'FILM_THERE')
  // The list of the first days had no slots.
  const before = set.slots.length ? set.slots : set.movie_ids.map((id) => ({ id, slot: 'pick', label: '' }))
  const slots = withSwap(before, old, enrichFilm(row), label.trim())
  const faceOff = before.find((slot) => slot.id === old)?.faceOff ? null : set.face_off
  if (!set.stored) {
    const { error: storeError } = await supabase.from('daily_sets').insert({ day, movie_ids: set.movie_ids, slots: set.slots, face_off: set.face_off, algorithm: DAILY_ALGORITHM })
    // Stored by somebody else this very moment: the swap below says so when it isn't the same ten.
    if (storeError && storeError.code !== '23505') throw storeError
  }
  const { data: people, error: swapError } = await supabase.rpc('swap_daily_film', { p_day: day, p_before: set.movie_ids, p_old: old, p_new: into, p_slots: slots, p_face_off: faceOff })
  if (swapError) throw swapError
  if (people === null) throw new AppError('The day has changed meanwhile. Look at it again.', 409, 'DAY_CHANGED')
  forgetDailySet()
  return { people }
}

async function outBy(film, day) {
  const on = (await comingFilms())(film)?.on
  return Boolean(on) && on.length === 10 && on <= day
}

/** A coming day goes back to what the app picks by itself. Today stays: people have it. */
export async function resetDay(day, now = new Date()) {
  const today = now.toISOString().slice(0, 10)
  if (!(day > today)) throw new AppError('Only a day that hasn’t come yet can go back', 400, 'NOT_THAT_DAY')
  const { error } = await supabase.from('daily_sets').delete().eq('day', day)
  if (error) throw error
  forgetDailySet()
}
