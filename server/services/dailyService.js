import { supabase } from '../supabaseClient.js'
import { filmLevel } from '../lib/filmLevel.js'
import { env } from '../config/env.js'
import { getDailyMovies, getPublicDailyMovies } from '../db.js'
import { selectAllIn } from '../lib/paging.js'
import { canonicalGenres } from '../lib/genres.js'
import { displayStreak, utcDay } from '../lib/streaks.js'
import { utcDayNumber } from '../lib/dailyMovies.js'
import { posterUrl } from '../lib/films/filmFeatures.js'
import { filmsOfSet, getDailySet } from './dailySetService.js'
import { debateHighlights } from '../lib/dailyDebate.js'

// Daily #1 is 2026-10-01; the number goes up by one every UTC day, the same for everyone.
const FIRST_DAILY = utcDayNumber(new Date('2026-10-01T00:00:00Z'))
export const dailyNumber = (date = new Date()) => utcDayNumber(date) - FIRST_DAILY + 1

const MIN_VOTES_FOR_HIGHLIGHT = 4

export function likedPercent(likes, dislikes) {
  const votes = likes + dislikes
  return votes ? Math.round((likes / votes) * 100) : null
}

// Counting everyone's answers is the heaviest question of the day, and every member asks it about the same ten films. Once
// a crowd has answered them, half a minute changes no percentage anyone could notice, so then one count serves everybody.
// While few have answered, each answer shows, and counting them costs nothing: they are counted afresh.
export const CROWD = 1000
export const CROWD_TTL_MS = 30_000
let crowd = { key: null, count: null, until: 0 }
let counting = { key: null, answer: null }

async function count(movieIds) {
  const readAt = Date.now()
  const rows = await selectAllIn(movieIds, (ids) =>
    supabase.from('movie_rating_stats').select('movie_id, likes, dislikes, not_seen, so_so').in('movie_id', ids).order('movie_id')
  )
  const counts = new Map(rows.map((r) => [r.movie_id, { likes: r.likes || 0, dislikes: r.dislikes || 0, notSeen: r.not_seen || 0, soSo: r.so_so || 0 }]))
  let answers = 0
  for (const c of counts.values()) answers += c.likes + c.dislikes + c.notSeen + c.soSo
  // A count of a few answers is never kept, so it holds the member's own already.
  return answers >= CROWD ? { counts, readAt } : { counts, readAt: Infinity }
}

/** How everyone has rated these films so far: { counts: Map<movieId, { likes, dislikes, notSeen, soSo }>, readAt }. */
export async function communityCounts(movieIds) {
  const key = movieIds.join()
  if (crowd.key === key && crowd.until > Date.now()) return crowd.count
  // Somebody is counting already. If it is a crowd's count, it serves everybody who asks meanwhile.
  if (counting.key === key) {
    const made = await counting.answer.catch(() => null)
    if (made && made.readAt !== Infinity) return made
  }
  const answer = count(movieIds).then((made) => {
    if (made.readAt !== Infinity) crowd = { key, count: made, until: Date.now() + CROWD_TTL_MS }
    return made
  })
  counting = { key, answer }
  try {
    return await answer
  } finally {
    if (counting.answer === answer) counting = { key: null, answer: null }
  }
}

/** For tests: the next call counts again. */
export function forgetCommunityCounts() {
  crowd = { key: null, count: null, until: 0 }
}

const COUNTED_AS = { love: 'likes', hate: 'dislikes', skip: 'notSeen', meh: 'soSo' }

/** Everyone's answers about one film, with the member's own when it came after they were counted. */
export function countsWithMine(counts = { likes: 0, dislikes: 0, notSeen: 0, soSo: 0 }, mine, readAt) {
  const kind = COUNTED_AS[mine?.rating]
  if (!kind || !(Date.parse(mine.rated_at) > readAt)) return counts
  return { ...counts, [kind]: counts[kind] + 1 }
}

// Today's unrated films with the crowd's verdict so far (the app reveals it after you swipe).
export async function getDailyMoviesWithCommunity(userId) {
  return withCommunity(await getDailyMovies(userId))
}

// The same for someone trying today's films before making an account.
export async function getPublicDailyWithCommunity() {
  return withCommunity(await getPublicDailyMovies())
}

async function withCommunity(movies) {
  if (!movies.length) return []
  // Counted for the whole day's ten, whichever of them this member still has to answer: so one count serves everybody.
  const day = (await getDailySet()).movie_ids || []
  const ids = movies.map((m) => m.id)
  const { counts } = await communityCounts(ids.every((id) => day.includes(id)) ? day : ids)
  return movies.map((movie) => {
    const c = counts.get(movie.id) || { likes: 0, dislikes: 0 }
    return {
      ...movie,
      genres: canonicalGenres(movie.genres),
      community: { likedPercent: likedPercent(c.likes, c.dislikes), votes: c.likes + c.dislikes }
    }
  })
}

const SQUARE = { love: '🟩', hate: '🟥', meh: '🟨', skip: '⬜' }

// The address at the end of a shared grid: the web version (host and path, e.g. ariyoo.app/twotickets).
function shareHost() {
  try {
    const url = new URL(env.SHARE_PUBLIC_URL || 'https://ariyoo.app/twotickets')
    return `${url.host}${url.pathname.replace(/\/$/, '')}`
  } catch {
    return 'ariyoo.app/twotickets'
  }
}

// Pure summary of a finished (or partly played) day; exported for tests.
export function summarizeDay({ films, number, streak = 0 }) {
  let agreed = 0
  let comparable = 0
  for (const film of films) {
    if (film.myRating !== 'love' && film.myRating !== 'hate') continue
    // The crowd without you: your own vote is already in the counts.
    const likes = film.likes - (film.myRating === 'love' ? 1 : 0)
    const dislikes = film.dislikes - (film.myRating === 'hate' ? 1 : 0)
    if (likes === dislikes) continue
    comparable += 1
    if ((film.myRating === 'love') === likes > dislikes) agreed += 1
  }

  const voted = films.filter((f) => f.likes + f.dislikes >= MIN_VOTES_FOR_HIGHLIGHT)
  const byCloseness = [...voted].sort((a, b) => Math.abs(a.likedPercent - 50) - Math.abs(b.likedPercent - 50))
  const byLikes = [...voted].sort((a, b) => b.likedPercent - a.likedPercent)
  const pick = (film) => (film ? { id: film.id, title: film.title, likedPercent: film.likedPercent } : null)

  const played = films.filter((f) => f.myRating).length
  const grid = films.map((f) => SQUARE[f.myRating] || '⬛').join('')
  const lines = [`TwoTickets Daily #${number} 🎬`, grid]
  const extras = []
  if (comparable) extras.push(`Agreed with the crowd on ${agreed}/${comparable}`)
  if (streak >= 2) extras.push(`🔥 ${streak}`)
  if (extras.length) lines.push(extras.join(' · '))
  lines.push(shareHost())

  return {
    number,
    played,
    total: films.length,
    complete: films.length > 0 && played === films.length,
    agreed,
    comparable,
    mostDivisive: pick(byCloseness[0]),
    crowdFavourite: pick(byLikes[0]),
    debate: debateHighlights(films),
    shareText: lines.join('\n')
  }
}

// Their film level, from a count alone; null when it can't be read, as the day's results matter more.
async function levelOf(userId) {
  const { count, error } = await supabase
    .from('user_ratings')
    .select('movie_id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .in('rating', ['love', 'hate', 'meh'])
  return error ? null : filmLevel(count)
}

// Today's ten films with your verdicts and everyone's, plus a shareable result line.
// `account`: the member's row, when the request has just read it.
export async function getDailyResults(userId, now = new Date(), { account = null } = {}) {
  const day = utcDay(now)
  const batchQuery = () =>
    supabase.from('daily_batches').select('movie_ids').eq('user_id', userId).eq('day', day).eq('seq', 0).maybeSingle()

  let { data: batch, error } = await batchQuery()
  if (error) throw error
  if (!batch) {
    await getDailyMovies(userId) // creates today's batch
    ;({ data: batch, error } = await batchQuery())
    if (error) throw error
  }
  const ids = batch?.movie_ids || []

  const [movies, mine, { counts, readAt }, userRow, level] = await Promise.all([
    ids.length ? filmsOfSet(ids) : [],
    selectAllIn(ids, (part) =>
      supabase
        .from('user_ratings')
        .select('movie_id, rating, rated_at')
        .eq('user_id', userId)
        .gte('rated_at', `${day}T00:00:00.000Z`)
        .in('movie_id', part)
        .order('movie_id')
    ),
    communityCounts(ids),
    account ? { data: account } : supabase.from('users').select('streak_current, streak_best, streak_last_day, streak_freeze_day').eq('id', userId).maybeSingle(),
    levelOf(userId)
  ])
  if (userRow.error) throw userRow.error

  const byId = new Map(movies.map((m) => [m.id, m]))
  const my = new Map(mine.map((r) => [r.movie_id, r]))
  const films = ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((m) => {
      const c = countsWithMine(counts.get(m.id), my.get(m.id), readAt)
      return {
        id: m.id,
        title: m.title,
        year: m.year,
        genres: canonicalGenres(m.genres),
        origin_language: m.origin_language,
        poster_url: posterUrl(m),
        myRating: my.get(m.id)?.rating || null,
        likes: c.likes,
        dislikes: c.dislikes,
        notSeen: c.notSeen,
        likedPercent: likedPercent(c.likes, c.dislikes)
      }
    })

  const streak = displayStreak(
    { current: userRow.data?.streak_current, best: userRow.data?.streak_best, lastDay: userRow.data?.streak_last_day, freezeDay: userRow.data?.streak_freeze_day },
    day
  )
  return { day, ...summarizeDay({ films, number: dailyNumber(now), streak: streak.current }), streak, level, films }
}
