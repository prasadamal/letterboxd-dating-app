// Film stamps: bronze, silver and gold for what someone has actually watched. Built only from the films they rated
// as seen (liked, didn't like, so-so), so "not seen" never earns anything, and from their best daily streak.
//
// Every cinema gets the same steps; no language is the home one (the same rule as lib/filmPersonality.js). English
// is left out of the cinema stamps only because nearly everyone would hold its gold on day one.
//
// A stamp: { key, group, name, glyph, tier, count, at, next } where tier is null (locked), 'bronze', 'silver' or
// 'gold', `at` is what the current tier asked for and `next` is { tier, at, left } or null at gold.
import { canonicalGenres } from './genres.js'
import { enrichFilm } from './films/filmFeatures.js'

export const TIERS = ['bronze', 'silver', 'gold']
export const MAX_PINS = 3

const SEEN = new Set(['love', 'hate', 'meh'])

// Steps for each kind of stamp: bronze, silver, gold.
const STEPS = {
  cinema: [10, 25, 50],
  languages: [3, 5, 10],
  director: [3, 5, 10],
  decades: [4, 6, 8],
  classics: [5, 10, 25],
  genres: [6, 10, 14],
  genre: [10, 25, 50],
  gems: [5, 10, 25],
  streak: [7, 30, 100]
}

// A short mark for each cinema's stamp, in its own script where it has one.
const SCRIPT = {
  Malayalam: 'മ', Hindi: 'हि', Tamil: 'த', Telugu: 'తె', Kannada: 'ಕ', Bengali: 'বা', Marathi: 'म', Punjabi: 'ਪੰ',
  Korean: '한', Japanese: '日', Chinese: '中', Cantonese: '粵', Mandarin: '中', Thai: 'ไ', Arabic: 'ع', Persian: 'ف',
  Russian: 'Р', Greek: 'Ω', Hebrew: 'ע', Urdu: 'ا'
}
const GENRE_GLYPH = {
  Horror: '👻', Romance: '💘', Comedy: '😂', Thriller: '🔪', 'Sci-Fi': '🚀', Animation: '✨', Documentary: '🎥',
  Action: '💥', Drama: '🎭', Crime: '🕵️', Fantasy: '🐉', Musical: '🎶', War: '🎖️', Western: '🤠', Mystery: '🔎',
  Family: '🏡', Adventure: '🧭', History: '📜'
}

const surname = (name) => String(name).replace(/^(Joel & Ethan) /, '').split(' ').filter(Boolean).pop()

function tierFor(count, steps) {
  let index = -1
  while (index + 1 < steps.length && count >= steps[index + 1]) index += 1
  const next = steps[index + 1]
  return {
    tier: index >= 0 ? TIERS[index] : null,
    at: index >= 0 ? steps[index] : 0,
    next: next == null ? null : { tier: TIERS[index + 1], at: next, left: next - count }
  }
}

const stamp = (key, group, name, glyph, count, steps) => ({ key, group, name, glyph, count, ...tierFor(count, steps) })

function countBy(list, of) {
  const map = new Map()
  for (const item of list) {
    for (const value of of(item)) if (value) map.set(value, (map.get(value) || 0) + 1)
  }
  return map
}

/** Films rated as seen, once each, with what a stamp needs to know about them. */
function seenFilms(films) {
  const byId = new Map()
  for (const film of films || []) {
    if (!film || !SEEN.has(film.rating) || byId.has(film.id)) continue
    const rich = film.title ? enrichFilm(film) : null
    // Nothing known isn't zero: without a year a film is not from before 1970, without a popularity no hidden gem.
    const popularity = Number(film.popularity ?? NaN)
    byId.set(film.id, {
      language: film.origin_language || 'English',
      director: rich?.director || null,
      year: Number(film.year) || NaN,
      genres: canonicalGenres(film.genres),
      gem: (film.tags || []).includes('underseen') || (Number.isFinite(popularity) && popularity <= 45)
    })
  }
  return [...byId.values()]
}

/**
 * Every stamp someone holds or is on the way to: `films` are their answered films (each with `rating` and the film's
 * catalogue fields), `bestStreak` their best daily streak. Per-cinema, per-director and per-genre stamps appear once
 * they are a few films in, so the book isn't a wall of locks.
 */
export function filmStamps(films, { bestStreak = 0 } = {}) {
  const seen = seenFilms(films)
  const out = []

  const languages = countBy(seen, (f) => [f.language])
  for (const [language, count] of [...languages].sort((a, b) => b[1] - a[1])) {
    if (language === 'English' || count < 3) continue
    out.push(stamp(`cinema:${language}`, 'cinemas', language, SCRIPT[language] || language.slice(0, 2), count, STEPS.cinema))
  }
  const otherLanguages = [...languages.keys()].filter((l) => l !== 'English').length
  out.push(stamp('languages', 'cinemas', 'Subtitles On', '🌏', otherLanguages, STEPS.languages))

  const directors = [...countBy(seen, (f) => [f.director])].sort((a, b) => b[1] - a[1]).filter(([, n]) => n >= 2).slice(0, 6)
  for (const [director, count] of directors) {
    out.push(stamp(`director:${director}`, 'directors', director, surname(director).slice(0, 1).toUpperCase(), count, STEPS.director))
  }

  const decades = new Set(seen.filter((f) => Number.isFinite(f.year)).map((f) => Math.floor(f.year / 10) * 10))
  out.push(stamp('decades', 'eras', 'Time Traveller', '⏳', decades.size, STEPS.decades))
  out.push(stamp('classics', 'eras', 'Pre-1970 Club', '📼', seen.filter((f) => f.year < 1970).length, STEPS.classics))

  const genres = countBy(seen, (f) => f.genres)
  out.push(stamp('genres', 'genres', 'Genre Hopper', '🎲', genres.size, STEPS.genres))
  for (const [genre, count] of [...genres].sort((a, b) => b[1] - a[1])) {
    if (count < 5) continue
    out.push(stamp(`genre:${genre}`, 'genres', genre, GENRE_GLYPH[genre] || '🎬', count, STEPS.genre))
  }
  out.push(stamp('gems', 'genres', 'Hidden Gem Hunter', '💎', seen.filter((f) => f.gem).length, STEPS.gems))

  const streak = Number.isFinite(bestStreak) && bestStreak > 0 ? Math.floor(bestStreak) : 0
  out.push(stamp('streak', 'habits', 'Daily Streak', '🔥', streak, STEPS.streak))
  return out
}

const tierRank = (s) => (s.tier ? TIERS.indexOf(s.tier) + 1 : 0)
// For the best three: a cinema or a director says more about someone than a genre everybody watches.
const GROUP_ORDER = ['cinemas', 'directors', 'eras', 'genres', 'habits']
const groupRank = (s) => GROUP_ORDER.indexOf(s.group)

/** Stamps at most `within` films from their next tier, the closest first. */
export function nearStamps(stamps, { within = 5 } = {}) {
  const near = stamps.filter((s) => s.next && s.next.left > 0 && s.next.left <= within && s.key !== 'streak')
  near.sort((a, b) => a.next.left - b.next.left || b.count - a.count)
  return near
}

/** The stamp closest to its next tier, for "2 more Korean films for Silver"; null if none is within `within`. */
export const closestStamp = (stamps, options) => nearStamps(stamps, options)[0] || null

/**
 * The stamps others see: the ones they pinned, if still held, else their best three. Only held stamps, and only what
 * a visitor needs: name, mark and tier.
 */
export function shownStamps(stamps, pins = []) {
  const held = stamps.filter((s) => s.tier)
  const byKey = new Map(held.map((s) => [s.key, s]))
  const pinned = (Array.isArray(pins) ? pins : []).map((key) => byKey.get(key)).filter(Boolean).slice(0, MAX_PINS)
  const chosen = pinned.length
    ? pinned
    : [...held].sort((a, b) => tierRank(b) - tierRank(a) || groupRank(a) - groupRank(b) || b.count - a.count).slice(0, MAX_PINS)
  return chosen.map(({ key, name, glyph, tier }) => ({ key, name, glyph, tier }))
}

/** Keeps the pins that name held stamps, once each, at most three. */
export function cleanPins(stamps, pins) {
  const held = new Set(stamps.filter((s) => s.tier).map((s) => s.key))
  return [...new Set(Array.isArray(pins) ? pins : [])].filter((key) => typeof key === 'string' && held.has(key)).slice(0, MAX_PINS)
}
