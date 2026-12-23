// The "beat my list" link: ariyoo.app/twotickets/top10/?with=<code>. The ten films and a first name are in the
// address itself, so nothing is stored on a server and it works while the server sleeps. (A query string, because
// ariyoo.app is a static site with no page for each code.)
import type { TopFilm } from './films2026'
import { TOP } from './game'

const YEAR = 'a' // this list of films; another year's list gets another letter
export const NAME_LENGTH = 14

/** A first name as it may appear on a card: letters, marks, spaces and .'- only, so a link can't carry a message. */
export function cleanName(name: string) {
  return name.normalize('NFC').replace(/[^\p{L}\p{M} .'’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH).trim()
}

/** a + two characters per film, best first, then the name. Films the player typed in themselves stay off it. */
export function encodeList(top: number[], name: string) {
  const films = top.filter((id) => id > 0).map((id) => id.toString(36).padStart(2, '0')).join('')
  const who = cleanName(name)
  return `${YEAR}${films}${who ? `.${encodeURIComponent(who)}` : ''}`
}

export type FriendList = { top: number[]; name: string }

/** The list in a link, or null when it was cut short, mistyped or made up. */
export function decodeList(code: string, films: TopFilm[]): FriendList | null {
  const [, list, rest = ''] = /^a((?:[0-9a-z]{2})+)(?:\.(.*))?$/su.exec(code.trim()) || []
  if (!list) return null
  const top = (list.match(/../g) || []).map((part) => parseInt(part, 36))
  const real = new Set(films.map((f) => f.id))
  if (top.length > TOP || top.length < 2 || new Set(top).size !== top.length || top.some((id) => !real.has(id))) return null
  let name = rest
  try {
    name = decodeURIComponent(rest)
  } catch {
    // already plain text (the browser decoded it), or cut mid-letter: cleaned below either way
  }
  return { top, name: cleanName(name) }
}

export type Comparison = {
  /** 0 to 100, or null when the player has seen none of the friend's films. */
  percent: number | null
  /** On both lists: places are 1 to 10. */
  both: { id: number; mine: number; theirs: number }[]
  /** Friend's films the player hasn't seen, best first: what to watch next. */
  unseen: number[]
  /** The friend's best film that the player has seen and left out. */
  snubbed: number | null
}

/**
 * How close two top tens are. Each film counts for its places (11 minus the place, on both lists), a shared film
 * a little less the further apart the two put it. Films the player hasn't seen are left out: not having seen a
 * film isn't disagreeing about it. Same list, same order = 100; nothing in common = 0.
 */
export function compareLists(theirs: number[], mine: number[], seen: number[]): Comparison {
  const weight = (place: number) => TOP + 1 - place
  const place = (list: number[], id: number) => list.indexOf(id) + 1
  const known = new Set([...seen, ...mine])
  const fair = theirs.filter((id) => known.has(id))
  const both = fair.filter((id) => mine.includes(id)).map((id) => ({ id, mine: place(mine, id), theirs: place(theirs, id) }))
  const all = fair.reduce((sum, id) => sum + weight(place(theirs, id)), 0) + mine.reduce((sum, _, i) => sum + weight(i + 1), 0)
  const shared = both.reduce((sum, f) => sum + (weight(f.mine) + weight(f.theirs)) * (1 - Math.abs(f.mine - f.theirs) / (2 * (TOP - 1))), 0)
  return {
    percent: fair.length ? Math.round((shared / all) * 100) : null,
    both: both.sort((a, b) => a.mine + a.theirs - b.mine - b.theirs),
    unseen: theirs.filter((id) => !known.has(id)),
    snubbed: fair.find((id) => !mine.includes(id)) ?? null
  }
}

export function closeness(percent: number) {
  if (percent >= 70) return 'Sit together.'
  if (percent >= 45) return 'Same row, different snacks.'
  if (percent >= 20) return 'Plenty to argue about at the interval.'
  return 'Different screens entirely. Go anyway.'
}
