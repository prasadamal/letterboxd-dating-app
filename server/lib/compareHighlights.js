// The three films a comparison leads with: one you both loved, one you split on, and one to watch next.
// With only a few films in common these say more than a percentage. A category with no film is null:
// nothing is invented to fill it.

/**
 * What a person thinks of a film: the answer they gave, else their own pick (the films they love most and can't
 * stand, chosen without rating them). A pick outweighs "haven't seen". null: nothing known.
 * @returns {'love'|'hate'|'meh'|'skip'|null}
 */
export function answerOf(p, id) {
  if (p?.love?.has(id)) return 'love'
  if (p?.hate?.has(id)) return 'hate'
  if (p?.meh?.has(id)) return 'meh'
  if (p?.top?.includes(id)) return 'love'
  if (p?.bottom?.includes(id)) return 'hate'
  return p?.skip?.has(id) ? 'skip' : null
}

/** Worth suggesting to this person: they haven't said what they think of it, nor given it stars in their diary. */
export function newTo(p, id) {
  const answer = answerOf(p, id)
  return (answer === null || answer === 'skip') && !p?.stars?.has(id)
}

/** Every film a person loved, their own picks included. */
export const lovedBy = (p) => [...new Set([...(p?.love || []), ...(p?.top || [])])].filter((id) => answerOf(p, id) === 'love')

const idsOf = (p) => new Set([...(p?.love || []), ...(p?.hate || []), ...(p?.meh || []), ...(p?.skip || []), ...(p?.top || []), ...(p?.bottom || [])])

/**
 * @param {object} mine    the reader's ratings ({ love, hate, meh, skip } sets of film ids, { top, bottom } picks,
 *                         { stars } from the diary: see getRatingsForUsers in db.js)
 * @param {object} theirs  the other person's ratings
 * @param {Map} [odds]     Map<id, { pLove, pSeen }>: the community's answers, to choose the telling film
 * @returns {{ bothLoved: object|null, split: object|null, nextWatch: object|null }}
 *   each { id, mine, theirs } and, for nextWatch, forWhom: 'both' | 'you' | 'them'
 */
export function compareHighlights(mine, theirs, odds = new Map()) {
  const pLove = (id) => odds.get(id)?.pLove ?? 0.7
  const answered = [...idsOf(mine)].filter((id) => answerOf(theirs, id))
  const pick = (list, score) => list.sort((x, y) => score(y) - score(x) || x - y)[0]

  // Both loved: the least obvious love says most (a film most people love tells little).
  const loved = answered.filter((id) => answerOf(mine, id) === 'love' && answerOf(theirs, id) === 'love')
  const bothLoved = loved.length ? pick(loved, (id) => 1 - pLove(id)) : null

  // Split: one loved, one didn't like; else any film both saw and answered differently.
  const hard = answered.filter((id) => {
    const a = answerOf(mine, id)
    const b = answerOf(theirs, id)
    return (a === 'love' && b === 'hate') || (a === 'hate' && b === 'love')
  })
  const soft = answered.filter((id) => {
    const a = answerOf(mine, id)
    const b = answerOf(theirs, id)
    return a !== 'skip' && b !== 'skip' && a !== b
  })
  const split = hard.length ? pick(hard, (id) => pLove(id)) : soft.length ? pick(soft, (id) => pLove(id)) : null

  // Next watch: a film neither has seen (the community's best loved), else one loved by one and unseen or
  // unrated by the other.
  const unseen = answered.filter((id) => [mine, theirs].every((p) => answerOf(p, id) === 'skip' && newTo(p, id)))
  const notSeenBy = (who, other) => lovedBy(who).filter((id) => newTo(other, id))
  let nextWatch = null
  if (unseen.length) nextWatch = { id: pick(unseen, pLove), forWhom: 'both' }
  else {
    const forYou = notSeenBy(theirs, mine)
    const forThem = notSeenBy(mine, theirs)
    if (forYou.length) nextWatch = { id: pick(forYou, pLove), forWhom: 'you' }
    else if (forThem.length) nextWatch = { id: pick(forThem, pLove), forWhom: 'them' }
  }

  const withAnswers = (id) => (id == null ? null : { id, mine: answerOf(mine, id), theirs: answerOf(theirs, id) })
  return {
    bothLoved: withAnswers(bothLoved),
    split: withAnswers(split),
    nextWatch: nextWatch ? { ...withAnswers(nextWatch.id), forWhom: nextWatch.forWhom } : null
  }
}
