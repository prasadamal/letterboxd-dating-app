// Film levels: the more films someone has seen and rated, the better their profile. Liked, didn't like and so-so
// count; "not seen" doesn't, so there is nothing to win by hurrying through a day.
//
// Each step gives something real: one more favourite worked out from their answers (server/lib/filmPersonality.js
// `filmFavourites`), another trait chip once the answers show one, and a finer look for their personality.
export const LEVELS = [
  { at: 0, key: 'first-reel', name: 'First Reel', emoji: '🎞️' },
  { at: 25, key: 'regular', name: 'Regular', emoji: '🍿', favourite: 'decade', gives: 'your favourite decade' },
  { at: 50, key: 'front-row', name: 'Front Row', emoji: '🎟️', finish: 'silver', favourite: 'gem', gives: 'your rarest favourite and a silver card' },
  { at: 100, key: 'film-buff', name: 'Film Buff', emoji: '🎓', finish: 'gold', favourite: 'star', gives: 'your favourite actor and a gold card' },
  { at: 250, key: 'cinephile', name: 'Cinephile', emoji: '🏆', finish: 'platinum', favourite: 'director', gives: 'your favourite director and a platinum card' },
  { at: 500, key: 'living-archive', name: 'Living Archive', emoji: '👑', finish: 'rainbow', gives: 'the rainbow card, the finest there is' }
]

const SEEN = new Set(['love', 'hate', 'meh'])

/** How many of these answers count: films they have seen. */
export const seenCount = (answers) => answers.filter((a) => SEEN.has(a.rating)).length

/**
 * The level for `count` rated films: { number, key, name, emoji, finish, count, from, next } with `next` the step
 * after it ({ name, emoji, at, left, gives }), or null at the top.
 */
export function filmLevel(count) {
  const films = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  let index = 0
  while (LEVELS[index + 1] && films >= LEVELS[index + 1].at) index += 1
  const level = LEVELS[index]
  const next = LEVELS[index + 1]
  return {
    number: index + 1,
    key: level.key,
    name: level.name,
    emoji: level.emoji,
    finish: level.finish || null,
    count: films,
    from: level.at,
    next: next ? { name: next.name, emoji: next.emoji, at: next.at, left: next.at - films, gives: next.gives } : null
  }
}

/** Which favourites a level has opened, in the order they were won. */
export const openFavourites = (level) => LEVELS.slice(0, level.number).map((l) => l.favourite).filter(Boolean)

/** What others see of a level, next to the personality: its name and look, never how many films. Nothing at the first. */
export const levelBadge = (level) => (level.number > 1 ? { key: level.key, name: level.name, emoji: level.emoji, finish: level.finish } : null)
