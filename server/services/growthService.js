import { supabase } from '../supabaseClient.js'
import { findUserById, getRatingsForUsers, getChatMeta } from '../db.js'
import { AppError } from '../middleware/errors.js'
import { compareTaste, rarityWeight } from '../lib/tasteMatch.js'
import { nextStreak, displayStreak, utcDay } from '../lib/streaks.js'
import { buildIcebreakers } from '../lib/icebreakers.js'
import { publicPrompts } from '../lib/profilePrompts.js'
import { getTasteStats } from './filmService.js'
import { logger } from '../lib/logger.js'
import { getPersonalityBadges } from './personalityService.js'
import { getCommunityOdds } from './filmOddsService.js'
import { canonicalGenres } from '../lib/genres.js'
import { posterUrl } from '../lib/films/filmFeatures.js'
import { getFilmPicksForUsers } from './topFilmsService.js'
import { sharedWatchlistIds } from './watchlistService.js'

// Called after every rating; writes only on the first rating of a UTC day.
// `account`: the member's row, when the request has just read it.
export async function recordDailyActivity(userId, today = utcDay(), { account = null } = {}) {
  const { data: row, error } = account
    ? { data: account }
    : await supabase.from('users').select('streak_current, streak_best, streak_last_day, streak_freeze_day').eq('id', userId).maybeSingle()
  if (error) throw error
  const state = { current: row?.streak_current, best: row?.streak_best, lastDay: row?.streak_last_day, freezeDay: row?.streak_freeze_day }
  const next = nextStreak(state, today)
  if (!next) return displayStreak(state, today)

  const { error: writeError } = await supabase
    .from('users')
    .update({ streak_current: next.current, streak_best: next.best, streak_last_day: next.lastDay, streak_freeze_day: next.freezeDay })
    .eq('id', userId)
  if (writeError) logger.warn('streak write skipped', { message: writeError.message })
  // `saved`: the missed day the weekly freeze just covered, so the app can say so.
  return { ...displayStreak({ current: next.current, best: next.best, lastDay: next.lastDay, freezeDay: next.freezeDay }, today), saved: next.saved }
}

export async function setTasteCardPublic(userId, isPublic) {
  const { error } = await supabase.from('users').update({ taste_card_public: isPublic }).eq('id', userId)
  if (error) throw error
  return { public: isPublic }
}

function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || 'A TwoTickets member'
}

async function getFilmSummaries(ids) {
  if (!ids.length) return new Map()
  const { data, error } = await supabase.from('movies').select('id, title, year, genres, origin_language, imdb_id').in('id', ids)
  if (error) throw error
  return new Map((data || []).map((film) => [film.id, { ...film, genres: canonicalGenres(film.genres), poster_url: posterUrl(film) }]))
}

// Public, shareable taste card (/taste/<friend code>). Only what the member chose to share:
// first name, favourite, rarest liked films, top genres and counts. No photo, age, place or contact.
export async function getPublicTasteCard(code) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{4,32}$/.test(normalized)) throw new AppError('Taste card not found', 404, 'NOT_FOUND')

  const { data: user, error } = await supabase
    .from('users')
    .select('id, display_name, referral_code, taste_card_public, deleted_at, is_active, prompts, streak_best')
    .eq('referral_code', normalized)
    .maybeSingle()
  if (error) throw error
  if (!user || !user.taste_card_public || user.deleted_at || user.is_active === false) {
    throw new AppError('Taste card not found', 404, 'NOT_FOUND')
  }
  return buildTasteCard(user)
}

/**
 * The member's own card exactly as a visitor with the link would get it, whether or not it is public
 * now, so they can check it before making it public. `public` says whether the link works today.
 */
export async function getOwnTasteCardPreview(userId) {
  const { data: user, error } = await supabase
    .from('users')
    .select('id, display_name, referral_code, taste_card_public, deleted_at, is_active, prompts, streak_best')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  if (!user || user.deleted_at || user.is_active === false) throw new AppError('Taste card not found', 404, 'NOT_FOUND')
  return { public: Boolean(user.taste_card_public), card: await buildTasteCard(user) }
}

async function buildTasteCard(user) {
  const [ratings, stats] = await Promise.all([getRatingsForUsers([user.id]), getTasteStats(user.id)])
  const mine = ratings.get(user.id)
  const rarestIds = [...(mine?.love || [])]
    .sort((a, b) => rarityWeight(mine.popularity?.get(b)) - rarityWeight(mine.popularity?.get(a)))
    .slice(0, 6)
  const [films, picks] = await Promise.all([
    getFilmSummaries([...rarestIds, ...(mine?.favorite != null ? [mine.favorite] : [])]),
    getFilmPicksForUsers([user.id])
  ])

  return {
    name: firstName(user.display_name),
    code: user.referral_code,
    favorite: mine?.favorite != null ? mine.titles.get(mine.favorite) || null : null,
    rarestLiked: rarestIds.map((id) => mine.titles.get(id)),
    // Structured versions of the two above, for drawing posters.
    favoriteFilm: mine?.favorite != null ? films.get(mine.favorite) || null : null,
    rarestFilms: rarestIds.map((id) => films.get(id)).filter(Boolean),
    // Their picks: the two films they love most and the two they can't stand.
    topFilms: picks.get(user.id)?.loved || [],
    hatedFilms: picks.get(user.id)?.hated || [],
    topGenres: (stats.topGenres || []).slice(0, 3).map((g) => g.name),
    liked: stats.liked,
    disliked: stats.disliked,
    bestStreak: user.streak_best || 0,
    prompts: publicPrompts(user.prompts).slice(0, 1),
    personality: stats.personality?.ready ? stats.personality : null,
    // The stamps they pinned, or their best three: name, mark and tier only.
    stamps: stats.shownStamps || []
  }
}

// Hello ideas for a match, from shared films, favourites, prompts and films neither has rated.
export async function getIcebreakers(userId, peerId) {
  const meta = await getChatMeta(userId, peerId)
  if (!meta) throw new AppError('No conversation', 404, 'NOT_FOUND')

  const [peer, ratings, personalities, odds, bothIds] = await Promise.all([
    findUserById(peerId),
    getRatingsForUsers([userId, peerId]),
    getPersonalityBadges([userId, peerId]),
    getCommunityOdds(),
    sharedWatchlistIds(userId, peerId, 3)
  ])
  const bothFilms = await getFilmSummaries(bothIds)
  const mine = ratings.get(userId)
  const theirs = ratings.get(peerId)
  const stats = compareTaste(mine, theirs, { odds })
  const myType = personalities.get(userId)
  const theirType = personalities.get(peerId)

  return buildIcebreakers({
    sharedLoved: stats.sharedLovedTitles,
    sharedHated: stats.sharedHatedTitles,
    favorite: stats.favorite,
    sharedTop: stats.sharedTopTitles,
    sharedBottom: stats.sharedBottomTitles,
    myFavorite: mine?.favorite != null ? mine.titles.get(mine.favorite) : null,
    bothWatchlist: bothIds.map((id) => bothFilms.get(id)?.title).filter(Boolean),
    prompts: publicPrompts(peer?.prompts),
    sharedPersonality: myType && theirType && myType.key === theirType.key ? myType.name : null
  })
}
