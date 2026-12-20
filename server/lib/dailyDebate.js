// A verdict ("you and the room agreed / disagreed") needs this many other people's liked/didn't answers.
export const MIN_VOTES_FOR_VERDICT = 20

/**
 * What sparked the debate: one film you and the room (everyone else) both liked, and one where the room
 * went the other way from you, each with the vote counts. Only films with enough other votes count; with
 * none, `enough` is false and the app says so instead of forcing a verdict. Pure; exported for tests.
 */
export function debateHighlights(films, minVotes = MIN_VOTES_FOR_VERDICT) {
  const scored = films
    .filter((f) => f.myRating === 'love' || f.myRating === 'hate')
    .map((f) => {
      const likes = f.likes - (f.myRating === 'love' ? 1 : 0)
      const dislikes = f.dislikes - (f.myRating === 'hate' ? 1 : 0)
      return { film: f, likes, dislikes, votes: likes + dislikes }
    })
    .filter((x) => x.votes >= minVotes && x.likes !== x.dislikes)
  const share = (x) => x.likes / x.votes
  const card = (x) =>
    x ? { id: x.film.id, title: x.film.title, myRating: x.film.myRating, likes: x.likes, dislikes: x.dislikes, votes: x.votes, likedPercent: Math.round(share(x) * 100) } : null
  const agreed = scored.filter((x) => x.film.myRating === 'love' && x.likes > x.dislikes).sort((a, b) => share(b) - share(a) || b.votes - a.votes)[0]
  const disagreed = scored
    .filter((x) => (x.film.myRating === 'love') !== (x.likes > x.dislikes))
    .sort((a, b) => Math.abs(share(b) - 0.5) - Math.abs(share(a) - 0.5) || b.votes - a.votes)[0]
  const mostVotes = films.reduce((m, f) => Math.max(m, (f.likes || 0) + (f.dislikes || 0)), 0)
  return { enough: scored.length > 0, minVotes, mostVotes, agreed: card(agreed), disagreed: card(disagreed) }
}

