// Film posters from TMDB (themoviedb.org), the film list Letterboxd uses too: asked before OMDb, and the only one that can be
// asked about a film without an IMDb id, as most announced Indian films are.
//
// The free key is for apps that earn nothing; one that does needs TMDB's written agreement first. Their rules for everybody:
// the app names TMDB in its credits (mobile/app/settings.tsx), and nothing of theirs is kept longer than six months.
import { plainName, soundKey } from './titleMatch.js'

const API = 'https://api.themoviedb.org/3'
const PICTURES = 'https://image.tmdb.org/t/p/w500'
const PICTURE_PATH = /^\/[A-Za-z0-9_-]{5,60}\.(jpg|png)$/
const TIMEOUT_MS = 8000
const MOST_CHOICES = 60
/** Asked again well before the six months are over: phones keep a poster for another month. */
export const TMDB_KEEPS_MS = 140 * 24 * 60 * 60 * 1000

export const isTmdbPicture = (url) => url.protocol === 'https:' && url.hostname === 'image.tmdb.org' && /^\/t\/p\/w500\/[A-Za-z0-9_-]{5,60}\.(jpg|png)$/.test(url.pathname) && !url.search

const fail = (message, status) => Object.assign(new Error(message), { status })
/** In our list, but not a film: a film of that name would be another one. */
const NOT_FILMS = new Set(['The Last Dance|2020'])
/** The same picture in another width; TMDB keeps each in 92, 154, 185, 342, 500 and 780. */
export const tmdbPictureAt = (link, width) => link.replace('/t/p/w500/', `/t/p/w${width}/`)
const pictureOf = (film) => (PICTURE_PATH.test(String(film?.poster_path || '')) ? PICTURES + film.poster_path : null)

// TMDB says "ml", we say "Malayalam". These of its codes have another name here, or several.
const OURS = { zh: /Chinese|Mandarin|Taiwanese/, cn: /Chinese|Cantonese/, tl: /Filipino|Tagalog/, bn: /Bengali|Bangla/, sl: /Sloven/, nb: /Norwegian/ }
const languageNames = new Intl.DisplayNames(['en'], { type: 'language' })
function spokenIn(code, language) {
  if (!language || !/^[a-z]{2}$/.test(String(code || ''))) return true
  return OURS[code] ? OURS[code].test(language) : languageNames.of(code) === language
}

/** The film's names, its title first, each once. */
function namesOf(film) {
  const all = [film.title, ...String(film.search_terms || '').split(' | ')].map((name) => String(name || '').trim())
  return [...new Map(all.filter((name) => plainName(name)).reverse().map((name) => [plainName(name), name])).values()].reverse()
}

// "Raaka" and "Raka", "Padayaatra" and "Padayatra": Indian names are written in English in more ways than one.
const sound = (name) => plainName(name).split(' ').map(soundKey).join('')

/** What stands before a subtitle: "Lokah Chapter 2: Michael", "Lokah Chapter 2 – Michael". */
const SUBTITLE = /\s*:\s+|\s+[-–—]\s+/

/**
 * Of TMDB's answers to a name, the one that is this film, or null. The wrong poster is worse than none, so it has to carry one of
 * the film's names and be in its language and year. Failing that: the year beside it (a film not out yet may have no date
 * there), then the name with a subtitle ("Lokah Chapter 2" is "Lokah Chapter 2: Michael" there), then another spelling of the
 * name in the very same year. Two that fit equally well are none.
 */
export function sameOnTmdb(results, film, thisYear = new Date().getUTCFullYear()) {
  const names = new Set(namesOf(film).map(plainName))
  const apart = (one) => {
    const year = Number(String(one.release_date || '').slice(0, 4))
    return year ? Math.abs(year - film.year) : film.year >= thisYear ? 1 : Infinity
  }
  // One word is too little to go by: "Dragon" is not "Dragon: The Return".
  const fullNames = new Set([...names].filter((name) => name.includes(' ')))
  const sounds = new Set([...names].map(sound).filter(Boolean))
  const called = (one, test) => [one.title, one.original_title].some((name) => name && test(name))
  const fitting = results.filter((one) => spokenIn(one.original_language, film.origin_language) && apart(one) <= 1)
  const named = fitting.filter((one) => called(one, (name) => names.has(plainName(name))))
  const longer = fitting.filter((one) => called(one, (name) => fullNames.has(plainName(name.split(SUBTITLE)[0]))))
  const sounding = fitting.filter((one) => called(one, (name) => sounds.has(sound(name))))
  const best = [named.filter((one) => apart(one) === 0), named, longer, sounding.filter((one) => apart(one) === 0)].find((some) => some.length)
  return best?.length === 1 ? best[0] : null
}

/**
 * `byImdbId(id)` and `byName(film)`: the address of the film's poster, or null when TMDB has none. They throw when it can't be
 * asked. `key` is either of the two TMDB gives out: the short "API Key" or the long "API Read Access Token".
 */
export function createTmdb({ key, fetchImpl = globalThis.fetch }) {
  const token = key.length > 60
  async function ask(path, params) {
    const url = new URL(API + path)
    for (const [name, value] of Object.entries({ ...params, ...(token ? {} : { api_key: key }) })) url.searchParams.set(name, value)
    const res = await fetchImpl(url.toString(), { headers: { accept: 'application/json', ...(token ? { authorization: `Bearer ${key}` } : {}) }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status === 404) return null
    const body = await res.json().catch(() => null)
    // Never the address: it has the key in it.
    if (!res.ok || !body) throw fail(`TMDB lookup failed (${res.status})`, res.status)
    return body
  }
  const find = (imdbId) => ask(`/find/${imdbId}`, { external_source: 'imdb_id' })
  async function called(film) {
    if (NOT_FILMS.has(`${film.title}|${film.year}`)) return null
    // By each of its first names, in its year and then in any: TMDB gives twenty answers, and "Ram" has many more.
    for (const query of namesOf(film).slice(0, 3)) {
      for (const when of [{ primary_release_year: film.year }, {}]) {
        const body = await ask('/search/movie', { query, include_adult: 'false', ...when })
        const same = sameOnTmdb(body?.results || [], film)
        if (same) return same
      }
    }
    return null
  }
  return {
    async byImdbId(imdbId) {
      const body = await find(imdbId)
      return pictureOf(body?.movie_results?.[0] || body?.tv_results?.[0])
    },
    byName: async (film) => pictureOf(await called(film)),
    /**
     * Every poster TMDB has of a film, the ones in its own language first, then those without words, then English, each group
     * as people there voted: { id, posters }, or null when it isn't there. `tmdbId`: that film, whatever ours is called.
     */
    async choices(film, { imdbId = null, tmdbId = null } = {}) {
      const id = tmdbId || (imdbId && (await find(imdbId))?.movie_results?.[0]?.id) || (await called(film))?.id
      const body = id ? await ask(`/movie/${Number(id)}/images`, {}) : null
      if (!body) return null
      const turn = (one) => (one.iso_639_1 && one.iso_639_1 !== 'en' && spokenIn(one.iso_639_1, film.origin_language) ? 0 : !one.iso_639_1 ? 1 : one.iso_639_1 === 'en' ? 2 : 3)
      return {
        id: Number(id),
        posters: (body.posters || [])
          .filter((one) => PICTURE_PATH.test(String(one.file_path || '')))
          .sort((a, b) => turn(a) - turn(b) || (b.vote_average || 0) - (a.vote_average || 0) || (b.vote_count || 0) - (a.vote_count || 0))
          .slice(0, MOST_CHOICES)
          .map((one) => ({ link: PICTURES + one.file_path, language: one.iso_639_1 ? languageNames.of(one.iso_639_1) || null : null, width: Number(one.width) || null, height: Number(one.height) || null }))
      }
    }
  }
}
