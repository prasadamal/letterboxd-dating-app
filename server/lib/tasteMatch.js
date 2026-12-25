// Connection: how alike two people's film taste is, as a percentage with a measure of how sure we are.
//
// 1. Picks (lead everything). Each person picks the two films they love most and the two they can't
//    stand. Sharing either is the strongest sign two people will click: liking the same things is
//    common, hating the same things is rarer and says more. Each shared pick closes a big part of the
//    gap to 100% (a film you both can't stand a little more than one you both love; a rare loved film
//    more than one everyone loves, a hated film more the more famous it is). The count sets a floor:
//    1 shared pick → at least 75%, 2 → 85%, 3 → 91%, 4 → 95%. Picks by the same director or from the
//    same franchise or studio count partly, so does rating the other's picks the same way they did;
//    the floor gives way when the films both rated mostly disagree, so the number stays honest.
//    Picks lead on day one; as the daily ten piles up, what you both answered takes over more and more
//    (picks keep at least half their pull). Sharing more likes and more dislikes keeps raising the match;
//    one person loving the film the other can't stand pulls the match down hard. The deck also puts
//    people who share picks first (lib/deckRanking.js).
// 2. Agreement, weighted by surprise. On each film both answered, the weight of agreeing or disagreeing
//    is how unlikely that would be between two random film fans (−ln of its chance), using the
//    community's smoothed odds (lib/films/filmStats.js). Both loving The Godfather barely counts; both
//    disliking it, or both loving a film that splits people, counts a lot. Disagreeing on a film
//    everyone loves counts more than disagreeing on a divisive one.
// 3. Stars. When both logged the film in their diary, the gap between their stars (1–10) shades the
//    agreement: 8 and 9 is close, 8 and 3 is not.
// 4. Exposure. Both having seen a film few people have seen, or both not having seen one most people
//    have, is a small sign of shared taste; one having seen it and the other not is a small sign against.
//    "Seen it, so-so" ('meh') counts as seen but never as liked or not; when both logged stars for it,
//    close stars count a little.
// 5. Taste profile. Each person's likes, dislikes and picks become a profile over genre, language and
//    region, decade, director, franchise, lead stars, style and how mainstream it is. What someone
//    hasn't seen counts a little too: a Marvel-only fan who skips every subtitled film and a Nolan fan
//    who does the same share that habit. Two people with few films in common still match through it
//    (Ghibli fan ↔ Shinkai fan, two Vijay fans, two Marvel fans). It matters less as real shared films
//    pile up. No cinema is favoured: Tamil, Korean and English-language films are each one language.
//
// Channels 2–4 give a Beta posterior that starts at 50% ("strangers"), blended with the profile by how
// much direct evidence there is; the picks then lift (or lower) that. Result: score (the percentage
// people see), low (a cautious estimate), alpha/beta for the dating deck, which samples from that
// belief to give promising-but-unproven matches a fair chance, and plain-words reasons.
import { featureTokens, enrichFilm } from './films/filmFeatures.js'
import { filmOdds } from './films/filmStats.js'

const POPULARITY_MOST = 90
const POPULARITY_LEAST = 35
const PRIOR = 1.5 // pseudo-agreements and pseudo-disagreements: 50% until evidence arrives
const BASE = 0.25 // every shared answer counts at least this much
const CAP = 3 // and at most this much
const EXPOSURE = 0.15 // the "haven't seen" channel is weak
const PROFILE_HALF = 6 // direct evidence at which the profile channel has half its say
const MIN_PROFILE_FILMS = 3
const PICK_WEIGHT = 1.5 // a picked film counts this much in the taste profile (a like counts ~1)
// "Haven't seen" says where someone doesn't go (a cinema, a franchise, a star). It counts a little, more
// for a famous film, and only on these kinds of features, never on genre or decade.
const UNSEEN_WEIGHT = 0.3
const UNSEEN_KINDS = ['l:', 'r:', 'fam:', 'dir:', 'star:', 'style:']
// Picks lead on day one and hand over to the daily answers as they pile up: their pull is
// PICK_HALF / (PICK_HALF + evidence), never below PICK_MIN, so they always stay the biggest single sign.
// Chosen by simulation (scripts/evaluateMatching.js): about the same early on, better after a month.
const PICK_HALF = 80
const PICK_MIN = 0.5

// Picks: up to two loved (the one loved most first) and up to two hated.
export const LOVED_MAX = 2
export const HATED_MAX = 2
// Each value is the share of the remaining gap to 100% that one link closes.
const CLOSE = {
  sharedLove: 0.4, // a film you both love most (× how rare it is, 0.75–1)
  sameNumberOne: 0.5, // the same film loved most
  sharedHate: 0.45, // a film you both can't stand (× how famous it is, 0.8–1)
  director: 0.15, // loved picks by the same director (once per director)
  family: 0.12, // loved picks from the same franchise or studio (once per family)
  hateDirector: 0.12, // hated picks by the same director
  hateFamily: 0.1, // hated picks from the same franchise or studio
  loved: 0.1, // one loved (in the daily ten or diary) a film the other loves most
  alsoHated: 0.1, // one disliked a film the other can't stand
  // These pull the score down instead (share of the score taken away):
  disliked: 0.12, // one disliked a film the other loves most
  lovedTheirHate: 0.08, // one loved a film the other can't stand
  clash: 0.2 // one person's loved pick is the other's hated pick
}
// The least a match can show with this many shared picks (index = how many, loved and hated together).
export const SHARED_FLOOR = [0, 0.75, 0.85, 0.91, 0.95]

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const surprise = (p) => clamp(BASE - Math.log(clamp(p, 1e-3, 1)), BASE, CAP)
const shortTitle = (title) => String(title).replace(/\s*\(\d{4}\)$/, '')

/** Kept for sorting titles: rarer films first (1.0 … 2.0). */
export function rarityWeight(popularity) {
  if (!Number.isFinite(popularity)) return 1.5
  const clamped = Math.min(POPULARITY_MOST, Math.max(POPULARITY_LEAST, popularity))
  return 1 + (POPULARITY_MOST - clamped) / (POPULARITY_MOST - POPULARITY_LEAST)
}

// How much a shared loved pick says: 1 for a film few people love that much, down to 0.75 for one
// nearly everybody does (popularity 90+).
function loveShareWeight(popularity) {
  if (!Number.isFinite(popularity)) return 0.9
  return 1 - 0.25 * clamp((popularity - 60) / 30, 0, 1)
}

// How much a shared hated pick says: both can't stand a film most people love (a famous one) says the
// most (1); a film few people know says a little less (0.8).
function hateShareWeight(popularity) {
  if (!Number.isFinite(popularity)) return 0.9
  return 0.8 + 0.2 * clamp((popularity - 50) / 40, 0, 1)
}

const stateOf = (p, id) =>
  p.love?.has(id) ? 'love' : p.hate?.has(id) ? 'hate' : p.meh?.has(id) ? 'meh' : p.skip?.has(id) ? 'skip' : null
// Liked it or didn't: an opinion. "Seen it, so-so" ('meh') is seen without one; 'skip' is "haven't seen it".
const OPINION = new Set(['love', 'hate'])

function filmInfo(a, b, id) {
  return a.films?.get(id) || b.films?.get(id) || { id, popularity: a.popularity?.get(id) ?? b.popularity?.get(id) }
}

/** The films a person loves most, the one loved most first. People from before picks only have a favourite. */
export function topOf(person) {
  const ids = Array.isArray(person?.top) && person.top.length ? person.top : person?.favorite != null ? [person.favorite] : []
  return [...new Set(ids)].slice(0, LOVED_MAX)
}

/** The films a person can't stand (never one of their loved picks). */
export function bottomOf(person) {
  const loved = new Set(topOf(person))
  const ids = Array.isArray(person?.bottom) ? person.bottom : []
  return [...new Set(ids)].filter((id) => !loved.has(id)).slice(0, HATED_MAX)
}

// What a film says about taste, worked out once per film row: a deck compares hundreds of people over the
// same films, and this was most of the work.
const tokenCache = new WeakMap()
function tokensOf(info) {
  let tokens = tokenCache.get(info)
  if (!tokens) tokenCache.set(info, (tokens = featureTokens(info)))
  return tokens
}

// Per-person taste profile over film features; cached on the person object.
const profileCache = new WeakMap()
function profileOf(person, oddsOf) {
  if (profileCache.has(person)) return profileCache.get(person)
  const vector = new Map()
  const unseen = new Map()
  let films = 0
  const add = (info, weight) => {
    for (const token of tokensOf(info)) {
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
  // Picks sharpen the profile. They don't make one on their own: four films are too few to judge style
  // by (the simulation in scripts/evaluateMatching.js is clearly worse that way).
  for (const [ids, sign] of [[topOf(person), 1], [bottomOf(person), -1]]) {
    for (const id of ids) {
      const info = person.films?.get(id)
      if (info?.title) add(info, sign * PICK_WEIGHT)
    }
  }
  for (const id of person.skip || []) {
    const info = person.films?.get(id)
    if (!info?.title) continue
    const weight = UNSEEN_WEIGHT * oddsOf(info).pSeen
    for (const token of tokensOf(info)) {
      if (UNSEEN_KINDS.some((kind) => token.startsWith(kind))) unseen.set(token, (unseen.get(token) || 0) - weight)
    }
  }
  // The combined profile: opinions plus a light "doesn't watch" shade.
  const combined = new Map(vector)
  for (const [token, value] of unseen) combined.set(token, (combined.get(token) || 0) + value)
  const norm = Math.sqrt([...combined.values()].reduce((s, v) => s + v * v, 0))
  const profile = { vector, combined, norm, films }
  profileCache.set(person, profile)
  return profile
}

const TOKEN_WORDS = (token) => {
  const [kind, value] = [token.slice(0, token.indexOf(':')), token.slice(token.indexOf(':') + 1)]
  if (kind === 'g') return `${value.toLowerCase()} films`
  if (kind === 'l') return value === 'English' ? 'English-language films' : `${value} cinema`
  if (kind === 'r') return `films from ${value}`
  if (kind === 'd') return `films from the ${value}s`
  if (kind === 'dir') return `${value}'s films`
  if (kind === 'star') return `${value} films`
  if (kind === 'fam') return value
  if (token === 'style:arthouse') return 'art-house films'
  if (token === 'style:blockbuster') return 'blockbusters'
  if (token === 'pop:mainstream') return 'big crowd-pleasers'
  if (token === 'pop:niche') return 'films few people have seen'
  return null
}

function profileSimilarity(pa, pb) {
  if (pa.films < MIN_PROFILE_FILMS || pb.films < MIN_PROFILE_FILMS || !pa.norm || !pb.norm) return null
  let dot = 0
  for (const [token, va] of pa.combined) {
    const vb = pb.combined.get(token)
    if (vb != null) dot += va * vb
  }
  // Reasons come from opinions only ("haven't seen" is never put as "neither of you likes").
  const shared = []
  for (const [token, va] of pa.vector) {
    const vb = pb.vector.get(token)
    if (vb == null) continue
    // Specific bonds (a director, a star, a franchise, a cinema) read better than broad ones.
    const specific = /^(dir|star|fam|l|r):/.test(token) && token !== 'l:English' ? 1.5 : token.startsWith('pop:') ? 0.5 : 1
    if (va > 0 && vb > 0) shared.push({ token, w: va * vb * specific, kind: 'love' })
    // "Neither of you likes English-language films" overreaches (a few disliked blockbusters say it): skip it.
    if (va < 0 && vb < 0 && token !== 'l:English') shared.push({ token, w: va * vb * specific, kind: 'hate' })
  }
  const cos = dot / (pa.norm * pb.norm)
  const reasons = shared
    .filter((s) => !s.token.startsWith('d:') && !s.token.startsWith('g2:'))
    .sort((x, y) => y.w - x.w)
    .slice(0, 3)
    .map((s) => {
      const words = TOKEN_WORDS(s.token)
      return words ? (s.kind === 'love' ? `You both like ${words}` : `Neither of you likes ${words}`) : null
    })
    .filter(Boolean)
  return { cos: clamp(cos, -1, 1), reasons }
}

// What links two people's picks: films both love most or both can't stand, picks by the same director
// or from the same franchise/studio, a film one loves that the other can't stand, and how each rated
// the other's picks in the daily ten or diary. `a` is the viewer.
function pickLinks(a, b, filmOf) {
  const topA = topOf(a)
  const topB = topOf(b)
  const bottomA = bottomOf(a)
  const bottomB = bottomOf(b)
  const sharedLoved = topA.filter((id) => topB.includes(id))
  const sharedHated = bottomA.filter((id) => bottomB.includes(id))
  const sameNumberOne = topA.length > 0 && topA[0] === topB[0]
  // One's loved pick is the other's hated pick (viewer's loved first).
  const clashes = [...topA.filter((id) => bottomB.includes(id)), ...bottomA.filter((id) => topB.includes(id))]
  const picked = new Set([...sharedLoved, ...sharedHated, ...clashes])

  const featuresOf = (id) => {
    const info = filmOf(id)
    if (!info?.title) return {}
    const f = info.primaryGenre ? info : enrichFilm(info)
    return { director: f.director || null, family: f.family || null }
  }
  const sameMakers = (listA, listB) => {
    const directors = []
    const families = []
    const restA = listA.filter((id) => !picked.has(id)).map(featuresOf)
    const restB = listB.filter((id) => !picked.has(id)).map(featuresOf)
    for (const fa of restA) {
      for (const fb of restB) {
        if (fa.director && fa.director === fb.director && !directors.includes(fa.director)) directors.push(fa.director)
        if (fa.family && fa.family === fb.family && !families.includes(fa.family)) families.push(fa.family)
      }
    }
    return { directors, families }
  }
  const loves = sameMakers(topA, topB)
  const hates = sameMakers(bottomA, bottomB)

  // How each rated the other's picks (only picks not already linked above).
  const rest = (ids) => ids.filter((id) => !picked.has(id))
  return {
    topA,
    topB,
    bottomA,
    bottomB,
    sharedLoved,
    sharedHated,
    sameNumberOne,
    clashes,
    directors: loves.directors,
    families: loves.families,
    hateDirectors: hates.directors,
    hateFamilies: hates.families,
    theyLoved: rest(topA).filter((id) => b.love?.has(id)),
    theyDisliked: rest(topA).filter((id) => b.hate?.has(id)),
    youLoved: rest(topB).filter((id) => a.love?.has(id)),
    youDisliked: rest(topB).filter((id) => a.hate?.has(id)),
    theyAlsoHated: rest(bottomA).filter((id) => b.hate?.has(id)),
    theyLovedYourHate: rest(bottomA).filter((id) => b.love?.has(id)),
    youAlsoHated: rest(bottomB).filter((id) => a.hate?.has(id)),
    youLovedTheirHate: rest(bottomB).filter((id) => a.love?.has(id))
  }
}

// "Why you match", most telling first. Only good news: this is shown on cards and comparisons.
// Agreeing on a film counts as a standout only when it was unlikely between two random fans (a chance of
// at most even): both loving a film everyone loves is no news.
const STANDOUT_MIN = surprise(0.5)

/** "You both didn't like Titanic, which most people love": the most surprising film you agree on. */
export function standoutReason(standout, title) {
  if (!standout || standout.w < STANDOUT_MIN) return null
  if (standout.rating === 'hate') return standout.pLove >= 0.65 ? `You both didn’t like ${title}, which most people love` : `You both didn’t like ${title}`
  return standout.pLove <= 0.6 ? `You both loved ${title}, a film that splits people` : `You both loved ${title}`
}

function buildReasons({ links, titleOf, sharedCount, conflicts, profile, standout }) {
  const reasons = []
  const names = (ids) => ids.map((id) => shortTitle(titleOf(id)))
  const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)
  const article = (word) => (/^[AEIOU]/i.test(word) ? 'an' : 'a')
  if (links) {
    const loved = names(links.sharedLoved)
    const hated = names(links.sharedHated)
    const all = loved.length === LOVED_MAX && hated.length === HATED_MAX
    if (all) reasons.push('Same two films you love most, and the same two you can’t stand')
    // Hated first: the user-facing story is "you both can't stand it", the rarer bond.
    if (!all && hated.length === 2) reasons.push(`You both can’t stand ${hated[0]} or ${hated[1]}`)
    if (!all && hated.length === 1) reasons.push(`You both can’t stand ${hated[0]}`)
    if (!all && loved.length === 2) reasons.push(`The same two films you love most: ${loved[0]} and ${loved[1]}`)
    if (!all && loved.length === 1) reasons.push(links.sameNumberOne ? `You both love ${loved[0]} most` : `You both love ${loved[0]}, one of your top two`)
    if (links.directors.length) reasons.push(`The films you love share a director: ${list(links.directors.slice(0, 2))}`)
    if (links.hateDirectors.length) reasons.push(`You both can’t stand a ${list(links.hateDirectors.slice(0, 2))} film`)
    const families = links.families.slice(0, 2).map((name) => name.replace(/^The /, ''))
    if (families.length) reasons.push(`You both love ${families.length === 1 ? `${article(families[0])} ${families[0]}` : list(families)} film${families.length > 1 ? 's' : ''}`)
    const hateFamilies = links.hateFamilies.slice(0, 2).map((name) => name.replace(/^The /, ''))
    if (hateFamilies.length) reasons.push(`Neither of you can stand ${hateFamilies.length === 1 ? `${article(hateFamilies[0])} ${hateFamilies[0]}` : list(hateFamilies)} film${hateFamilies.length > 1 ? 's' : ''}`)
    if (links.theyAlsoHated.length) reasons.push(`They didn’t like ${names(links.theyAlsoHated)[0]} either`)
    if (links.youAlsoHated.length) reasons.push(`You didn’t like ${names(links.youAlsoHated)[0]} either, one they can’t stand`)
    if (links.theyLoved.length) reasons.push(`They loved ${names(links.theyLoved)[0]}, one of your top two`)
    if (links.youLoved.length) reasons.push(`You loved ${names(links.youLoved)[0]}, one of their top two`)
  }
  // Skip it when the film is already one of the picks named above.
  const picked = new Set([...(links?.sharedLoved || []), ...(links?.sharedHated || [])])
  const surprising = standout && !picked.has(standout.id) ? standoutReason(standout, shortTitle(titleOf(standout.id))) : null
  if (surprising) reasons.push(surprising)
  const rated = sharedCount + conflicts
  if (rated >= 5 && sharedCount / rated >= 0.6) reasons.push(`You agree on ${sharedCount} of the ${rated} films you've both rated`)
  for (const reason of profile?.reasons || []) reasons.push(reason)
  return reasons.slice(0, 5)
}

/**
 * Compare two people.
 * Each person: { love: Set, hate: Set, meh?: Set (seen, so-so), skip?: Set (not seen), stars?: Map<id, 1..10>, top?: id[] (two films loved
 *                most, first = loved most), bottom?: id[] (two films they can't stand), favorite?: id, titles?: Map<id,label>, popularity?: Map<id,number>,
 *                films?: Map<id, catalog row> }
 * ctx.odds: Map<id, {pSeen, pLove}> from the community; without it, catalog priors are used.
 */
export function compareTaste(a, b, ctx = {}) {
  const empty = {
    score: 50, low: 50, alpha: PRIOR, beta: PRIOR, evidence: 0, confidence: 'none', scored: false,
    sharedLove: 0, sharedHate: 0, conflicts: 0, sharedCount: 0, sharedUnseen: [],
    sharedLovedTitles: [], sharedHatedTitles: [], favorite: null, reasons: [],
    sharedTopIds: [], sharedTopTitles: [], sharedTopCount: 0, sharedBottomIds: [], sharedBottomTitles: [],
    sharedBottomCount: 0, sharedPickCount: 0, pickClashTitles: [], topLinkCount: 0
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
  // The most surprising film you both answered the same way (the bond that says most), for the reasons.
  let standout = null

  const ids = new Set([...(a.love || []), ...(a.hate || []), ...(a.meh || []), ...(a.skip || [])])
  for (const id of ids) {
    const sa = stateOf(a, id)
    const sb = stateOf(b, id)
    if (!sa || !sb) continue
    const o = oddsOf(filmInfo(a, b, id))
    if (OPINION.has(sa) && OPINION.has(sb)) {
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
      if (sa === sb && s >= 0.7 && (!standout || w > standout.w)) standout = { id, w, rating: sa, pLove: o.pLove }
      agree += w * s + EXPOSURE * surprise(o.pSeen) // both having seen a rarely-seen film is a bond too
      disagree += w * (1 - s)
    } else if (sa !== 'skip' && sb !== 'skip') {
      // Both have seen it and at least one is so-so: a seen-it bond, and close stars count a little.
      agree += EXPOSURE * surprise(o.pSeen)
      const starsA = a.stars?.get(id)
      const starsB = b.stars?.get(id)
      if (Number.isFinite(starsA) && Number.isFinite(starsB)) {
        const s = 1 - Math.abs(starsA - starsB) / 9
        agree += BASE * s
        disagree += BASE * (1 - s)
      }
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
    // 'same' when it is one of the films you love most too (older apps say "Same as yours!").
    const relation = myTop.includes(id) ? 'same' : a.love?.has(id) ? 'you_liked' : a.hate?.has(id) ? 'you_disliked' : 'not_rated'
    favorite = { title: titleOf(id), relation }
  }

  const evidence = agree + disagree
  const direct = (PRIOR + agree) / (2 * PRIOR + evidence)
  const profile = profileSimilarity(profileOf(a, oddsOf), profileOf(b, oddsOf))
  const lambda = evidence / (evidence + PROFILE_HALF)
  let mean = profile ? lambda * direct + (1 - lambda) * (0.5 + 0.35 * profile.cos) : direct

  // Picks: each shared one closes part of the gap to 100%; a clash or a dislike of someone's pick opens it.
  const links = myTop.length || theirTop.length || bottomOf(a).length || bottomOf(b).length ? pickLinks(a, b, (id) => filmInfo(a, b, id)) : null
  let topEvidence = 0
  if (links) {
    // How much the picks still say next to the films both rated (1 on day one, never below PICK_MIN).
    const pull = Math.max(PICK_MIN, PICK_HALF / (PICK_HALF + evidence))
    const before = mean
    let gap = 1 - mean
    let shareSum = 0
    links.sharedLoved.forEach((id, index) => {
      const share = loveShareWeight(filmInfo(a, b, id).popularity)
      shareSum += share
      gap *= 1 - (links.sameNumberOne && index === 0 ? CLOSE.sameNumberOne : CLOSE.sharedLove) * share
    })
    for (const id of links.sharedHated) {
      const share = hateShareWeight(filmInfo(a, b, id).popularity)
      shareSum += share
      gap *= 1 - CLOSE.sharedHate * share
    }
    gap *= (1 - CLOSE.director) ** links.directors.length
    gap *= (1 - CLOSE.family) ** links.families.length
    gap *= (1 - CLOSE.hateDirector) ** links.hateDirectors.length
    gap *= (1 - CLOSE.hateFamily) ** links.hateFamilies.length
    gap *= (1 - CLOSE.loved) ** (links.theyLoved.length + links.youLoved.length)
    gap *= (1 - CLOSE.alsoHated) ** (links.theyAlsoHated.length + links.youAlsoHated.length)
    // Lifts and pulls both scale with `pull` (as a power, so a share of the gap stays a share).
    gap = (1 - before) * (gap / (1 - before || 1)) ** pull
    mean = 1 - gap
    const lifted = mean
    mean *= (1 - CLOSE.disliked) ** (links.theyDisliked.length + links.youDisliked.length)
    mean *= (1 - CLOSE.lovedTheirHate) ** (links.theyLovedYourHate.length + links.youLovedTheirHate.length)
    mean *= (1 - CLOSE.clash) ** links.clashes.length
    mean = lifted * (mean / (lifted || 1)) ** pull
    const k = links.sharedLoved.length + links.sharedHated.length
    if (k) {
      // Shared picks lead: the count sets a floor, a little lower for less telling films, and lower
      // again for each clash.
      const floor = 0.5 + (SHARED_FLOOR[Math.min(k, SHARED_FLOOR.length - 1)] - 0.5) * (shareSum / k)
      // The floor gives way when the films both rated mostly disagree: trust is 1 while agreement is at
      // least half the evidence and falls to 0 as it drops to a quarter; it counts as much as the direct
      // evidence does (lambda). Without this, one shared pick showed 75%+ over plenty of disagreement.
      const trust = evidence > 0 ? clamp(((agree - disagree) / evidence) * 2 + 1, 0, 1) : 1
      const floorNow = 0.5 + (floor - 0.5) * (1 - lambda * (1 - trust)) * pull
      mean = Math.max(mean, floorNow * (1 - CLOSE.clash) ** links.clashes.length)
    }
    const crossRated =
      links.theyLoved.length + links.youLoved.length + links.theyDisliked.length + links.youDisliked.length +
      links.theyAlsoHated.length + links.youAlsoHated.length + links.theyLovedYourHate.length + links.youLovedTheirHate.length
    topEvidence =
      3 * k + 2 * links.clashes.length + links.directors.length + links.families.length + links.hateDirectors.length + links.hateFamilies.length + 0.5 * crossRated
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
    // False when the score is only the 50% starting point: no films rated in common, no shared picks and
    // no taste profile to compare. Apps then show no % at all.
    scored: totalEvidence > 0 || Boolean(profile),
    sharedLove: sharedLoved.length,
    sharedHate: sharedHated.length,
    conflicts,
    sharedCount,
    sharedUnseen,
    sharedLovedTitles: sharedLoved.sort(byRarity).map(titleOf),
    sharedHatedTitles: sharedHated.sort(byRarity).map(titleOf),
    favorite,
    // Shared picks (in the viewer's order) and the other links, for cards and the deck.
    sharedTopIds: links?.sharedLoved || [],
    sharedTopTitles: (links?.sharedLoved || []).map(titleOf),
    sharedTopCount: links?.sharedLoved.length || 0,
    sharedBottomIds: links?.sharedHated || [],
    sharedBottomTitles: (links?.sharedHated || []).map(titleOf),
    sharedBottomCount: links?.sharedHated.length || 0,
    sharedPickCount: links ? links.sharedLoved.length + links.sharedHated.length : 0,
    // One loves it, the other can't stand it: not a reason to match, but something to argue about.
    pickClashTitles: (links?.clashes || []).map(titleOf),
    topLinkCount: links
      ? links.directors.length + links.families.length + links.hateDirectors.length + links.hateFamilies.length +
        links.theyLoved.length + links.youLoved.length + links.theyAlsoHated.length + links.youAlsoHated.length
      : 0,
    reasons: buildReasons({ links, titleOf, sharedCount, conflicts, profile, standout })
  }
}

// Lists of people (friends, likes): match % first, then shared picks, then evidence.
export function rankByTaste(a, b) {
  return (
    b.score - a.score ||
    (b.sharedPickCount ?? b.sharedTopCount ?? 0) - (a.sharedPickCount ?? a.sharedTopCount ?? 0) ||
    (b.evidence || 0) - (a.evidence || 0) ||
    (b.sharedCount || 0) - (a.sharedCount || 0)
  )
}
