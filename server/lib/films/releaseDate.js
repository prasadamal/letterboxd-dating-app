// When a film comes out, as exactly as anybody has said: a day (2027-04-14), a month (2027-05) or a year (2027).

const AHEAD_MS = 14 * 60 * 60 * 1000
/** The day it is where the day starts first: a film is out as soon as it is its day anywhere. */
export const latestDay = (now = Date.now()) => new Date(now + AHEAD_MS).toISOString().slice(0, 10)
export const latestYear = (now = Date.now()) => Number(latestDay(now).slice(0, 4))

/** A film known only by its month or year is out once that is over. Nothing known: not out. */
export function isOut(on, now = Date.now()) {
  if (!on) return false
  const day = latestDay(now)
  return on.length === 10 ? day >= on : day.slice(0, on.length) > on
}

/** For sorting: a month or a year stands behind the days in it, and what nobody knows at the very end. */
export const lastDayOf = (on) => (on ? `${on}-99-99`.slice(0, 10) : '9999')

/**
 * Two sources for one film. Films are put off far more often than brought forward, and the first date often stays on
 * Wikidata: so theirs counts only when it isn't before ours (or, when we have none, before the day we looked).
 */
export const laterDate = (ours, theirs, lookedOn) => (theirs && theirs >= (ours || lookedOn) ? theirs : (ours ?? null))
