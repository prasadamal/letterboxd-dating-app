// Film personality: a shareable identity built from what someone liked, compared with the average film fan.
//
// A signal is anything a taste can lean towards: a genre, an era, art-house or underseen films, one cinema, one
// franchise, one director, one star. For each signal we compare
//   share      the fraction of someone's liked films that match it
//   baseline   the fraction of the average fan's liked films that do. People have mostly seen the famous films, so
//              each catalog film counts for how likely a fan is to have seen and liked it: Christopher Nolan made
//              1% of the catalog but 2% of what people like, and hidden gems are 32% of it but only 11% of likes.
// and three things decide:
//   how sure   could the average fan have answered like this by luck? Three thrillers out of eight could be; three
//              Nolan films couldn't. Nothing is claimed without enough evidence.
//   how much   share × log(share / baseline): both how big a part of their taste it is and how unusual.
//   dislikes   passing on half of the horror films you saw makes you less of a horror fan than liking them all.
// The best signal names the personality. When two genres are about equally strong the name is for the pair
// ("Rom-Com Regular", "Mind-Bender"). When nothing stands out, the name says how someone watches instead
// ("Popcorn Optimist", "Festival Pass Holder", "Genre Hopper").
//
// The words are in personalityNames.js. How often the names are true: node server/scripts/evaluatePersonality.js

import { coreCatalog } from '../movieCatalog.js'
import { INDIAN_LANGUAGES, canonicalGenres } from './genres.js'
import { enrichFilm, filmDetails, languageGroup } from './films/filmFeatures.js'
import { lovePrior, seenPrior } from './films/filmStats.js'
import { ARCHETYPES, SCENE_GENRES, focusWords, pairOf, starCalled } from './personalityNames.js'

export { ARCHETYPES }

export const MIN_RATED = 8 // likes + dislikes, the four sign-up picks included, before a personality is revealed
const FILM_BUFF = 100
const MIN_FILMS = 3 // liked films behind any claim
const SMOOTHING = 1 // one film's worth of doubt in every comparison, so eight answers don't look like certainty
const PICK_WEIGHT = 3 // each of the two films they love most, or can't stand, counts as this many answers
const BASELINE_FLOOR = 0.015
const SURE = 2.5 // evidence needed for a name, in standard deviations
const STYLE_EXTRA = 0.5 // an era or a kind of film (long, old, debated) needs more: they say less about someone than a genre
const LIKELY = 1.3 // ... and for the second half of a pair, next to a strong first
const MIN_LIFT = 1.5
const TRAIT_LIFT = 1.3
const TRAIT_SHARE = 0.2
const MILD = 1.7 // ... and for each half of a pair when neither would be enough on its own
const PAIR_BALANCE = 0.5 // the second genre must be at least this strong next to the first
const MIN_SHARE = { signal: 0.25, language: 0.45, scene: 0.5, region: 0.5, family: 0.25, director: 0.25, star: 0.3, world: 0.4 }

const has = (film, ...genres) => genres.some((g) => film.genreSet.has(g))
const SUPERHEROES = new Set(['Marvel', 'DC', 'Spider-Verse'])

// The genre signals, each with the wider one it belongs to: a pair is named for the wider ones.
const GENRES = {
  romantic: { test: (f) => has(f, 'Romance') },
  thrill: { test: (f) => has(f, 'Thriller', 'Crime', 'Mystery') },
  crime: { test: (f) => has(f, 'Crime'), partOf: 'thrill' },
  horror: { test: (f) => has(f, 'Horror') },
  scifi: { test: (f) => has(f, 'Sci-Fi') },
  fantasy: { test: (f) => has(f, 'Fantasy') },
  animation: { test: (f) => has(f, 'Animation') },
  anime: { test: (f) => has(f, 'Animation') && f.language === 'Japanese', partOf: 'animation' },
  feelgood: { test: (f) => has(f, 'Comedy', 'Musical', 'Family') },
  musical: { test: (f) => has(f, 'Musical'), partOf: 'feelgood' },
  action: { test: (f) => has(f, 'Action', 'Adventure', 'War', 'Western') },
  war: { test: (f) => has(f, 'War'), partOf: 'action' },
  western: { test: (f) => has(f, 'Western'), partOf: 'action' },
  drama: { test: (f) => has(f, 'Drama') },
  docs: { test: (f) => has(f, 'Documentary') }
}
const STYLES = {
  hero: (f) => SUPERHEROES.has(f.family),
  mass: (f) => f.group === 'South Asia' && has(f, 'Action'),
  slowburn: (f) => f.arthouse,
  epic: (f) => f.runtime >= 165,
  debate: (f) => f.divisive,
  canon: (f) => f.tags.includes('canon') || (Number.isFinite(f.year) && f.year < 1975),
  gems: (f) => f.tags.includes('underseen') || (Number.isFinite(f.popularity) && f.popularity <= 45),
  golden: (f) => f.year < 1965,
  eighties: (f) => f.decade === 1980,
  nineties: (f) => f.decade === 1990,
  noughties: (f) => f.decade === 2000,
  fresh20s: (f) => f.decade >= 2020
}
const SIGNALS = Object.entries({ ...Object.fromEntries(Object.entries(GENRES).map(([key, g]) => [key, g.test])), ...STYLES })

// What each film is "about" for the signals that carry a name of their own.
const FOCUS_KINDS = {
  language: (f) => (f.language !== 'English' ? [f.language] : []),
  scene: (f) => (f.language !== 'English' ? [...f.genreSet].filter((g) => SCENE_GENRES[g]).map((g) => `${f.language}|${g}`) : []),
  family: (f) => (f.family ? [f.family] : []),
  director: (f) => (f.director ? [f.director] : []),
  star: (f) => f.stars
}
const isWorld = (f) => f.language !== 'English'
const inRegion = (region) => (f) => (region === 'India' ? INDIAN_LANGUAGES.has(f.language) : f.group === region)

/** A catalog row with everything the signals read. */
export function prepare(film) {
  const rich = film.title ? enrichFilm(film) : null
  const year = Number(film.year)
  const language = film.origin_language || 'English'
  return {
    ...film,
    language,
    group: languageGroup(language),
    family: rich?.family || null,
    director: rich?.director || null,
    stars: rich?.stars || [],
    arthouse: Boolean(rich?.arthouse),
    divisive: Boolean(rich?.divisive),
    runtime: film.title ? filmDetails(film).runtime || 0 : 0,
    genreSet: new Set(canonicalGenres(film.genres)),
    tags: film.tags || [],
    year,
    decade: Math.floor(year / 10) * 10,
    popularity: Number(film.popularity)
  }
}

// How much a film counts in the average fan's likes: the chance they have seen it and liked it.
const likesOf = (film) => seenPrior(film.popularity) * lovePrior(film)
// ... and in the films they think of by themselves, where the famous ones come up more often still.
const chosenOf = (film) => likesOf(film) ** 2

let averageFan = null
function defaults() {
  if (averageFan) return averageFan
  const films = coreCatalog.map(prepare)
  const total = films.reduce((sum, f) => sum + chosenOf(f), 0)
  const shareOf = (test) => films.reduce((sum, f) => sum + (test(f) ? chosenOf(f) : 0), 0) / total
  const focus = Object.fromEntries(Object.keys(FOCUS_KINDS).map((kind) => [kind, new Map()]))
  for (const film of films) {
    for (const [kind, of] of Object.entries(FOCUS_KINDS)) {
      for (const value of of(film)) focus[kind].set(value, (focus[kind].get(value) || 0) + chosenOf(film) / total)
    }
  }
  const regions = [...new Set(films.map((f) => f.group)), 'India'].filter((g) => g !== 'English')
  averageFan = {
    signals: Object.fromEntries(SIGNALS.map(([key, test]) => [key, shareOf(test)])),
    focus: { ...focus, region: new Map(regions.map((r) => [r, shareOf(inRegion(r))])) },
    world: shareOf(isWorld),
    shareOf,
    decades: new Map([...new Set(films.map((f) => f.decade))].map((d) => [d, shareOf((f) => f.decade === d)]))
  }
  return averageFan
}

// What someone's answers say, next to what the average fan's would. Two kinds of answer are compared differently:
//  - Films we showed them (the daily ten): everybody gets some thrillers, a classic and a film people argue about, so
//    the comparison is how the average fan would have answered these very films, "not seen" included.
//  - Films they looked up themselves, and the two they love most (PICK_WEIGHT likes each): nobody asked about those,
//    so the comparison is the average fan's likes over the whole catalog.
function readAnswers(films, picks) {
  const loved = new Map((picks.loved || []).map((f) => [f.id, f]))
  const hated = new Map((picks.hated || []).map((f) => [f.id, f]))
  const rated = films.filter((f) => !loved.has(f.id) && !hated.has(f.id))
  const onceMore = (id) => films.find((f) => f.id === id && f.shown)
  const liked = [...rated.filter((f) => f.rating === 'love'), ...[...loved.values()].map((f) => ({ ...prepare(f), pick: true, shown: Boolean(onceMore(f.id)) }))]
  const passed = [...rated.filter((f) => f.rating === 'hate'), ...[...hated.values()].map((f) => ({ ...prepare(f), pick: true }))]
  const shown = films.filter((f) => f.shown)
  const shownLiked = liked.filter((f) => f.shown).length
  const usual = shown.reduce((sum, f) => sum + likesOf(f), 0)
  const total = liked.reduce((sum, f) => sum + weightOf(f), 0)
  return {
    liked,
    passed,
    shown,
    total,
    /** How much of `total` the average fan would have given to films like these. */
    expected(test, averageShare) {
      const ofShown = usual ? (shownLiked * shown.reduce((sum, f) => sum + (test(f) ? likesOf(f) : 0), 0)) / usual : 0
      return Math.max(ofShown + (total - shownLiked) * (averageShare || 0), total * BASELINE_FLOOR)
    }
  }
}
const weightOf = (film) => (film.pick ? PICK_WEIGHT : 1)
const weigh = (films) => films.reduce((sum, f) => sum + weightOf(f), 0)

// How strongly one signal speaks for these answers, or null without enough films behind it.
function read(answers, test, averageShare) {
  const { liked, passed, total } = answers
  const films = liked.filter(test)
  if (films.length < Math.min(MIN_FILMS, liked.length) && films.filter((f) => f.pick).length < 2) return null
  const got = weigh(films)
  const expected = Math.min(answers.expected(test, averageShare), total * 0.95)
  const lift = (got + SMOOTHING) / (expected + SMOOTHING)
  // Likelihood ratio against the average fan, as standard deviations.
  const sure = got > expected ? Math.sqrt(2 * (got * Math.log(got / expected) - (got - expected))) : 0
  // How well these films do with them, next to everything else they answered.
  const usual = (total + 1) / (total + weigh(passed) + 2)
  const favour = Math.min(1.15, (got + 3 * usual) / (got + weigh(passed.filter(test)) + 3) / usual)
  const share = got / total
  return { films, share, lift, sure, favour, score: share * Math.log(Math.max(lift, 1)) * favour }
}

function allSignals(answers, baselines) {
  const { liked } = answers
  const average = defaults()
  const out = []
  const add = (signal, test, baseline, minShare) => {
    const strength = read(answers, test, baseline)
    if (strength) out.push({ ...signal, test, ...strength, minShare })
  }
  for (const [key, test] of SIGNALS) add({ key }, test, baselines?.[key] ?? average.signals[key], MIN_SHARE.signal)

  for (const [kind, of] of Object.entries(FOCUS_KINDS)) {
    const counts = new Map()
    for (const film of liked) for (const value of of(film)) counts.set(value, (counts.get(value) || 0) + 1)
    for (const [value, n] of counts) {
      if (n >= 2) add({ key: kind, value }, (f) => of(f).includes(value), average.focus[kind].get(value), MIN_SHARE[kind])
    }
  }

  // Several cinemas, none of them most of it: one part of the world, or the whole of it.
  const spread = (films, of) => {
    const counts = new Map()
    for (const f of films) counts.set(of(f), (counts.get(of(f)) || 0) + 1)
    return { size: counts.size, biggest: Math.max(0, ...counts.values()) / (films.length || 1) }
  }
  const foreign = liked.filter(isWorld)
  const regions = [...new Set(foreign.map((f) => f.group))].filter((g) => average.focus.region.has(g))
  for (const group of regions) {
    const films = foreign.filter((f) => f.group === group)
    const { size, biggest } = spread(films, (f) => f.language)
    if (size < 3 && !(size === 2 && biggest <= 0.5 && films.length >= 6)) continue
    if (biggest > 0.6) continue
    const region = group === 'South Asia' && films.every((f) => INDIAN_LANGUAGES.has(f.language)) ? 'India' : group
    add({ key: 'region', value: region }, inRegion(region), average.focus.region.get(region), MIN_SHARE.region)
  }
  if (spread(foreign, (f) => f.language).size >= 3 && spread(foreign, (f) => f.language).biggest <= 0.5 && spread(foreign, (f) => f.group).biggest <= 0.7) {
    add({ key: 'world' }, isWorld, average.world, MIN_SHARE.world)
  }
  return out.sort((a, b) => b.score - a.score)
}

const isGenre = (signal) => signal.key in GENRES
const wider = (key) => GENRES[key]?.partOf || key
// Does a second signal say something new? Someone who loves romantic dramas likes many dramas, but that's the romance:
// only the films the first signal doesn't cover count, and there must be more of these than the average fan would like.
function addsTo(answers, { key, test }, told, baselines) {
  const rest = answers.liked.filter((f) => !told(f))
  const films = rest.filter(test)
  if (films.length < 2) return false
  const { shareOf } = defaults()
  const both = (f) => !told(f) && test(f)
  const others = (f) => !told(f)
  const share = baselines?.[key] ?? answers.expected(both, shareOf(both)) / answers.expected(others, shareOf(others))
  const expected = weigh(rest) * share
  return (weigh(films) + SMOOTHING) / (expected + SMOOTHING) >= TRAIT_LIFT
}

// Nothing stands out: a name for how they watch. Each of these is simply so, rarest first.
function mixedTaste({ liked, passed, shown }) {
  const answered = liked.length + passed.length
  const likeRate = liked.length / answered
  const seen = shown.length >= 20 ? shown.filter((f) => f.rating !== 'skip').length / shown.length : 0.5
  const part = (test) => liked.filter(test).length / liked.length
  const different = (of) => new Set(liked.map(of).filter(Boolean)).size
  if (answered >= 12 && likeRate <= 0.4) return 'tough'
  if (seen >= 0.85) return 'seenAll'
  if (answered >= 12 && likeRate >= 0.9) return 'optimist'
  if (seen <= 0.35) return 'freshEyes'
  if (answered >= 12 && likeRate <= 0.6) return 'strict'
  if (liked.length >= 8 && different((f) => f.decade) >= 5 && part((f) => f.year < 1980) >= 0.2) return 'timeTraveller'
  if (part((f) => f.tags.includes('crowd') || f.popularity >= 80) >= 0.6) return 'crowd'
  if (liked.length >= 8 && different((f) => f.language) >= 5 && part(isWorld) >= 0.55) return 'festival'
  return 'eclectic'
}

/** Things about someone's answers that are simply so, the most telling first: [{ key, trait }]. */
function habits({ liked, passed, shown }) {
  const likeRate = liked.length / (liked.length + passed.length)
  const different = (of) => new Set(liked.map(of).filter(Boolean)).size
  const languages = different((f) => f.language)
  const decades = different((f) => f.decade)
  return [
    likeRate <= 0.4 && { key: 'tough', trait: 'Tough critic 🧐' },
    likeRate >= 0.8 && { key: 'optimist', trait: 'Easy to please 🍿' },
    shown.length >= 20 && shown.filter((f) => f.rating !== 'skip').length / shown.length >= 0.85 && { key: 'seenAll', trait: 'Has seen it all 👀' },
    languages >= 4 && { key: 'festival', trait: `Films in ${languages} languages 🌍` },
    decades >= 5 && { key: 'timeTraveller', trait: `${decades} decades of films ⏳` }
  ].filter(Boolean)
}

function archetype(key, extra = {}) {
  const { trait, pair, ...words } = ARCHETYPES[key]
  return { key, ...words, ...extra }
}

const DAY_MS = 86_400_000

/**
 * Was this film one of the daily ten when it was answered (`sets`: Map<'YYYY-MM-DD', Set<film id>>)? The day before
 * counts too: a day finished just after the films changed.
 */
export function answeredFromDailyTen(sets, filmId, ratedAt) {
  const time = Date.parse(ratedAt)
  if (!Number.isFinite(time)) return false
  const on = (ms) => Boolean(sets.get(new Date(ms).toISOString().slice(0, 10))?.has(filmId))
  return on(time) || on(time - DAY_MS)
}

/**
 * The film personality of someone with these answers.
 *   rated   [{ rating: 'love' | 'hate' | 'meh' | 'skip', shown, title, genres, origin_language, year, popularity, tags }],
 *           `shown` true for a film from the daily ten
 *   picks   the films they love most and can't stand: { loved: [film], hated: [film] }
 */
export const filmPersonality = (rated, options) => readPersonality(rated, options).personality

/** The personality, and `chips`: what each of its trait chips about films claims, as { key, value }. */
export function readPersonality(rated, { picks = {}, baselines } = {}) {
  const films = (rated || []).filter(Boolean).map(prepare)
  const answers = readAnswers(films, picks)
  const { liked, passed } = answers
  const count = liked.length + passed.length
  if (count < MIN_RATED || !liked.length) {
    return { personality: archetype('fresh', { ready: false, traits: [], progress: { rated: count, needed: MIN_RATED } }), chips: [] }
  }

  const signals = allSignals(answers, baselines)
  // The more films, the smaller the part of them that can be told from chance: 25% of ten likes, 12% of fifty.
  const enough = Math.min(1, Math.max(0.4, Math.sqrt(12 / answers.total)))
  const convincing = (s) => s.lift >= MIN_LIFT && s.sure >= (s.key in STYLES ? SURE + STYLE_EXTRA : SURE) && s.favour >= 0.8
  const holds = (s) => s.share >= s.minShare * enough && convincing(s)
  const hints = (s) => s.share >= TRAIT_SHARE * enough && s.lift >= TRAIT_LIFT && s.sure >= LIKELY && s.favour >= 0.8

  const primary = signals.find(holds) || null
  // Two genres at once: next to a strong one, or two that both show without either being enough on its own.
  const genres = signals.filter((s) => isGenre(s) && hints(s))
  const first = primary ? (isGenre(primary) ? primary : null) : genres.find((s) => s.sure >= MILD) || null
  const second = first && genres.find((s) => wider(s.key) !== wider(first.key) && s.score >= PAIR_BALANCE * first.score && (primary || s.sure >= MILD) && addsTo(answers, s, first.test, baselines))
  const pair = second ? pairOf(wider(first.key), wider(second.key)) : null
  // What the name, and each chip after it, already says.
  const said = pair ? [first.test, second.test] : primary ? [primary.test] : []
  const told = (f) => said.some((test) => test(f))

  const key = pair || primary?.key || mixedTaste(answers)

  // Trait chips: what else they are into, held to the same evidence as a name, then things about their answers that are
  // simply so. A few more fit once there are more films behind them.
  const traits = []
  const chips = []
  const more = answers.total >= 25
  for (const s of signals) {
    if (chips.length >= (more ? 2 : 1)) break
    if (s === primary || (pair && (s === first || s === second)) || !convincing(s) || !addsTo(answers, s, told, baselines)) continue
    chips.push({ key: s.key, focus: s.value })
    traits.push(s.value ? focusWords(s.key, s.value).trait : ARCHETYPES[s.key].trait)
    said.push(s.test)
  }
  traits.push(...habits(answers).filter((h) => h.key !== key).map((h) => h.trait))
  traits.splice(count >= FILM_BUFF ? 3 : more ? 4 : 3)
  if (count >= FILM_BUFF) traits.push('Film buff 🎓')

  if (!pair && primary?.value) {
    const { trait, ...words } = focusWords(primary.key, primary.value)
    return { personality: archetype(key, { ready: true, traits, ...words, focus: primary.value }), chips }
  }
  return { personality: archetype(key, { ready: true, traits }), chips }
}

/**
 * Favourites for the You page: { decade, star, director, gem }, each a short text or null when nothing leads.
 * A favourite is what they like more than the average fan would, of what they have liked at least twice (a decade:
 * three times). The gem is the least-known film they like.
 */
export function filmFavourites(rated, { picks = {} } = {}) {
  const answers = readAnswers((rated || []).filter(Boolean).map(prepare), picks)
  const { liked } = answers
  const average = defaults()
  const leading = (of, shareOf, least) => {
    const values = new Map()
    for (const film of liked) for (const value of of(film)) values.set(value, (values.get(value) || 0) + 1)
    const best = [...values]
      .filter(([, n]) => n >= least)
      .map(([value, n]) => {
        const test = (f) => of(f).includes(value)
        const got = weigh(liked.filter(test))
        const lift = (got + SMOOTHING) / (answers.expected(test, shareOf(value)) + SMOOTHING)
        return { value, n, score: got * Math.log(Math.max(lift, 1.01)) }
      })
      .sort((a, b) => b.score - a.score || b.n - a.n)
    return best[0]?.value ?? null
  }
  const decade = leading((f) => (f.decade ? [f.decade] : []), (d) => average.decades.get(d), 3)
  const director = leading((f) => (f.director ? [f.director] : []), (d) => average.focus.director.get(d), 2)
  const star = leading((f) => f.stars, (v) => average.focus.star.get(v), 2)
  const known = liked.filter((f) => f.title && Number.isFinite(f.popularity)).sort((a, b) => a.popularity - b.popularity)
  return { decade: decade ? `The ${decade}s` : null, star: star ? starCalled(star) : null, director: director || null, gem: known[0]?.title || null }
}

/** What a personality says about someone: [[name, test for a prepared film]]. Empty when it is about a mixed taste. */
export function describes(personality) {
  const { key, focus } = personality
  if (ARCHETYPES[key]?.pair) return ARCHETYPES[key].pair.map((k) => [k, GENRES[k].test])
  if (key === 'region') return [[`region:${focus}`, inRegion(focus)]]
  if (key === 'world') return [['world', isWorld]]
  if (focus) return [[`${key}:${focus}`, (f) => FOCUS_KINDS[key](f).includes(focus)]]
  const signal = SIGNALS.find(([k]) => k === key)
  return signal ? [signal] : []
}

/** Which personality it is, exactly: a Nolan and a Tarantino Devotee are both 'director', but not the same. */
const personalityId = ({ key, focus }) => (focus ? `${key}:${focus}` : key)

// Compact form for profile cards in lists. The app shows "Same film personality!" when two keys are equal.
export function personalityBadge(personality) {
  if (!personality?.ready) return null
  return { key: personalityId(personality), name: personality.name, emoji: personality.emoji, colors: personality.colors }
}
