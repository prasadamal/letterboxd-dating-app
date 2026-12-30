// Version 1 (until December 2026), kept only so evaluatePersonality.js can compare against it.
// Film personality: a shareable identity built from what someone liked, compared with the catalog as a whole.
//
// Each signal (romance, thrillers, world cinema, hidden gems…) gets a score of share² / baseline, where
// share = the fraction of your liked films that match it and baseline = the fraction of the catalog that does.
// That rewards both how much of your taste it is and how unusual that is: liking a lot of romance (7% of the
// catalog) says more than liking a lot of drama (30%). The best signal with at least MIN_SHARE of your likes and
// MIN_LIFT times its catalog share wins; nothing → Genre Hopper.
//
// Focus signals sit beside the genres, so every kind of fan gets a true name: one cinema ("Malayalam
// Cinema Loyalist", "Korean Cinema Loyalist"), one franchise ("Marvel Faithful"), one director ("Nolan
// Devotee") or one star ("Rajinikanth Fan Club"). They need at least MIN_FOCUS_FILMS liked films and are
// scored the same way, against that cinema's, franchise's, director's or star's share of the catalog.
// No cinema is the home one: Hindi, Korean and French films are all "a cinema".

import { coreCatalog } from '../../movieCatalog.js'
import { canonicalGenres } from '../../lib/genres.js'
import { enrichFilm } from '../../lib/films/filmFeatures.js'

export const MIN_RATED = 8 // likes + dislikes before a personality is revealed
const MIN_SHARE = 0.3
const MIN_LIFT = 1.5
const SECONDARY_SHARE = 0.25
const SECONDARY_LIFT = 1.3
const MIN_FOCUS_FILMS = 3
const FOCUS_MIN_SHARE = { language: 0.5, family: 0.3, director: 0.25, star: 0.3 }
const WORLD_BASELINE = 0.36 // world cinema: liked films in at least three languages other than English

export const ARCHETYPES = {
  fresh: { name: 'Fresh Reel', emoji: '🎞️', tagline: 'Swipe a few more films to reveal your film personality.', colors: ['#3A3A48', '#6E6E86'] },
  romantic: { name: 'Hopeless Romantic', emoji: '💘', tagline: 'Here for the yearning, the rain and the airport sprint.', colors: ['#FF4F9A', '#FF9A6B'] },
  thrill: { name: 'Midnight Thrill-Seeker', emoji: '🔪', tagline: 'Twists, tension and a body count. Lights off, obviously.', colors: ['#1F2A44', '#E63946'] },
  horror: { name: 'Fright Night Regular', emoji: '👻', tagline: 'If nobody screamed, was it even a movie night?', colors: ['#2A0A0A', '#C1121F'] },
  scifi: { name: 'Sci-Fi Dreamer', emoji: '🚀', tagline: 'Space, time and other worlds. Reality is overrated.', colors: ['#0F2A4A', '#4BE1FF'] },
  animation: { name: 'Animation Devotee', emoji: '✨', tagline: 'Hand-drawn or pixel-perfect, animation is cinema.', colors: ['#06D6A0', '#B8F03A'] },
  feelgood: { name: 'Feel-Good Fanatic', emoji: '🌈', tagline: 'Comfort films, happy endings and songs you hum for days.', colors: ['#FFB627', '#FF6B3D'] },
  action: { name: 'Blockbuster Believer', emoji: '💥', tagline: 'Big screen, big sound, bigger popcorn.', colors: ['#FF5A1F', '#7B2CBF'] },
  drama: { name: 'Drama Devotee', emoji: '🎭', tagline: 'Big feelings, bigger performances. Tissues within reach.', colors: ['#2B2D7C', '#8F6BFF'] },
  docs: { name: 'Truth Seeker', emoji: '🎥', tagline: 'Real stories hit harder than anything a writers’ room could invent.', colors: ['#3D405B', '#81B29A'] },
  world: { name: 'World Cinema Nomad', emoji: '🌏', tagline: 'Subtitles are a feature, not a bug.', colors: ['#0B6E4F', '#3DB2FF'] },
  language: { name: 'Cinema Loyalist', emoji: '🎟️', tagline: 'You know one cinema inside out, its stars, its classics and its new releases.', colors: ['#FF8A3D', '#B5179E'] },
  family: { name: 'Franchise Faithful', emoji: '🦸', tagline: 'One universe, every chapter, opening weekend.', colors: ['#C1121F', '#1D3557'] },
  director: { name: 'Auteur Devotee', emoji: '🎬', tagline: 'You follow a director, not a genre.', colors: ['#14213D', '#FCA311'] },
  star: { name: 'Star Follower', emoji: '⭐', tagline: 'If they’re in it, you’re watching it. First day, first show.', colors: ['#F72585', '#FFB627'] },
  canon: { name: 'Canon Keeper', emoji: '🏛️', tagline: 'The classics are classics for a reason, and you did the homework.', colors: ['#7F4F24', '#E9C46A'] },
  gems: { name: 'Hidden Gem Hunter', emoji: '💎', tagline: 'You were into it before it was cool. Probably still are.', colors: ['#3A0CA3', '#4CC9F0'] },
  eclectic: { name: 'Genre Hopper', emoji: '🎲', tagline: 'Horror on Monday, rom-com on Tuesday. No notes.', colors: ['#8F6BFF', '#FF4F9A'] }
}

// Short labels for a second strong signal, shown as trait chips.
const TRAIT_LABELS = {
  romantic: 'Romance at heart 💘',
  thrill: 'Thriller fan 🔪',
  horror: 'Horror fan 👻',
  scifi: 'Sci-fi head 🚀',
  animation: 'Animation lover ✨',
  feelgood: 'Comfort watcher 🌈',
  action: 'Action fan 💥',
  drama: 'Drama lover 🎭',
  docs: 'Doc nerd 🎥',
  world: 'Subtitles on 🌏',
  canon: 'Classic soul 📼',
  gems: 'Niche taste 💎'
}

const has = (film, genre) => film.genreSet.has(genre)

export const SIGNALS = [
  ['romantic', (f) => has(f, 'Romance')],
  ['thrill', (f) => has(f, 'Thriller') || has(f, 'Crime') || has(f, 'Mystery')],
  ['horror', (f) => has(f, 'Horror')],
  ['scifi', (f) => has(f, 'Sci-Fi') || has(f, 'Fantasy')],
  ['animation', (f) => has(f, 'Animation')],
  ['feelgood', (f) => has(f, 'Comedy') || has(f, 'Musical') || has(f, 'Family')],
  ['action', (f) => has(f, 'Action') || has(f, 'Adventure') || has(f, 'War') || has(f, 'Western')],
  ['drama', (f) => has(f, 'Drama')],
  ['docs', (f) => has(f, 'Documentary')],
  ['canon', (f) => f.tags.includes('canon') || (Number.isFinite(f.year) && f.year < 1975)],
  ['gems', (f) => f.tags.includes('underseen') || (Number.isFinite(f.popularity) && f.popularity <= 45)]
]

export function prepare(film) {
  const rich = film.title ? enrichFilm(film) : null
  return {
    ...film,
    language: film.origin_language || 'English',
    family: rich?.family || null,
    director: rich?.director || null,
    stars: rich?.stars || [],
    genreSet: new Set(canonicalGenres(film.genres)),
    tags: film.tags || [],
    year: Number(film.year),
    popularity: Number(film.popularity)
  }
}

function shares(films) {
  const out = {}
  for (const [key, test] of SIGNALS) out[key] = films.length ? films.filter(test).length / films.length : 0
  return out
}

let catalogBaselines = null
export function baselinesFrom(films) {
  const raw = shares(films.map(prepare))
  // A floor keeps a signal the catalog barely has (e.g. documentaries) from exploding the score.
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Math.max(value, 0.03)]))
}

function defaultBaselines() {
  catalogBaselines ??= baselinesFrom(coreCatalog)
  return catalogBaselines
}

// What each film is "about" for focus signals: its cinema (non-English), franchise, director and stars.
const FOCUS_KINDS = {
  language: (f) => (f.language && f.language !== 'English' ? [f.language] : []),
  family: (f) => (f.family ? [f.family] : []),
  director: (f) => (f.director ? [f.director] : []),
  star: (f) => f.stars || []
}

function focusCounts(films) {
  const counts = { language: new Map(), family: new Map(), director: new Map(), star: new Map() }
  for (const film of films) {
    for (const [kind, of] of Object.entries(FOCUS_KINDS)) {
      for (const value of of(film)) counts[kind].set(value, (counts[kind].get(value) || 0) + 1)
    }
  }
  return counts
}

let catalogFocus = null
function defaultFocusBaselines() {
  if (!catalogFocus) {
    const films = coreCatalog.map(prepare)
    const counts = focusCounts(films)
    catalogFocus = Object.fromEntries(Object.entries(counts).map(([kind, map]) => [kind, new Map([...map].map(([v, n]) => [v, n / films.length]))]))
  }
  return catalogFocus
}

const surname = (name) => String(name).replace(/^(Joel & Ethan) /, '').split(' ').filter(Boolean).pop()

// The name each focus gets: "Korean Cinema Loyalist", "Marvel Faithful", "Nolan Devotee", "Vijay Fan Club".
function focusName(kind, value) {
  if (kind === 'language') return { name: `${value} Cinema Loyalist`, trait: `${value} cinema 🎟️` }
  if (kind === 'family') return { name: `${value.replace(/^The /, '')} Faithful`, trait: `${value.replace(/^The /, '')} fan 🦸` }
  if (kind === 'director') return { name: `${surname(value)} Devotee`, trait: `${surname(value)} fan 🎬` }
  return { name: `${value} Fan Club`, trait: `${value} fan ⭐` }
}

// Focus signals and world cinema for these liked films, in the same shape as the genre signals.
function focusSignals(liked, focusBaselines) {
  const out = []
  const counts = focusCounts(liked)
  for (const [kind, map] of Object.entries(counts)) {
    for (const [value, n] of map) {
      if (n < MIN_FOCUS_FILMS) continue
      const share = n / liked.length
      const baseline = Math.max(focusBaselines[kind]?.get(value) || 0, 0.03)
      if (share < FOCUS_MIN_SHARE[kind]) continue
      out.push({ key: kind, value, share, lift: share / baseline, score: share ** 2 / baseline })
    }
  }
  // World cinema: subtitles across at least three languages, none of them most of it.
  const foreign = liked.filter((f) => f.language !== 'English')
  const languages = new Map()
  for (const f of foreign) languages.set(f.language, (languages.get(f.language) || 0) + 1)
  const biggest = Math.max(0, ...languages.values())
  if (languages.size >= 3 && biggest <= 0.5 * foreign.length) {
    const share = foreign.length / liked.length
    out.push({ key: 'world', share, lift: share / WORLD_BASELINE, score: share ** 2 / WORLD_BASELINE })
  }
  return out
}

function archetype(key, extra = {}) {
  return { key, ...ARCHETYPES[key], ...extra }
}

// `rated`: [{ rating: 'love' | 'hate' | 'skip', genres, origin_language, year, popularity, tags }]
export function filmPersonality(rated, { baselines = defaultBaselines(), focusBaselines = defaultFocusBaselines() } = {}) {
  const films = (rated || []).filter((f) => f && (f.rating === 'love' || f.rating === 'hate')).map(prepare)
  const liked = films.filter((f) => f.rating === 'love')
  if (films.length < MIN_RATED || !liked.length) {
    return archetype('fresh', { ready: false, traits: [], progress: { rated: films.length, needed: MIN_RATED } })
  }

  const likedShares = shares(liked)
  const ranked = [
    ...SIGNALS.map(([key]) => {
      const share = likedShares[key]
      return { key, share, lift: share / baselines[key], score: share ** 2 / baselines[key] }
    }),
    ...focusSignals(liked, focusBaselines)
  ]
    .filter((s) => s.share >= SECONDARY_SHARE && s.lift >= SECONDARY_LIFT)
    .sort((a, b) => b.score - a.score)

  const primary = ranked.find((s) => (s.value ? s.share >= FOCUS_MIN_SHARE[s.key] : s.share >= MIN_SHARE) && s.lift >= MIN_LIFT)
  const key = primary ? primary.key : 'eclectic'

  const traits = []
  const likeRate = liked.length / films.length
  if (likeRate >= 0.8) traits.push('Easy to please 🍿')
  else if (likeRate <= 0.4) traits.push('Tough critic 🧐')
  const secondary = ranked.find((s) => s !== primary && !(s.key === key && !s.value))
  if (secondary) traits.push(secondary.value ? focusName(secondary.key, secondary.value).trait : TRAIT_LABELS[secondary.key])
  if (films.length >= 100) traits.push('Film buff 🎓')

  const named = primary?.value ? { name: focusName(primary.key, primary.value).name, focus: primary.value } : {}
  return archetype(key, { ready: true, traits: traits.slice(0, 3), ...named })
}

// Compact form for profile cards in lists.
export function personalityBadge(personality) {
  if (!personality?.ready) return null
  return { key: personality.key, name: personality.name, emoji: personality.emoji, colors: personality.colors }
}
