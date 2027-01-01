// Finds a film by a title as people type it: "modha rathri", "Moderaatri" and "moda ratiri" are all Modha Rathiri.
// The same rules as the server's search (server/lib/films/titleMatch.js; tests/topTenShared.test.cjs holds the two
// together), for one name per film. One thing more: a short title that sounds the same is offered though the letters are
// far apart ("ashan", Aashaan). Among this year's films that is a good guess; among all films it isn't.

const LATIN = /^[a-z0-9 ]+$/

/** Lower case, no accents, dots and apostrophes gone, other punctuation a space. */
export function plainTitle(text: string) {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase()
    .replace(/[.'’`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
const joined = (text: string) => plainTitle(text).replace(/ /g, '')

/** The same film under the same title, whatever its capitals, spaces and dots. */
export const sameTitle = (a: string, b: string) => joined(a) === joined(b)

/** One spelling for the letters people swap when they write Indian names in English: dh/d, th/t, ee/i, oo/u, o/u, doubled ones. */
function sound(word: string) {
  if (!LATIN.test(word)) return word
  return word
    .replace(/ph/g, 'f')
    .replace(/ck|q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/c(?!h)/g, 'k')
    .replace(/([bcdgjkst])h+/g, '$1')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/a[iy]|e[iy]/g, 'i')
    .replace(/au|ou|oo|o/g, 'u')
    .replace(/[ey]/g, 'i')
    .replace(/(.)\1+/g, '$1')
    .replace(/([aiu])h(?![aiu])/g, '$1')
}

const allowedTypos = (length: number) => (length < 6 ? 0 : length < 9 ? 1 : length < 15 ? 2 : 3)

/** Letters to change, add, drop or swap to turn `typed` into the start of `name`, or Infinity past `max`. */
function off(typed: string, name: string, max: number) {
  const n = Math.min(name.length, typed.length + max)
  let older: number[] | null = null
  let before = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= typed.length; i++) {
    const row = [i]
    for (let j = 1; j <= n; j++) {
      let cost = Math.min(before[j] + 1, row[j - 1] + 1, before[j - 1] + (typed[i - 1] === name[j - 1] ? 0 : 1))
      if (older && j > 1 && typed[i - 1] === name[j - 2] && typed[i - 2] === name[j - 1]) cost = Math.min(cost, older[j - 2] + 1)
      row.push(cost)
    }
    if (Math.min(...row) > max) return Infinity
    older = before
    before = row
  }
  const least = Math.min(...before)
  return least <= max ? least : Infinity
}

/** How well `typed` fits a title: 0 that very title, 1 its start, 2 part of it, 3 another spelling, 5 and up a few letters off; null not at all. */
export function fit(title: string, typed: string): number | null {
  const name = plainTitle(title)
  const wanted = plainTitle(typed)
  if (!wanted || !name) return null
  const [nameJoined, wantedJoined] = [joined(title), joined(typed)]
  if (nameJoined === wantedJoined) return 0
  if (nameJoined.startsWith(wantedJoined)) return 1
  const words = name.split(' ')
  // Part of it: also "cliffbooth", from the start of a word on. Not across words: "ashan" isn't in "Mana Shankara".
  if (name.includes(wanted) || words.some((_, i) => words.slice(i).join('').startsWith(wantedJoined))) return 2
  if (!LATIN.test(wanted) || !LATIN.test(name)) return null
  const key = wanted.split(' ').map(sound).join('')
  if (key.length < 3) return null
  let best: number | null = null
  words.forEach((_, i) => {
    const from = words.slice(i)
    const tail = from.map(sound).join('')
    // Sounding alike alone is only a guess ("saiyaar", "Searchers"): the letters must be near each other too.
    if (tail.startsWith(key) && off(wantedJoined, from.join(''), Math.max(1, Math.floor(wantedJoined.length / 3))) !== Infinity) best = 3
    else if (best !== 3 && tail[0] === key[0]) {
      const letters = off(key, tail, allowedTypos(key.length))
      if (letters !== Infinity) best = Math.min(best ?? Infinity, 5 + letters / 10)
    }
  })
  return best
}

/** The films that fit what was typed, best first. `by` (a star or the director) counts when it holds the typed letters. */
export function findFilms<F extends { title: string; by?: string; fame?: number }>(films: F[], typed: string, most = 4): F[] {
  const wanted = joined(typed)
  if (wanted.length < 2) return []
  return films
    .map((film) => ({ film, fits: fit(film.title, typed) ?? (joined(film.by || '').includes(wanted) ? 4 : null) }))
    .filter((hit): hit is { film: F; fits: number } => hit.fits !== null)
    .sort((a, b) => a.fits - b.fits || (b.film.fame || 0) - (a.film.fame || 0))
    .slice(0, most)
    .map((hit) => hit.film)
}
