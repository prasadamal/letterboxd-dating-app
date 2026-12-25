// How well what someone typed matches a film's names, tolerant of the ways Indian and foreign titles are
// spelled in English: "thugs of hindustan" finds "Thugs of Hindostan", "munnabhai mbbs" finds
// "Munna Bhai M.B.B.S.", "kumbalngi" finds "Kumbalangi Nights". Pure functions, no database.

/** Best first. Anything up to SOUND is the same words; TYPO is a guess (a letter or two off). */
export const TIER = { EXACT: 0, STARTS: 1, CONTAINS: 2, SOUND: 3, WORDS: 4, TYPO: 5 }

const LATIN = /^[a-z0-9 ]+$/

/**
 * Lower case without accents, so "amelie" finds "Amélie". Only Latin accents are removed: vowel signs in
 * Malayalam, Hindi and other scripts are part of the word.
 */
export function foldName(name) {
  return String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase()
}

/** Lower case, no accents, dots and apostrophes gone ("M.B.B.S." is "mbbs"), other punctuation a space. */
export function plainName(text) {
  return foldName(text)
    .replace(/[.'’`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * One spelling for the letters people swap when they write Indian names in English: bh/b, th/t, dh/d, sh/s,
 * w/v, z/j, ee/i, oo/u, o/u, e/i, doubled letters and a silent h. Other scripts are left as they are.
 */
export function soundKey(word) {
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

const squash = (words) => words.map(soundKey).join('')

/** What the matcher needs to know about a film, worked out once. */
export function indexNames(film) {
  const seen = new Set()
  const names = []
  for (const raw of String(film.search_terms || film.title || '').toLowerCase().split(' | ')) {
    const name = raw.trim()
    if (!name) continue
    const plain = plainName(name)
    if (!plain || seen.has(plain)) {
      if (name && !names.some((n) => n.raw === name)) names.push({ raw: name, plain, words: [], tails: [], letters: [], initials: '' })
      continue
    }
    seen.add(plain)
    const words = plain.split(' ')
    const keys = words.map(soundKey)
    // The name from each of its words on, as one run of letters: what a search is compared with.
    const tails = LATIN.test(plain) ? keys.map((_, i) => keys.slice(i).join('')) : []
    const letters = tails.map((_, i) => words.slice(i).join(''))
    const initials = words.length > 3 ? words.map((w) => w[0]).join('') : ''
    names.push({ raw: name, plain, words: keys, tails, letters, initials })
  }
  return names
}

export function prepareQuery(query) {
  const raw = String(query || '').normalize('NFC').toLowerCase().trim()
  const plain = plainName(raw)
  const words = plain ? plain.split(' ') : []
  return { raw, folded: foldName(raw), plain, latin: LATIN.test(plain), words: words.map(soundKey), key: squash(words), letters: words.join('') }
}

/** How many letters may be off: none in a short word, one in a name, two or three in a long one. */
export function allowedTypos(length) {
  return length < 6 ? 0 : length < 9 ? 1 : length < 15 ? 2 : 3
}

/**
 * Letters to change, add, drop or swap to turn `query` into the start of `name` (someone may still be typing),
 * or Infinity once it is more than `max`.
 */
export function prefixDistance(query, name, max) {
  const n = Math.min(name.length, query.length + max)
  if (query.length - n > max) return Infinity
  let older = null
  let before = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= query.length; i += 1) {
    const row = [i]
    let best = i
    for (let j = 1; j <= n; j += 1) {
      const same = query[i - 1] === name[j - 1]
      let cost = Math.min(before[j] + 1, row[j - 1] + 1, before[j - 1] + (same ? 0 : 1))
      if (older && j > 1 && query[i - 1] === name[j - 2] && query[i - 2] === name[j - 1]) cost = Math.min(cost, older[j - 2] + 1)
      row.push(cost)
      if (cost < best) best = cost
    }
    if (best > max) return Infinity
    older = before
    before = row
  }
  const distance = Math.min(...before)
  return distance <= max ? distance : Infinity
}

/** Sounding alike is not enough: "saiyaar" and "Searchers" do. The letters typed must be near the name's too. */
const closeSpelling = (typed, name) => prefixDistance(typed, name, Math.max(1, Math.floor(typed.length / 3))) !== Infinity

function nameTier(name, q, typos) {
  if (name.raw === q.raw || name.raw === q.folded || (q.plain && name.plain === q.plain)) return TIER.EXACT
  if (name.raw.startsWith(q.raw) || name.raw.startsWith(q.folded) || (q.plain && name.plain.startsWith(q.plain))) return TIER.STARTS
  if (name.raw.includes(q.raw) || name.raw.includes(q.folded) || (q.plain && name.plain.includes(q.plain))) return TIER.CONTAINS
  if (!q.latin || q.key.length < 3 || !name.tails.length) return null
  if (name.tails.some((tail, i) => tail.startsWith(q.key) && closeSpelling(q.letters, name.letters[i]))) return TIER.SOUND
  // Every word typed starts a different word of the name, in any order ("bhai munna").
  if (q.words.length > 1 && q.words.length <= name.words.length) {
    const left = [...name.words]
    const all = q.words.every((word) => {
      const at = left.findIndex((w) => w.startsWith(word))
      if (at === -1) return false
      left.splice(at, 1)
      return true
    })
    if (all) return TIER.WORDS
  }
  // "ddlj", "znmd": people type a long title by its initials.
  if (q.plain.length > 3 && name.initials === q.plain) return TIER.WORDS
  if (!typos) return null
  let best = Infinity
  for (const tail of name.tails) {
    // People get the first letter right; asking for it keeps this quick and the guesses sensible.
    if (tail[0] !== q.key[0]) continue
    best = Math.min(best, prefixDistance(q.key, tail, typos))
  }
  return best === Infinity ? null : TIER.TYPO + best / 10
}

/** The best tier over a film's names (see TIER; a typo's tier grows with the letters off), or null. */
export function matchTier(names, q) {
  if (!q.raw) return null
  const typos = q.latin ? allowedTypos(q.key.length) : 0
  let best = null
  for (const name of names) {
    const tier = nameTier(name, q, typos)
    if (tier !== null && (best === null || tier < best)) best = tier
    if (best === TIER.EXACT) return best
  }
  return best
}
