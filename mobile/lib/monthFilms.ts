// "My month in films": what the picture of a month says, worked out from the diary's lines without React, so it can be
// tested. The films counted are the ones the diary shows under that month.
import type { DiaryRow } from './diaryFormat'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** A month with so few films gets their names instead of a nearly empty calendar. */
export const FEW = 4
/** For so long into a new month, "my month" is still the last one. */
const FIRST_WEEK = 7

/** A film that can be the film of the month. */
export type MonthBest = { id: number; title: string; when: string; stub: string }
export type MonthStory = {
  key: string // YYYY-MM
  name: string
  /** Under the name: "my month in films", with the year of an earlier year. */
  line: string
  films: number
  daysOn: number
  loved: number
  /** Empty places before the 1st, in a week that starts on Monday. */
  blanks: number
  days: { day: number; on: boolean; ahead: boolean }[]
  /** Loved films, the likeliest film of the month first. */
  best: MonthBest[]
  /** All of them, first to last, when there are only a few. */
  few: { id: number; title: string; loved: boolean }[] | null
}

const pad = (n: number) => String(n).padStart(2, '0')
const monthOf = (date: Date, back = 0) => {
  const d = new Date(date.getFullYear(), date.getMonth() - back, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
const short = (title: string) => title.replace(/\s*\(\d{4}\)$/, '')
const filmOf = (row: DiaryRow) => (row.kind === 'entry' ? row.entry.film : row.rated.film)
/** Liked, or three and a half stars and up: the same line the Letterboxd import draws. */
const isLoved = (row: DiaryRow) => (row.kind === 'entry' ? (row.entry.stars ?? 0) >= 7 : row.rated.rating === 'love')

/** 1st, 2nd, 3rd, 11th, 21st … */
export function ordinal(n: number) {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'
  return `${n}${tail}`
}

/** The month to show first: this one, in its first week the last one, or else the newest one with films. */
export function monthToShow(rows: DiaryRow[], today: Date): string | null {
  const has = new Set(rows.map((row) => row.day.slice(0, 7)))
  const [now, last] = [monthOf(today), monthOf(today, 1)]
  if (today.getDate() <= FIRST_WEEK && has.has(last)) return last
  if (has.has(now)) return now
  return [...has].sort().pop() ?? null
}

/** `picks`: the member's all-time favourites, which make a likely film of the month. Null for a month without films. */
export function monthStory(rows: DiaryRow[], key: string, today: Date, picks: number[] = []): MonthStory | null {
  const mine = rows.filter((row) => row.day.startsWith(key))
  if (!mine.length) return null
  const [year, month] = key.split('-').map(Number)
  const seen = new Set(mine.map((row) => Number(row.day.slice(8, 10))))
  const length = new Date(year, month, 0).getDate()
  // Up to which day the month has come.
  const now = monthOf(today)
  const come = key < now ? length : key === now ? today.getDate() : 0

  // Most stars first, then an all-time favourite, then the newest.
  const worth = (row: DiaryRow) => (row.kind === 'entry' ? (row.entry.stars ?? 0) * 10 : 0) + (picks.includes(filmOf(row).id) ? 5 : 0)
  const listed = new Set<number>()
  const best = mine
    .filter(isLoved)
    .map((row, i) => ({ row, i }))
    .sort((a, b) => worth(b.row) - worth(a.row) || a.i - b.i)
    .filter(({ row }) => !listed.has(filmOf(row).id) && listed.add(filmOf(row).id))
    .map(({ row }) => {
      const day = Number(row.day.slice(8, 10))
      const stars = row.kind === 'entry' ? (row.entry.stars as number) / 2 : null
      return {
        id: filmOf(row).id,
        title: short(filmOf(row).title),
        when: `on ${WEEKDAYS[new Date(year, month - 1, day).getDay()]} the ${ordinal(day)}`,
        stub: stars ? `${stars} STARS` : 'LOVED'
      }
    })

  const few = mine.length <= FEW ? mine.map((row) => ({ id: filmOf(row).id, title: short(filmOf(row).title), loved: isLoved(row) })).reverse() : null
  const loved = mine.filter(isLoved).length
  const older = year === today.getFullYear() ? '' : `, ${year}`
  const count = ['', 'one film', 'two films', 'three films', 'four films'][mine.length]
  return {
    key,
    name: MONTHS[month - 1],
    line: `${few ? count + (loved < mine.length ? '' : loved === 1 ? ', a good one' : ', all good') : 'my month in films'}${older}`,
    films: mine.length,
    daysOn: seen.size,
    loved,
    blanks: (new Date(year, month - 1, 1).getDay() + 6) % 7,
    days: Array.from({ length }, (_, i) => ({ day: i + 1, on: seen.has(i + 1), ahead: i + 1 > come })),
    best,
    few
  }
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** The text that goes out where a picture can't be shared. */
export function monthStoryText(story: MonthStory, best: MonthBest | undefined, webUrl: string) {
  return [`My ${story.name} in films: ${many(story.films, 'film')} on ${many(story.daysOn, 'day')}.`, best ? `Film of the month: ${best.title}.` : null, `Yours? ${webUrl}`].filter(Boolean).join('\n')
}
