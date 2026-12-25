// Ranking the dating deck: who to show next.
//
// Dating is two-sided, so a good card is one you'd like AND who would like you back. Each candidate
// gets a value from:
//   picks     shared picks lead (films you both love most or both can't stand): each one multiplies the
//             value (1 → ×1.15, 3 → ×1.45), and picks that share a director or franchise, or rating each
//             other's picks the same way, a little. So people who share your picks come first unless
//             the rest is far apart.
//   taste     a draw from the connection belief (lib/tasteMatch.js alpha/beta). Thompson sampling:
//             a proven 85% usually wins, but a promising 70% with little evidence sometimes jumps
//             ahead, so new members and quiet raters still get seen and the score learns. The draw
//             is seeded by viewer + day, so the deck doesn't reshuffle on every refresh.
//   reply     how likely they are to like you back: certain if they already liked you; otherwise
//             their own like rate (smoothed), so very selective people don't eat the deck.
//   fresh     active this week beats gone for a month.
//   fairness  people already flooded with unanswered likes are shown a little less, which spreads
//             attention instead of sending everyone to the same few profiles.
//   newcomer  a small lift in someone's first week, so they get a first match before they leave.
// Combined as a weighted geometric mean, so a weak factor pulls the value down but cannot zero it;
// favourites and newcomer multiply on top.
//
// Wildcards: every WILDCARD_EVERY-th card is someone picked at random from the rest of the deck,
// whatever their taste, cinema or country, marked `wildcard`. Taste leads, but anyone can meet anyone:
// a Marvel fan still meets the occasional world-cinema fan, and nobody stays stuck at the bottom.
// The apps ask for one card at a time, so the count goes on from the cards the viewer has already answered.
import { seededRandom } from './films/dailyPicker.js'

const W = { taste: 0.6, reply: 0.25, fresh: 0.1, fairness: 0.05 }
const PER_SHARED_FAVOURITE = 0.15
const PER_TOP_LINK = 0.04
export const WILDCARD_EVERY = 5

/**
 * How much shared picks lift a card: { sharedTop: picks you share (films you both love most or both
 * can't stand), topLinks: other links between your picks }.
 */
export function favouritesBoost({ sharedTop = 0, topLinks = 0 } = {}) {
  return 1 + PER_SHARED_FAVOURITE * Math.min(sharedTop, 4) + PER_TOP_LINK * Math.min(topLinks, 3)
}

// Gamma(k, 1) sample (Marsaglia–Tsang), then Beta(a, b) = X / (X + Y).
function gamma(k, rng) {
  if (k < 1) return gamma(k + 1, rng) * Math.pow(rng() || 1e-12, 1 / k)
  const d = k - 1 / 3
  const c = 1 / Math.sqrt(9 * d)
  for (;;) {
    let x
    let v
    do {
      const u1 = rng() || 1e-12
      const u2 = rng()
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
      v = 1 + c * x
    } while (v <= 0)
    v = v * v * v
    const u = rng() || 1e-12
    if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v
  }
}
export function betaSample(alpha, beta, rng) {
  const x = gamma(Math.max(alpha, 0.05), rng)
  const y = gamma(Math.max(beta, 0.05), rng)
  return x / (x + y)
}

export function replyChance({ likedYou, likes = 0, swipes = 0 }) {
  if (likedYou) return 1
  const rate = (likes + 2) / (swipes + 4) // smoothed towards 50%
  return 0.35 + 0.65 * rate
}

/**
 * @param {Array} cards  each: { id, alpha, beta, score, sharedTop?, topLinks?, likedYou?, likes?, swipes?,
 *                       daysSinceActive?, pendingLikes?, daysSinceJoined? }
 * @param {string} seed  viewer id + day: the same deck all day, a new draw tomorrow
 * @param {number} answered  how many cards the viewer has answered so far (for the wildcards' turn)
 * @returns cards sorted best first, each with `rankValue`
 */
export function rankDeck(cards, seed, answered = 0) {
  const ranked = cards.map((card) => {
    const rng = seededRandom(`${seed}:${card.id}`)
    const taste = card.alpha != null ? betaSample(card.alpha, card.beta, rng) : (card.score ?? 50) / 100
    const reply = replyChance(card)
    const fresh = 0.5 + 0.5 * Math.exp(-(card.daysSinceActive ?? 30) / 7)
    const fairness = 1 / Math.sqrt(1 + (card.pendingLikes || 0) / 10)
    const newcomer = (card.daysSinceJoined ?? 99) < 7 ? 1.05 : 1
    const value =
      Math.pow(taste, W.taste) * Math.pow(reply, W.reply) * Math.pow(fresh, W.fresh) * Math.pow(fairness, W.fairness) * newcomer * favouritesBoost(card)
    return { ...card, rankValue: value }
  })
  ranked.sort((a, b) => b.rankValue - a.rankValue || (b.sharedTop || 0) - (a.sharedTop || 0) || b.score - a.score)
  return withWildcards(ranked, seed, { answered })
}

/**
 * Puts a random card from further down at every WILDCARD_EVERY-th place, counted from the first card the viewer
 * ever saw. Seeded per place: the same card all day, also when the last answer is undone.
 */
export function withWildcards(ranked, seed, { every = WILDCARD_EVERY, answered = 0 } = {}) {
  if (ranked.length <= every) return ranked
  const out = ranked.slice()
  for (let at = every - 1 - (answered % every); at < out.length - 1; at += every) {
    const draw = seededRandom(`${seed}:wildcard:${answered + at}`)()
    const [card] = out.splice(at + 1 + Math.floor(draw * (out.length - at - 1)), 1)
    out.splice(at, 0, { ...card, wildcard: true })
  }
  return out
}
