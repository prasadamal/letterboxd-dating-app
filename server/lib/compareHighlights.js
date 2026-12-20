// The three films a comparison leads with: one you both loved, one you split on, and one to watch next.
// With only a few films in common these say more than a percentage. A category with no film is null:
// nothing is invented to fill it.
const stateOf = (p, id) =>
  p?.love?.has(id) ? 'love' : p?.hate?.has(id) ? 'hate' : p?.meh?.has(id) ? 'meh' : p?.skip?.has(id) ? 'skip' : null

const idsOf = (p) => new Set([...(p?.love || []), ...(p?.hate || []), ...(p?.meh || []), ...(p?.skip || [])])

/**
 * @param {object} mine    the reader's ratings ({ love, hate, meh, skip } sets of film ids)
 * @param {object} theirs  the other person's ratings
 * @param {Map} [odds]     Map<id, { pLove, pSeen }>: the community's answers, to choose the telling film
 * @returns {{ bothLoved: object|null, split: object|null, nextWatch: object|null }}
 *   each { id, mine, theirs } and, for nextWatch, forWhom: 'both' | 'you' | 'them'
 */
export function compareHighlights(mine, theirs, odds = new Map()) {
  const pLove = (id) => odds.get(id)?.pLove ?? 0.7
  const answered = [...idsOf(mine)].filter((id) => stateOf(theirs, id))
  const pick = (list, score) => list.sort((x, y) => score(y) - score(x) || x - y)[0]

  // Both loved: the least obvious love says most (a film most people love tells little).
  const loved = answered.filter((id) => stateOf(mine, id) === 'love' && stateOf(theirs, id) === 'love')
  const bothLoved = loved.length ? pick(loved, (id) => 1 - pLove(id)) : null

  // Split: one loved, one didn't like; else any film both saw and answered differently.
  const hard = answered.filter((id) => {
    const a = stateOf(mine, id)
    const b = stateOf(theirs, id)
    return (a === 'love' && b === 'hate') || (a === 'hate' && b === 'love')
  })
  const soft = answered.filter((id) => {
    const a = stateOf(mine, id)
    const b = stateOf(theirs, id)
    return a !== 'skip' && b !== 'skip' && a !== b
  })
  const split = hard.length ? pick(hard, (id) => pLove(id)) : soft.length ? pick(soft, (id) => pLove(id)) : null

  // Next watch: a film neither has seen (the community's best loved), else one loved by one and unseen or
  // unrated by the other.
  const unseen = answered.filter((id) => stateOf(mine, id) === 'skip' && stateOf(theirs, id) === 'skip')
  const notSeenBy = (who, other) => [...(who?.love || [])].filter((id) => {
    const s = stateOf(other, id)
    return s === null || s === 'skip'
  })
  let nextWatch = null
  if (unseen.length) nextWatch = { id: pick(unseen, pLove), forWhom: 'both' }
  else {
    const forYou = notSeenBy(theirs, mine)
    const forThem = notSeenBy(mine, theirs)
    if (forYou.length) nextWatch = { id: pick(forYou, pLove), forWhom: 'you' }
    else if (forThem.length) nextWatch = { id: pick(forThem, pLove), forWhom: 'them' }
  }

  const withAnswers = (id) => (id == null ? null : { id, mine: stateOf(mine, id), theirs: stateOf(theirs, id) })
  return {
    bothLoved: withAnswers(bothLoved),
    split: withAnswers(split),
    nextWatch: nextWatch ? { ...withAnswers(nextWatch.id), forWhom: nextWatch.forWhom } : null
  }
}
