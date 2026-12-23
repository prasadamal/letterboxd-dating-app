// "My top 10 of 2026": two films at a time, tap the one you liked more, until the ten sort themselves out.
// Pure state, so the ranking can be tested with made-up players (tests/topTen.test.cjs).
//
// 1. Meet: two new films each time. Ones the player hasn't seen are swapped for others. Every answer also
//    counts for the ranking.
// 2. Rank: the films they have seen come back against each other. An answer is never asked for twice, and
//    never asked for when earlier ones already settle it (A over B and B over C is A over C). A film beaten
//    by ten others is out. The next pair is the one whose answer settles the most, whichever way it goes.
// 3. Done: every place in the top ten is settled, by the player's own taps and nothing else.
import type { TopFilm } from './films2026'

export const TOP = 10
/** Films to meet before ranking: enough for a top ten that means something, few enough for a bus ride. */
export const FIRST_AIM = 16
const MORE = 8
/** With ten or more seen, this many unseen ones in a row means there are no more worth asking about. */
const DRY_SPELL = 8

export type Pair = [number, number]
export type Game = {
  phase: 'meet' | 'rank' | 'done'
  /** On screen now; null when done. */
  pair: Pair | null
  /** Films shown so far, in order: each is met once. */
  shown: number[]
  seen: number[]
  unseen: number[]
  /** Every answer as [better, worse]. */
  answers: Pair[]
  /** How many seen films to stop meeting at. */
  aim: number
  dry: number
  /** Films to meet first: a friend's ten, so there is something to compare. */
  first: number[]
  /** The finished list, best first. */
  top: number[]
}
export type Move =
  | { type: 'pick'; id: number }
  | { type: 'unseen'; ids: number[] }
  | { type: 'enough' }
  | { type: 'more' }
  /** A film the list was missing: it plays its way in. */
  | { type: 'add'; id: number }
  /** Second thoughts about a finished list: swaps places `at` and `at - 1`. */
  | { type: 'up'; at: number }

// The order in which films are met ------------------------------------------------------------------

/** The next film to ask about: likely to have been seen, going by its fame and by what they've seen so far. */
function nextNew(game: Game, films: TopFilm[], skip: number[] = []): number | null {
  const met = new Set([...game.shown, ...skip])
  const waiting = game.first.find((id) => !met.has(id) && films.some((f) => f.id === id))
  if (waiting !== undefined) return waiting
  const cinemaOf = new Map(films.map((f) => [f.id, f.cinema]))
  const tally = new Map<string, { seen: number; asked: number }>()
  for (const [list, seen] of [[game.seen, 1], [game.unseen, 0]] as const) {
    for (const id of list) {
      const cinema = cinemaOf.get(id)
      if (!cinema) continue
      const t = tally.get(cinema) || { seen: 0, asked: 0 }
      tally.set(cinema, { seen: t.seen + seen, asked: t.asked + 1 })
    }
  }
  let best: number | null = null
  let bestScore = -1
  for (const f of films) {
    if (met.has(f.id)) continue
    const t = tally.get(f.cinema) || { seen: 0, asked: 0 }
    const score = f.fame * ((t.seen + 1) / (t.asked + 2))
    if (score > bestScore) {
      best = f.id
      bestScore = score
    }
  }
  return best
}

// What the answers already say ------------------------------------------------------------------------

type Known = { ids: number[]; beats: boolean[][]; above: number[]; below: number[] }

function known(seen: number[], answers: Pair[]): Known {
  const at = new Map(seen.map((id, i) => [id, i]))
  const n = seen.length
  const beats = seen.map(() => new Array<boolean>(n).fill(false))
  for (const [better, worse] of answers) {
    const w = at.get(better)
    const l = at.get(worse)
    if (w === undefined || l === undefined || w === l || beats[w][l] || beats[l][w]) continue
    for (let x = 0; x < n; x++) {
      if (x !== w && !beats[x][w]) continue
      for (let y = 0; y < n; y++) if (y === l || beats[l][y]) beats[x][y] = true
    }
  }
  const above = seen.map((_, i) => beats.reduce((sum, row) => sum + (row[i] ? 1 : 0), 0))
  const below = beats.map((row) => row.filter(Boolean).length)
  return { ids: seen, beats, above, below }
}

/** The most useful question left, or null when the top ten is settled. */
function nextQuestion(game: Game): Pair | null {
  const { ids, beats, above, below } = known(game.seen, game.answers)
  const n = ids.length
  const alive = ids.map((_, i) => above[i] < TOP)
  const last: number[] = game.pair || []
  let best: Pair | null = null
  let bestScore = -Infinity
  // How many open questions "a over b" would close, itself included.
  const closes = (a: number, b: number) => {
    let sum = 0
    for (let x = 0; x < n; x++) {
      if (!alive[x] || (x !== a && !beats[x][a])) continue
      for (let y = 0; y < n; y++) if ((y === b || beats[b][y]) && !beats[x][y]) sum++
    }
    return sum
  }
  for (let i = 0; i < n; i++) {
    if (!alive[i]) continue
    for (let j = i + 1; j < n; j++) {
      if (!alive[j] || beats[i][j] || beats[j][i]) continue
      // Films with much the same record so far make the closest calls, and the top matters most; a film just
      // shown gets a breather. (Weights picked by playing made-up fans: about 39 taps to rank 16 films, where
      // no way of asking can average under 35.)
      const apart = Math.abs(above[i] - below[i] - above[j] + below[j])
      const again = (last.includes(ids[i]) ? 1 : 0) + (last.includes(ids[j]) ? 1 : 0)
      const score = Math.min(closes(i, j), closes(j, i)) - apart * 3 - (above[i] + above[j]) * 2 - again * 0.5
      if (score > bestScore) {
        best = [ids[i], ids[j]]
        bestScore = score
      }
    }
  }
  return best
}

/** Places already certain: place (1 to 10) → film. */
export function settled(game: Game): Map<number, number> {
  const places = new Map<number, number>()
  if (game.phase === 'done') game.top.forEach((id, i) => places.set(i + 1, id))
  if (game.phase !== 'rank') return places
  const { ids, above, below } = known(game.seen, game.answers)
  ids.forEach((id, i) => {
    if (above[i] < TOP && above[i] + below[i] === ids.length - 1) places.set(above[i] + 1, id)
  })
  return places
}

// Moves -----------------------------------------------------------------------------------------------

function rank(game: Game): Game {
  const pair = nextQuestion(game)
  if (pair) return { ...game, phase: 'rank', pair }
  const { ids, above } = known(game.seen, game.answers)
  const top = ids.map((id, i) => ({ id, above: above[i] })).filter((f) => f.above < TOP).sort((a, b) => a.above - b.above).map((f) => f.id)
  return { ...game, phase: 'done', pair: null, top }
}

/** Puts new films on screen, keeping `keep` (still unanswered) if there is one; ranks when there are none left. */
function meet(game: Game, films: TopFilm[], keep: number[] = []): Game {
  if (!keep.length && (game.seen.length >= game.aim || (game.seen.length >= TOP && game.dry >= DRY_SPELL))) return rank(game)
  const pair = [...keep]
  const shown = [...game.shown]
  while (pair.length < 2) {
    const id = nextNew({ ...game, shown }, films, pair)
    if (id === null) break
    shown.push(id)
    pair.push(id)
  }
  // The last new film meets one they've already seen.
  if (pair.length === 1) {
    const { ids, above, below } = known(game.seen, game.answers)
    const other = ids.map((id, i) => ({ id, off: Math.abs(above[i] - below[i]) })).sort((a, b) => a.off - b.off)[0]
    if (other) pair.push(other.id)
  }
  if (pair.length < 2) return rank({ ...game, shown, unseen: [...game.unseen, ...pair] })
  return { ...game, phase: 'meet', shown, pair: [pair[0], pair[1]] }
}

/** A finished list as answers: each film over the next, and the last over everything else they've seen. */
function asAnswers(top: number[], seen: number[]): Pair[] {
  const rest = seen.filter((id) => !top.includes(id))
  const last = top[top.length - 1]
  return [...top.slice(1).map((id, i): Pair => [top[i], id]), ...rest.map((id): Pair => [last, id])]
}

export function start(films: TopFilm[], first: number[] = []): Game {
  return meet({ phase: 'meet', pair: null, shown: [], seen: [], unseen: [], answers: [], aim: FIRST_AIM, dry: 0, first, top: [] }, films)
}

/** The game after a move; the same game when the move makes no sense now (a second tap on a film already gone). */
export function play(game: Game, move: Move, films: TopFilm[]): Game {
  const { pair, phase } = game
  switch (move.type) {
    case 'pick': {
      if (!pair || !pair.includes(move.id)) return game
      const other = pair[0] === move.id ? pair[1] : pair[0]
      const seen = [...game.seen, ...pair.filter((id) => !game.seen.includes(id))]
      const next: Game = { ...game, seen, answers: [...game.answers, [move.id, other]], dry: 0 }
      return phase === 'meet' ? meet(next, films) : rank(next)
    }
    case 'unseen': {
      const ids = (pair || []).filter((id) => move.ids.includes(id) && !game.seen.includes(id))
      if (phase !== 'meet' || !pair || !ids.length) return game
      const next: Game = { ...game, unseen: [...game.unseen, ...ids], dry: game.dry + ids.length }
      // With enough seen and a long dry spell, the film still on screen isn't worth holding out for either.
      const over = next.seen.length >= TOP && next.dry >= DRY_SPELL
      const keep = over ? [] : pair.filter((id) => !ids.includes(id) && !game.seen.includes(id))
      const dropped = over ? pair.filter((id) => !ids.includes(id) && !game.seen.includes(id)) : []
      return meet(dropped.length ? { ...next, shown: next.shown.filter((id) => !dropped.includes(id)) } : next, films, keep)
    }
    case 'enough': {
      if (phase !== 'meet' || !pair || game.seen.length < 2) return game
      // Not answered, so not counted either way: they can still come up in "more".
      return rank({ ...game, shown: game.shown.filter((id) => !pair.includes(id) || game.seen.includes(id)) })
    }
    case 'more':
      if (phase !== 'done' || !hasMore(game, films)) return game
      return meet({ ...game, answers: asAnswers(game.top, game.seen), aim: game.seen.length + MORE, dry: 0, top: [] }, films)
    case 'add': {
      if (phase !== 'done' || game.seen.includes(move.id)) return game
      return rank({
        ...game,
        answers: asAnswers(game.top, game.seen),
        seen: [...game.seen, move.id],
        unseen: game.unseen.filter((id) => id !== move.id),
        shown: game.shown.includes(move.id) ? game.shown : [...game.shown, move.id],
        top: []
      })
    }
    case 'up': {
      if (phase !== 'done' || move.at < 1 || move.at >= game.top.length) return game
      const top = [...game.top]
      ;[top[move.at - 1], top[move.at]] = [top[move.at], top[move.at - 1]]
      return { ...game, top, answers: asAnswers(top, game.seen) }
    }
  }
}

export function hasMore(game: Game, films: TopFilm[]) {
  return nextNew(game, films) !== null
}
