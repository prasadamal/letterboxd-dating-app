// "My top 10 of 2026": pick the films that could make the ten, then two at a time, tap the one you liked more,
// until the ten sort themselves out. Pure state, so the ranking can be tested with made-up players
// (tests/topTen.test.cjs).
//
// 1. Choose: twenty films in no order, twenty more on request, and any we missed. Tap the ones you want in.
// 2. Rank: the chosen films meet, and come back. An answer is never asked for twice, and never asked for when
//    earlier ones already settle it (A over B and B over C is A over C). A film beaten by ten others is out.
//    The next pair is the one whose answer settles the most, whichever way it goes.
// 3. Done: every place in the top ten is settled, by the player's own taps and nothing else.
import type { Cinema, TopFilm } from './films2026'

export const TOP = 10
/** Films on the first page, and in each "show me more". */
export const PAGE = 20
/** Indian films among the first twenty of someone outside India, a friend's own films not counted. */
export const INDIAN_ABROAD = 4
const INDIAN: Cinema[] = ['hindi', 'malayalam', 'tamil', 'telugu', 'kannada']

export type Pair = [number, number]
export type Game = {
  phase: 'choose' | 'rank' | 'done'
  /** Films on the choosing page, in the order they lie there. */
  shown: number[]
  /** The ones chosen. */
  picked: number[]
  /** On screen now, while ranking. */
  pair: Pair | null
  /** Every answer as [better, worse]. */
  answers: Pair[]
  /** The finished list, best first. */
  top: number[]
  /** Shuffles the pages: each game lays the films out its own way. */
  seed: number
  /** Started outside India (abroad.ts): films from the rest of the world come first. Missing in older games. */
  abroad?: boolean
}
export type Move =
  /** On the choosing page: in, or out again. */
  | { type: 'choose'; id: number }
  | { type: 'twenty' }
  | { type: 'go' }
  /** While ranking: this one. */
  | { type: 'pick'; id: number }
  /** Back to the choosing page. What has been answered stays answered. */
  | { type: 'films' }
  /** A film the pages were missing: chosen, and once the list is done it plays its way in. */
  | { type: 'add'; id: number }
  /** A film they added themselves, corrected: `to` takes the place of `from`, with every answer given about it. */
  | { type: 'swap'; from: number; to: number }
  /** A film they added themselves, out again. */
  | { type: 'drop'; id: number }
  /** Second thoughts about a finished list: swaps places `at` and `at - 1`. */
  | { type: 'up'; at: number }

// The choosing page -----------------------------------------------------------------------------------

function shuffle(ids: number[], seed: number) {
  const all = [...ids]
  let n = (seed >>> 0) || 1
  for (let i = all.length - 1; i > 0; i--) {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    const j = Math.floor((n / 2 ** 32) * (i + 1))
    ;[all[i], all[j]] = [all[j], all[i]]
  }
  return all
}

/**
 * The first twenty: a friend's ten if there is one, the best known film of every cinema, then the best known. Abroad,
 * only a few of them are Indian: enough for someone from India living there to find their way to the others.
 */
function firstPage(films: TopFilm[], friends: number[], abroad: boolean) {
  const byFame = [...films].sort((a, b) => b.fame - a.fame)
  const page = films.filter((f) => friends.includes(f.id))
  let indian = 0
  const add = (f: TopFilm) => {
    if (page.length >= PAGE || page.includes(f)) return
    if (INDIAN.includes(f.cinema) && ++indian > INDIAN_ABROAD && abroad) return
    page.push(f)
  }
  for (const f of byFame) if (!page.some((p) => p.cinema === f.cinema)) add(f)
  for (const f of byFame) add(f)
  return page.map((f) => f.id)
}

/** Twenty more, leaning towards the cinemas they have chosen from so far. */
function nextPage(game: Game, films: TopFilm[]) {
  const chosenFrom = new Set(films.filter((f) => game.picked.includes(f.id)).map((f) => f.cinema))
  // Abroad, one film each says little about five cinemas: until they choose from one, it's judged with the others.
  const kin = (f: TopFilm) => (game.abroad && INDIAN.includes(f.cinema) && !chosenFrom.has(f.cinema) ? INDIAN : [f.cinema])
  const score = (f: TopFilm) => {
    const like = kin(f)
    const met = films.filter((g) => like.includes(g.cinema) && game.shown.includes(g.id))
    return f.fame * ((met.filter((g) => game.picked.includes(g.id)).length + 1) / (met.length + 2))
  }
  return films
    .filter((f) => !game.shown.includes(f.id))
    .map((f) => ({ id: f.id, score: score(f) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, PAGE)
    .map((f) => f.id)
}

export function hasMore(game: Game, films: TopFilm[]) {
  return films.some((f) => !game.shown.includes(f.id))
}

/** About how many taps are left to put the chosen films in order (tests/topTen.test.cjs holds it to that). */
export function tapsLeft(game: Game) {
  const placed = new Set(game.answers.flat())
  const old = game.picked.filter((id) => placed.has(id)).length
  let taps = 0
  // A film finds its place among those before it by halving; past ten, the first tap or two often sends it home.
  for (let n = old + 1; n <= game.picked.length; n++) taps += n <= TOP ? Math.log2(n) * 1.06 : 2.6
  return Math.round(taps)
}

// What the answers already say ------------------------------------------------------------------------

type Known = { ids: number[]; beats: boolean[][]; above: number[]; below: number[] }

function known(picked: number[], answers: Pair[]): Known {
  const at = new Map(picked.map((id, i) => [id, i]))
  const n = picked.length
  const beats = picked.map(() => new Array<boolean>(n).fill(false))
  for (const [better, worse] of answers) {
    const w = at.get(better)
    const l = at.get(worse)
    if (w === undefined || l === undefined || w === l || beats[w][l] || beats[l][w]) continue
    for (let x = 0; x < n; x++) {
      if (x !== w && !beats[x][w]) continue
      for (let y = 0; y < n; y++) if (y === l || beats[l][y]) beats[x][y] = true
    }
  }
  const above = picked.map((_, i) => beats.reduce((sum, row) => sum + (row[i] ? 1 : 0), 0))
  const below = beats.map((row) => row.filter(Boolean).length)
  return { ids: picked, beats, above, below }
}

/** The most useful question left, or null when the top ten is settled. */
function nextQuestion(game: Game): Pair | null {
  const { ids, beats, above, below } = known(game.picked, game.answers)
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
      // shown gets a breather. (Weights picked by playing made-up fans: about 23 taps to put 10 films in order,
      // where no way of asking can average under 22.)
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
  const { ids, above, below } = known(game.picked, game.answers)
  ids.forEach((id, i) => {
    if (above[i] < TOP && above[i] + below[i] === ids.length - 1) places.set(above[i] + 1, id)
  })
  return places
}

// Moves -----------------------------------------------------------------------------------------------

function rank(game: Game): Game {
  const pair = nextQuestion(game)
  if (pair) return { ...game, phase: 'rank', pair }
  const { ids, above } = known(game.picked, game.answers)
  const top = ids.map((id, i) => ({ id, above: above[i] })).filter((f) => f.above < TOP).sort((a, b) => a.above - b.above).map((f) => f.id)
  return { ...game, phase: 'done', pair: null, top }
}

/** A finished list as answers: each film over the next, and the last over everything else they chose. */
function asAnswers(top: number[], picked: number[]): Pair[] {
  const rest = picked.filter((id) => !top.includes(id))
  const last = top[top.length - 1]
  return [...top.slice(1).map((id, i): Pair => [top[i], id]), ...rest.map((id): Pair => [last, id])]
}

/** The answers without a film, keeping what they said about the others through it (A over it, it over B). */
function without(id: number, answers: Pair[]): Pair[] {
  const over = answers.filter((a) => a[1] === id).map((a) => a[0])
  const under = answers.filter((a) => a[0] === id).map((a) => a[1])
  return [...answers.filter((a) => !a.includes(id)), ...over.flatMap((a) => under.map((b): Pair => [a, b]))]
}

/** `friends`: a friend's ten, laid out among the first twenty so there is something to compare. */
export function start(films: TopFilm[], friends: number[] = [], seed = 1, abroad = false): Game {
  return { phase: 'choose', shown: shuffle(firstPage(films, friends, abroad), seed), picked: [], pair: null, answers: [], top: [], seed, abroad }
}

/** The game after a move; the same game when the move makes no sense now (a second tap on a film already gone). */
export function play(game: Game, move: Move, films: TopFilm[]): Game {
  const { pair, phase, shown, picked } = game
  switch (move.type) {
    case 'choose': {
      if (phase !== 'choose' || !shown.includes(move.id)) return game
      if (!picked.includes(move.id)) return { ...game, picked: [...picked, move.id] }
      return { ...game, picked: picked.filter((id) => id !== move.id), answers: without(move.id, game.answers) }
    }
    case 'twenty':
      if (phase !== 'choose' || !hasMore(game, films)) return game
      return { ...game, shown: [...shown, ...shuffle(nextPage(game, films), game.seed + shown.length)] }
    case 'go':
      return phase === 'choose' && picked.length >= 2 ? rank(game) : game
    case 'pick': {
      if (phase !== 'rank' || !pair || !pair.includes(move.id)) return game
      const other = pair[0] === move.id ? pair[1] : pair[0]
      return rank({ ...game, answers: [...game.answers, [move.id, other]] })
    }
    case 'films':
      if (phase === 'choose') return game
      return { ...game, phase: 'choose', pair: null, top: [], answers: phase === 'done' ? asAnswers(game.top, picked) : game.answers }
    case 'add': {
      if (phase === 'rank' || picked.includes(move.id)) return game
      const next = { ...game, picked: [...picked, move.id], shown: shown.includes(move.id) ? shown : [...shown, move.id] }
      return phase === 'choose' ? next : rank({ ...next, answers: asAnswers(game.top, picked), top: [] })
    }
    case 'swap': {
      if (phase === 'rank' || move.from === move.to || !shown.includes(move.from)) return game
      // The right one is in already: the wrong one goes.
      if (picked.includes(move.to)) return play(game, { type: 'drop', id: move.from }, films)
      const now = (id: number) => (id === move.from ? move.to : id)
      return {
        ...game,
        shown: shown.filter((id) => id !== move.to).map(now),
        picked: picked.map(now),
        answers: game.answers.map(([better, worse]): Pair => [now(better), now(worse)]),
        top: game.top.map(now)
      }
    }
    case 'drop': {
      if (phase === 'rank' || !shown.includes(move.id)) return game
      const next = { ...game, shown: shown.filter((id) => id !== move.id), picked: picked.filter((id) => id !== move.id) }
      if (!picked.includes(move.id)) return next
      if (phase === 'choose') return { ...next, answers: without(move.id, game.answers) }
      // The others close up. With more than ten chosen the last place is open again, which may take a tap or two.
      const left = { ...next, top: [], answers: without(move.id, asAnswers(game.top, picked)) }
      return left.picked.length >= 2 ? rank(left) : { ...left, phase: 'choose', pair: null }
    }
    case 'up': {
      if (phase !== 'done' || move.at < 1 || move.at >= game.top.length) return game
      const top = [...game.top]
      ;[top[move.at - 1], top[move.at]] = [top[move.at], top[move.at - 1]]
      return { ...game, top, answers: asAnswers(top, picked) }
    }
  }
}
