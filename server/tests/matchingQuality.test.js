// Matching quality: do people who should match actually find each other?
//
// Builds a small world of simulated film fans in taste groups (server/scripts/evaluateMatching.js):
// each fan makes their picks and plays the real daily ten, then we check the whole path:
//   1. the score ranks truly alike people above others,
//   2. the dating deck (lib/deckRanking.js) puts them in each other's first cards,
//   3. two alike people who both see each other early can like each other back (a mutual match),
//   4. the number shown stays honest: one shared pick doesn't show 75%+ over plenty of disagreement,
//   5. the score is the same both ways,
//   6. picks lead on day one, and day by day the films both rated take over: more shared likes and
//      dislikes keep raising the match, and steady disagreement brings even shared picks down.
// The thresholds sit well below what the formula reaches today (see the comment on each) and far above
// chance, so a change that quietly breaks matching fails here. It is a simulation: it says the formula
// can find taste that is really there, not that real people will click. Real outcomes are in admin
// insights (match score vs. who actually chats).
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWorld, playDays, evaluate, cosine } from '../scripts/evaluateMatching.js'
import { compareTaste } from '../lib/tasteMatch.js'
import { rankDeck } from '../lib/deckRanking.js'
import { movieCatalog } from '../movieCatalog.js'

const GROUPS = 6
const PER_GROUP = 20
const SHOWN = 10 // cards a member sees first

const world = buildWorld('quality', { groups: GROUPS, perGroup: PER_GROUP })
const chanceTop5 = 1 / GROUPS

function deckFor(viewer, people, odds) {
  const cards = people
    .filter((c) => c !== viewer)
    .map((c) => {
      const m = compareTaste(viewer, c, { odds })
      return { id: c.id, person: c, score: m.score, alpha: m.alpha, beta: m.beta, sharedTop: m.sharedPickCount, topLinks: m.topLinkCount, daysSinceActive: 1 }
    })
  return rankDeck(cards, `${viewer.id}:day`).slice(0, SHOWN).map((card) => card.person)
}

test('picks alone, before anyone plays: alike people already rank well above chance', () => {
  const odds = playDays(world, 0)
  const r = evaluate(world, odds, (a, b, o) => compareTaste(a, b, { odds: o }))
  // Today about AUC 0.74 / top-5 0.58.
  assert.ok(r.auc >= 0.68, `AUC ${r.auc.toFixed(3)}`)
  assert.ok(r.top5 >= 2.5 * chanceTop5, `top-5 ${r.top5.toFixed(3)} (chance ${chanceTop5.toFixed(3)})`)
})

test('after a week of the daily ten: the score separates alike people from the rest', () => {
  const odds = playDays(world, 7)
  const r = evaluate(world, odds, (a, b, o) => compareTaste(a, b, { odds: o }))
  // Today about AUC 0.86 / top-5 0.77 / correlation 0.34.
  assert.ok(r.auc >= 0.78, `AUC ${r.auc.toFixed(3)}`)
  assert.ok(r.top5 >= 0.65, `top-5 ${r.top5.toFixed(3)}`)
  assert.ok(r.rho >= 0.25, `correlation ${r.rho.toFixed(3)}`)
})

test('the deck shows people their best matches early, and alike people match each other', () => {
  const odds = playDays(world, 7)
  const people = world.people
  const shown = new Map(people.map((v) => [v, deckFor(v, people, odds)]))

  let found = 0
  for (const v of people) {
    const best5 = people
      .filter((c) => c !== v)
      .map((c) => ({ c, t: cosine(v.taste, c.taste) }))
      .sort((x, y) => y.t - x.t)
      .slice(0, 5)
      .map((x) => x.c)
    found += shown.get(v).filter((c) => best5.includes(c)).length
  }
  const recall = found / (5 * people.length)
  const chance = SHOWN / (people.length - 1)
  // Share of each member's five most alike people in their first ten cards. Today about 0.38; chance 0.08.
  assert.ok(recall >= 3 * chance, `recall ${recall.toFixed(3)} (chance ${chance.toFixed(3)})`)

  // Everyone likes the cards of people in their own taste group; a match needs both to see each other.
  const matched = people.filter((v) => shown.get(v).some((c) => c.group === v.group && shown.get(c).includes(v)))
  // Today about 0.89 of members have at least one mutual match within their first ten cards.
  assert.ok(matched.length / people.length >= 0.7, `members with a match: ${matched.length} of ${people.length}`)

  // Nobody is left out entirely: everyone is in someone's first ten cards. Today 1 of 120 isn't.
  const seen = new Set([...shown.values()].flat())
  const unseen = people.filter((p) => !seen.has(p)).length
  assert.ok(unseen <= people.length * 0.05, `members nobody sees: ${unseen} of ${people.length}`)
})

test('every match is the same both ways', () => {
  const odds = playDays(world, 3)
  const people = world.people
  for (let i = 0; i < people.length; i += 7) {
    for (let j = 0; j < people.length; j += 5) {
      if (i === j) continue
      assert.equal(compareTaste(people[i], people[j], { odds }).score, compareTaste(people[j], people[i], { odds }).score)
    }
  }
})

test('one shared pick does not show 75%+ when the films both rated mostly disagree', () => {
  const film = (id, title) => ({ id, title, year: 2000, popularity: 60, genres: ['Drama'], origin_language: 'English', tags: [] })
  const films = new Map(Array.from({ length: 20 }, (_, i) => [i + 1, film(i + 1, `Film ${i + 1}`)]))
  const person = (top, love, hate) => ({ top, bottom: [], favorite: top[0], love: new Set(love), hate: new Set(hate), skip: new Set(), films, titles: new Map() })
  const ids = Array.from({ length: 12 }, (_, i) => i + 3)

  // Same loved pick (film 1), opposite answers on all twelve films both rated.
  const a = person([1, 2], ids, [])
  const b = person([1, 20], [], ids)
  const disagree = compareTaste(a, b)
  assert.equal(disagree.sharedPickCount, 1)
  assert.ok(disagree.score < 75, `score ${disagree.score} despite 12 disagreements`)

  // The same shared pick with the same answers: the pick still lifts them to the floor or above.
  const c = person([1, 20], ids, [])
  const agree = compareTaste(a, c)
  assert.ok(agree.score >= 75, `score ${agree.score} with a shared pick and 12 agreements`)

  // A shared pick and nothing else rated yet: the floor holds (picks lead on day one).
  const fresh = compareTaste(person([1, 2], [], []), person([1, 20], [], []))
  assert.ok(fresh.score >= 70, `score ${fresh.score} on picks alone`)
})

test('picks lead on day one; day by day, what both answered takes over', () => {
  const films = new Map(movieCatalog.map((f) => [f.id, f]))
  const mid = movieCatalog.filter((f) => f.popularity >= 50 && f.popularity <= 80).map((f) => f.id)
  const [love1, love2, hate1, hate2] = mid.slice(0, 4)
  const daily = mid.slice(10)
  const person = (top, bottom) => ({ top, bottom, favorite: top[0], love: new Set(), hate: new Set(), skip: new Set(), films, titles: new Map() })
  const other = (n) => [daily[600 + n], daily[601 + n]]
  // Plays `days` of the daily ten (six films both answer each day); `agrees(k)` says whether b answers
  // film k the way a did. Returns the score after each listed day.
  const journey = (b, agrees, days = [0, 1, 7, 30]) => {
    const a = person([love1, love2], [hate1, hate2])
    const scores = []
    let k = 0
    for (const day of days) {
      for (; k < day * 6; k += 1) {
        const liked = k % 3 !== 0
        ;(liked ? a.love : a.hate).add(daily[k])
        ;((agrees(k) ? liked : !liked) ? b.love : b.hate).add(daily[k])
      }
      scores.push(compareTaste(a, b).score)
    }
    return scores
  }
  const always = () => true
  const never = () => false
  const half = (k) => k % 2 === 0

  // Day one: picks decide. Same four picks ≥ 90%; one shared loved pick ≥ 70%; none = strangers (50%).
  const [samePicks] = journey(person([love1, love2], [hate1, hate2]), always, [0])
  const [onePick] = journey(person([love1, ...other(0)].slice(0, 2), other(2)), always, [0])
  const [noPick] = journey(person(other(4), other(6)), always, [0])
  assert.ok(samePicks >= 90, `same four picks on day one: ${samePicks}`)
  assert.ok(onePick >= 70 && onePick < samePicks, `one shared pick on day one: ${onePick}`)
  assert.equal(noPick, 50)

  // More films both like and both dislike: the match keeps rising, with or without shared picks.
  for (const b of [person(other(8), other(10)), person([love1, other(12)[0]], other(14))]) {
    const s = journey(b, always)
    for (let i = 1; i < s.length; i += 1) assert.ok(s[i] >= s[i - 1], `agreeing day by day should not lower the match: ${s}`)
    assert.ok(s.at(-1) >= 95, `a month of agreeing: ${s.at(-1)}`)
  }

  // Steady disagreement brings even the same four picks down, but picks keep at least half their pull:
  // still well above strangers who disagree just as much.
  const sameButDisagree = journey(person([love1, love2], [hate1, hate2]), never)
  assert.ok(sameButDisagree.at(-1) <= 75, `same picks after a month of disagreeing: ${sameButDisagree}`)
  assert.ok(sameButDisagree.at(-1) < sameButDisagree[0] - 15, `disagreeing should lower it a lot: ${sameButDisagree}`)
  const strangersDisagree = journey(person(other(16), other(18)), never)
  assert.ok(sameButDisagree.at(-1) > strangersDisagree.at(-1) + 30, `picks still count: ${sameButDisagree.at(-1)} vs ${strangersDisagree.at(-1)}`)

  // Half agreeing: a shared pick's lead shrinks over the month instead of staying fixed.
  const onePickHalf = journey(person([love1, other(20)[0]], other(22)), half)
  const noPickHalf = journey(person(other(24), other(26)), half)
  assert.ok(onePickHalf.at(-1) - noPickHalf.at(-1) < onePickHalf[0] - noPickHalf[0], `${onePickHalf} vs ${noPickHalf}`)
})
