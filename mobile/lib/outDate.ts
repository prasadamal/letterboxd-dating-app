// When a film that isn't out yet comes to cinemas, in words. The server sends it as exactly as anybody has said
// (server/services/comingService.js): a day, a month, a year, or nothing.

/** On a film that isn't out yet; `on` is 2027-04-14, 2027-05, 2027 or null. */
export type Upcoming = { on: string | null }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "Out 14 April 2027", "Coming in May 2027", "Coming in 2027", or "Not out yet". */
export function outLabel({ on }: Upcoming): string {
  const [year, month, day] = (on || '').split('-').map(Number)
  if (!year) return 'Not out yet'
  const name = month ? MONTHS[month - 1] : undefined
  if (!name) return `Coming in ${year}`
  return day ? `Out ${day} ${name} ${year}` : `Coming in ${name} ${year}`
}
