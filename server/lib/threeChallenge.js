// Three-film friend challenges: the pure rules (pick, limits, share text). Storage is in challengeService.js.
export const THREE_FILMS = 3
export const THREE_LINK_DAYS = 30 // a link takes answers for this long
export const THREE_PER_DAY = 20 // new three-film links one member can make in 24 hours
export const RESPONSES_PER_CHALLENGE = 200 // answers one link can collect, so a leaked link can't fill the table
export const SEEN = ['love', 'hate', 'meh'] // "already rated" means seen: a "not seen" answer can't be shared

/**
 * The three film ids, in the order picked. Throws a message for people when the pick isn't three
 * different films, or when one of them has no seen answer from the member.
 * @param {unknown} raw   the request's movieIds
 * @param {Map<number,string>} myAnswers  the member's saved answers for those ids
 */
export function validateThreePick(raw, myAnswers) {
  if (!Array.isArray(raw)) throw new Error('Pick three films.')
  const ids = raw.map((v) => Number(v))
  if (ids.length !== THREE_FILMS || ids.some((id) => !Number.isSafeInteger(id) || id <= 0 || id > 2147483647)) throw new Error('Pick three films.')
  if (new Set(ids).size !== THREE_FILMS) throw new Error('Pick three different films.')
  const answers = {}
  for (const id of ids) {
    const answer = myAnswers.get(id)
    if (!SEEN.includes(answer)) throw new Error('Pick three films you have already rated.')
    answers[id] = answer
  }
  return { ids, answers }
}

export function threeShareText(titles, url) {
  return `3 films. Do we agree? ${titles.join(' · ')}\nRate my three films, no app needed 🎬\n${url}`
}

export function threeExpiry(now = new Date()) {
  return new Date(now.getTime() + THREE_LINK_DAYS * 86_400_000).toISOString()
}

export function isExpired(expiresAt, now = new Date()) {
  return Boolean(expiresAt) && new Date(expiresAt).getTime() <= now.getTime()
}
