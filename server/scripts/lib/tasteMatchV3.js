// Frozen copy of the match formula from 3 Dec 2026 (Top Five leads), kept to compare against in
// scripts/evaluateMatching.js. Do not use in the app.
// Connection: how alike two people's film taste is, as a percentage with a measure of how sure we are.
//
// 1. Top Five (leads everything). Each person picks five favourite films, number one first. Favourites
//    in common are the strongest sign two people will click, so each one closes a big part of the gap
//    to 100% (a rare film more than a film everyone loves; the same number one most), and the count sets
//    a floor: 1 in common → at least 75%, 2 → 84%, 3 → 90%, 4 → 94%, 5 → 97% (a little lower when the
//    shared films are ones nearly everybody loves). Favourites by the same director or from the same
//    franchise or studio count partly, so do loving each other's favourites; disliking someone's
//    favourite pulls the match down. The deck also puts people who share favourites first
//    (lib/deckRanking.js).
// 2. Agreement, weighted by surprise. On each film both answered, the weight of agreeing or disagreeing
//    is how unlikely that would be between two random film fans (−ln of its chance), using the
//    community's smoothed odds (lib/films/filmStats.js). Both loving The Godfather barely counts; both
//    disliking it, or both loving a film that splits people, counts a lot. Disagreeing on a film
//    everyone loves counts more than disagreeing on a divisive one.
// 3. Stars. When both logged the film in their diary, the gap between their stars (1–10) shades the
//    agreement: 8 and 9 is close, 8 and 3 is not.
// 4. Exposure. Both having seen a film few people have seen, or both not having seen one most people
//    have, is a small sign of shared taste; one having seen it and the other not is a small sign against.
// 5. Taste profile. Each person's likes, dislikes and Top Five become a profile over genre, language,
//    decade, director, franchise and style. Two people with few films in common still match through it
//    (Ghibli fan ↔ Shinkai fan). It matters less as real shared films pile up.
//
// Channels 2–4 give a Beta posterior that starts at 50% ("strangers"), blended with the profile by how
// much direct evidence there is; the Top Five then lifts (or lowers) that. Result: score (the
// percentage people see), low (a cautious estimate), alpha/beta for the dating deck, which samples from
// that belief to give promising-but-unproven matches a fair chance, and plain-words reasons.
import { featureTokens, enrichFilm } from '../../lib/films/filmFeatures.js'
import { filmOdds } from '../../lib/films/filmStats.js'

const POPULARITY_MOST = 90
const POPULARITY_LEAST = 35
const PRIOR = 1.5 // pseudo-agreements and pseudo-disagreements: 50% until evidence arrives
const BASE = 0.25 // every shared answer counts at least this much
const CAP = 3 // and at most this much
const EXPOSURE = 0.15 // the "haven't seen" channel is weak
const PROFILE_HALF = 6 // direct evidence at which the profile channel has half its say
const MIN_PROFILE_FILMS = 3
const TOP_FAVOURITE_WEIGHT = 1.5 // a Top Five film counts this much in the taste profile (a like counts ~1)

// Top Five. Each value is the share of the remaining gap to 100% that one link closes.
export const TOP_MAX = 5
const CLOSE = {
  shared: 0.4, // a favourite in common (× how rare it is, 0.75–1)
  sameNumberOne: 0.5, // the same number one
  director: 0.15, // favourites by the same director (once per director)
  family: 0.12, // favourites from the same franchise or studio (once per family)
  loved: 0.1, // one loved a film from the other's Top Five
  disliked: 0.12 // one disliked a film from the other's Top Five (pulls the score down instead)
}
// The least a match can show with this many favourites in common (index = how many).
export const SHARED_FLOOR = [0, 0.75, 0.84, 0.9, 0.94, 0.97]

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const surprise = (p) => clamp(BASE - Math.log(clamp(p, 1e-3, 1)), BASE, CAP)
const shortTitle = (title) => String(title).replace(/\s*\(\d{4}\)$/, '')

/** Kept for sorting titles: rarer films first (1.0 … 2.0). */
export function rarityWeight(popularity) {
  if (!Number.isFinite(popularity)) return 1.5
  const clamped = Math.min(POPULARITY_MOST, Math.max(POPULARITY_LEAST, popularity))
  return 1 + (POPULARITY_MOST - clamped) / (POPULARITY_MOST - POPULARITY_LEAST)
}

// How much a shared favourite says: 1 for a film few people love that much, down to 0.75 for one
// nearly everybody does (popularity 90+).
function shareWeight(popularity) {
  if (!Number.isFinite(popularity)) return 0.9
  return 1 - 0.25 * clamp((popularity - 60) / 30, 0, 1)
}

const stateOf = (p, id) => (p.love?.has(id) ? 'love' : p.hate?.has(id) ? 'hate' : p.skip?.has(id) ? 'skip' : null)

function filmInfo(a, b, id) {
  return a.films?.get(id) || b.films?.get(id) || { id, popularity: a.popularity?.get(id) ?? b.popularity?.get(id) }
}

/** A person's Top Five ids, number one first. People from before Top Five only have a favourite. */
export function topOf(person) {
  const ids = Array.isArray(person?.top) && person.top.length ? person.top : person?.favorite != null ? [person.favorite] : []
  return [...new Set(ids)].slice(0, TOP_MAX)
}

// Per-person taste profile over film features; cached on the person object.
const profileCache = new WeakMap()
function profileOf(person, oddsOf) {
  if (profileCache.has(person)) return profileCache.get(person)
  const vector = new Map()
  let films = 0
  const add = (info, weight) => {
    for (const token of featureTokens(info.primaryGenre ? info : enrichFilm(info))) {
      vector.set(token, (vector.get(token) || 0) + weight)
    }
  }
  for (const [set, sign] of [[person.love, 1], [person.hate, -1]]) {
    for (const id of set || []) {
      const info = person.films?.get(id)
      if (!info?.title) continue
      films += 1
      const o = oddsOf(info)
      // A like says more about you when most people didn't like it, and vice versa.
      add(info, sign * (sign > 0 ? 0.5 + (1 - o.pLove) : 0.5 + o.pLove))
    }
  }
  // The Top Five sharpens the profile. It doesn't make one on its own: five films are too few to judge
  // style by (the simulation in scripts/evaluateMatching.js is clearly worse that way).
  for (const id of topOf(person)) {
    const info = person.films?.get(id)
    if (info?.title) add(info, TOP_FAVOURITE_WEIGHT)
  }
  const norm = Math.sqrt([...vector.values()].reduce((s, v) => s + v * v, 0))
  const profile = { vector, norm, films }
  profileCache.set(person, profile)
  return profile
}

const TOKEN_WORDS = (token) => {
  const [kind, value] = [token.slice(0, token.indexOf(':')), token.slice(token.indexOf(':') + 1)]
  if (kind === 'g') return `${value.toLowerCase()} films`
  if (kind === 'l') return value === 'English' ? 'English-language films' : `${value} cinema`
  if (kind === 'd') return `films from the ${value}s`
  if (kind === 'dir') return `${value}'s films`
  if (kind === 'fam') return value
  if (token === 'style:arthouse') return 'art-house films'
  if (token === 'style:blockbuster') return 'blockbusters'
  return null
}

function profileSimilarity(pa, pb) {
  if (pa.films < MIN_PROFILE_FILMS || pb.films < MIN_PROFILE_FILMS || !pa.norm || !pb.norm) return null
  let dot = 0
  const shared = []
  for (const [token, va] of pa.vector) {
    const vb = pb.vector.get(token)
    if (vb == null) continue
    dot += va * vb
    if (va > 0 && vb > 0) shared.push({ token, w: va * vb, kind: 'love' })
    if (va < 0 && vb < 0) shared.push({ token, w: va * vb, kind: 'hate' })
  }
  const cos = dot / (pa.norm * pb.norm)
  const reasons = shared
    .filter((s) => !s.token.startsWith('d:') && !s.token.startsWith('pop:') && !s.token.startsWith('g2:'))
    .sort((x, y) => y.w - x.w)
    .slice(0, 3)
    .map((s) => {
      const words = TOKEN_WORDS(s.token)
      return words ? (s.kind === 'love' ? `You both like ${words}` : `Neither of you likes ${words}`) : null
    })
    .filter(Boolean)
  return { cos: clamp(cos, -1, 1), reasons }
}

// What links two Top Fives: favourites in common, the same director or franchise/studio, and how each
// rated the other's favourites. `a` is the viewer.
function topLinks(a, b, filmOf) {
  const topA = topOf(a)
  const topB = topOf(b)
  const inB = new Set(topB)
  const shared = topA.filter((id) => inB.has(id))
  const sharedSet = new Set(shared)
  const sameNumberOne = topA.length > 0 && topA[0] === topB[0]

  const featuresOf = (id) => {
    const info = filmOf(id)
    if (!info?.title) return {}
    const f = info.primaryGenre ? info : enrichFilm(info)
    return { director: f.director || null, family: f.family || null }
  }
  const directors = []
  const families = []
  const restA = topA.filter((id) => !sharedSet.has(id)).map(featuresOf)
  const restB = topB.filter((id) => !sharedSet.has(id)).map(featuresOf)
  for (const fa of restA) {
    for (const fb of restB) {
      if (fa.director && fa.director === fb.director && !directors.includes(fa.director)) directors.push(fa.director)
      if (fa.family && fa.family === fb.family && !families.includes(fa.family)) families.push(fa.family)
    }
  }

  // Favourites the other person rated (only ones not already in both Top Fives).
  const theyLoved = topA.filter((id) => !sharedSet.has(id) && b.love?.has(id))
  const theyDisliked = topA.filter((id) => !sharedSet.has(id) && b.hate?.has(id))
  const youLoved = topB.filter((id) => !sharedSet.has(id) && a.love?.has(id))
  const youDisliked = topB.filter((id) => !sharedSet.has(id) && a.hate?.has(id))
  return { topA, topB, shared, sameNumberOne, directors, families, theyLoved, theyDisliked, youLoved, youDisliked }
}

// "Why you match", most telling first. Only good news: this is shown on cards and comparisons.
function buildReasons({ links, titleOf, sharedCount, conflicts, profile }) {
  const reasons = []
  const names = (ids) => ids.map((id) => shortTitle(titleOf(id)))
  const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)
  if (links) {
    const shared = names(links.shared)
    if (shared.length === TOP_MAX) reasons.push('Your Top Fives are the same five films')
    else {
      if (links.sameNumberOne) reasons.push(`Same number one: ${shared[0]}`)
      const others = links.sameNumberOne ? shared.slice(1) : shared
      const too = links.sameNumberOne ? ' too' : ''
      if (others.length === 1) reasons.push(`${others[0]} is in both your Top Fives${too}`)
      if (others.length === 2) reasons.push(`${others[0]} and ${others[1]} are in both your Top Fives${too}`)
      if (others.length > 2) reasons.push(`${others.length} ${links.sameNumberOne ? 'more ' : ''}favourites in common: ${others.join(' · ')}`)
    }
    if (links.directors.length === 1) reasons.push(`Your Top Fives share a director: ${links.directors[0]}`)
    if (links.directors.length > 1) reasons.push(`Your Top Fives share directors: ${list(links.directors.slice(0, 2))}`)
    const families = links.families.slice(0, 2).map((name) => name.replace(/^The /, ''))
    if (families.length === 1) reasons.push(`Both Top Fives have ${/^[AEIOU]/i.test(families[0]) ? 'an' : 'a'} ${families[0]} film`)
    if (families.length > 1) reasons.push(`Both Top Fives have ${list(families)} films`)
    if (links.theyLoved.length) reasons.push(`They loved ${names(links.theyLoved)[0]}, from your Top Five`)
    if (links.youLoved.length) reasons.push(`You loved ${names(links.youLoved)[0]}, from their Top Five`)
  }
  const rated = sharedCount + conflicts
  if (rated >= 5 && sharedCount / rated >= 0.6) reasons.push(`You agree on ${sharedCount} of the ${rated} films you've both rated`)
  for (const reason of profile?.reasons || []) reasons.push(reason)
  return reasons.slice(0, 5)
}

/**
 * Compare two people.
 * Each person: { love: Set, hate: Set, skip?: Set, stars?: Map<id, 1..10>, top?: id[] (Top Five, number
 *                one first), favorite?: id, titles?: Map<id,label>, popularity?: Map<id,number>,
 *                films?: Map<id, catalog row> }
 * ctx.odds: Map<id, {pSeen, pLove}> from the community; without it, catalog priors are used.
 */
export function compareTaste(a, b, ctx = {}) {
  const empty = {
    score: 50, low: 50, alpha: PRIOR, beta: PRIOR, evidence: 0, confidence: 'none',
    sharedLove: 0, sharedHate: 0, conflicts: 0, sharedCount: 0, sharedUnseen: [],
    sharedLovedTitles: [], sharedHatedTitles: [], favorite: null, reasons: [],
    sharedTopIds: [], sharedTopTitles: [], sharedTopCount: 0, topLinkCount: 0
  }
  if (!a || !b) return empty

  const oddsCache = new Map()
  const oddsOf = (info) => {
    if (!oddsCache.has(info.id)) oddsCache.set(info.id, ctx.odds?.get(info.id) || filmOdds(info.primaryGenre ? info : enrichFilm({ title: '', ...info }), undefined))
    return oddsCache.get(info.id)
  }
  const titleOf = (id) => a.titles?.get(id) ?? b.titles?.get(id) ?? String(id)

  let agree = 0
  let disagree = 0
  const sharedLoved = []
  const sharedHated = []
  const sharedUnseen = []
  let conflicts = 0

  const ids = new Set([...(a.love || []), ...(a.hate || []), ...(a.skip || [])])
  for (const id of ids) {
    const sa = stateOf(a, id)
    const sb = stateOf(b, id)
    if (!sa || !sb) continue
    const o = oddsOf(filmInfo(a, b, id))
    if (sa !== 'skip' && sb !== 'skip') {
      let w
      let s
      if (sa === sb) {
        w = sa === 'love' ? surprise(o.pLove) : surprise(1 - o.pLove)
        s = 1
        ;(sa === 'love' ? sharedLoved : sharedHated).push(id)
      } else {
        w = surprise(2 * o.pLove * (1 - o.pLove))
        s = 0
        conflicts += 1
      }
      const starsA = a.stars?.get(id)
      const starsB = b.stars?.get(id)
      if (Number.isFinite(starsA) && Number.isFinite(starsB)) s = 1 - Math.abs(starsA - starsB) / 9
      agree += w * s + EXPOSURE * surprise(o.pSeen) // both having seen a rarely-seen film is a bond too
      disagree += w * (1 - s)
    } else if (sa === 'skip' && sb === 'skip') {
      sharedUnseen.push(id)
      agree += EXPOSURE * surprise(1 - o.pSeen)
    } else {
      disagree += EXPOSURE * surprise(2 * o.pSeen * (1 - o.pSeen))
    }
  }

  // Their number one and how it relates to you ('same' | 'you_liked' | 'you_disliked' | 'not_rated').
  const theirTop = topOf(b)
  const myTop = topOf(a)
  let favorite = null
  if (theirTop.length) {
    const id = theirTop[0]
    // 'same' when it is anywhere in your Top Five (older apps say "Same as yours!").
    const relation = myTop.includes(id) ? 'same' : a.love?.has(id) ? 'you_liked' : a.hate?.has(id) ? 'you_disliked' : 'not_rated'
    favorite = { title: titleOf(id), relation }
  }

  const evidence = agree + disagree
  const direct = (PRIOR + agree) / (2 * PRIOR + evidence)
  const profile = profileSimilarity(profileOf(a, oddsOf), profileOf(b, oddsOf))
  const lambda = evidence / (evidence + PROFILE_HALF)
  let mean = profile ? lambda * direct + (1 - lambda) * (0.5 + 0.35 * profile.cos) : direct

  // Top Five: each link closes part of the gap to 100%; a dislike of someone's favourite opens it.
  const links = myTop.length || theirTop.length ? topLinks(a, b, (id) => filmInfo(a, b, id)) : null
  let topEvidence = 0
  let sharedShare = 0
  if (links) {
    let gap = 1 - mean
    links.shared.forEach((id, index) => {
      const share = shareWeight(filmInfo(a, b, id).popularity)
      sharedShare += share
      const close = (links.sameNumberOne && index === 0 ? CLOSE.sameNumberOne : CLOSE.shared) * share
      gap *= 1 - close
    })
    gap *= (1 - CLOSE.director) ** links.directors.length
    gap *= (1 - CLOSE.family) ** links.families.length
    gap *= (1 - CLOSE.loved) ** (links.theyLoved.length + links.youLoved.length)
    mean = 1 - gap
    mean *= (1 - CLOSE.disliked) ** (links.theyDisliked.length + links.youDisliked.length)
    const k = links.shared.length
    if (k) {
      // Favourites in common lead: the count sets a floor, a little lower for films nearly everyone loves.
      const floor = 0.5 + (SHARED_FLOOR[Math.min(k, TOP_MAX)] - 0.5) * (sharedShare / k)
      mean = Math.max(mean, floor)
    }
    topEvidence =
      3 * k + links.directors.length + links.families.length + 0.5 * (links.theyLoved.length + links.youLoved.length + links.theyDisliked.length + links.youDisliked.length)
  }

  // One belief to rank and explore with: mean as above, strength from all the evidence.
  const strength = 2 * PRIOR + evidence + (profile ? 2 : 0) + topEvidence
  const alpha = mean * strength
  const beta = (1 - mean) * strength
  const sd = Math.sqrt((alpha * beta) / (strength * strength * (strength + 1)))
  const score = clamp(Math.round(mean * 100), 1, 99)
  const low = clamp(Math.round((mean - 1.28 * sd) * 100), 1, 99)
  const totalEvidence = evidence + topEvidence

  const byRarity = (x, y) => rarityWeight(filmInfo(a, b, y).popularity) - rarityWeight(filmInfo(a, b, x).popularity)
  const sharedCount = sharedLoved.length + sharedHated.length
  return {
    score,
    low,
    alpha,
    beta,
    evidence: Math.round(totalEvidence * 10) / 10,
    confidence: totalEvidence < 3 ? 'low' : totalEvidence < 10 ? 'medium' : 'high',
    sharedLove: sharedLoved.length,
    sharedHate: sharedHated.length,
    conflicts,
    sharedCount,
    sharedUnseen,
    sharedLovedTitles: sharedLoved.sort(byRarity).map(titleOf),
    sharedHatedTitles: sharedHated.sort(byRarity).map(titleOf),
    favorite,
    // Favourites in common (in the viewer's order) and the other Top Five links, for cards and the deck.
    sharedTopIds: links?.shared || [],
    sharedTopTitles: (links?.shared || []).map(titleOf),
    sharedTopCount: links?.shared.length || 0,
    topLinkCount: links ? links.directors.length + links.families.length + links.theyLoved.length + links.youLoved.length : 0,
    reasons: buildReasons({ links, titleOf, sharedCount, conflicts, profile })
  }
}

// Lists of people (friends, likes): match % first, then favourites in common, then evidence.
export function rankByTaste(a, b) {
  return (
    b.score - a.score ||
    (b.sharedTopCount || 0) - (a.sharedTopCount || 0) ||
    (b.evidence || 0) - (a.evidence || 0) ||
    (b.sharedCount || 0) - (a.sharedCount || 0)
  )
}
