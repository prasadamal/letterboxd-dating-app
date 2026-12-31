import { supabase } from '../supabaseClient.js'
import { findUserById, getMutualMatchRow, getRatingsForUsers, mapPublicUser } from '../db.js'
import { getBlockedUserIds } from '../safetyService.js'
import { AppError } from '../middleware/errors.js'
import { selectAll, selectAllIn } from '../lib/paging.js'
import { compareTaste, rarityWeight, rankByTaste } from '../lib/tasteMatch.js'
import { getPersonalityBadges, withPersonalities } from './personalityService.js'
import { filmsById, getFilmPicksForUsers, readTopRows, withTopFilms } from './topFilmsService.js'
import { readAnswers } from './answersService.js'
import { sharedWatchlistIds } from './watchlistService.js'
import { getCommunityOdds } from './filmOddsService.js'
import { compareHighlights, lovedBy, newTo } from '../lib/compareHighlights.js'
import { notifyUser } from './notificationService.js'
import { onSupabase, runInBackground } from '../lib/host.js'
import { databaseRateLimitStore } from '../lib/rateLimitStore.js'
import { env } from '../config/env.js'

// Film friends: compare taste with anyone, not just dating matches. Works before dating opens.
// Your friend code is your referral code, and a public taste card's address carries it, so a code only
// asks: nobody sees the other's profile, films or match until they accept.
// In film_friends a row says "user_id wants to be friends with friend_id". One row is a request; a row
// each way makes two people friends.

const areFriends = async (a, b) => (await wants(a, b)) && (await wants(b, a))

async function wants(userId, friendId) {
  const { data, error } = await supabase
    .from('film_friends')
    .select('friend_id')
    .eq('user_id', userId)
    .eq('friend_id', friendId)
    .maybeSingle()
  if (error) throw error
  return Boolean(data)
}

// A request can be turned down or taken back and made again at once, and each time would ring. The same
// person's asking rings a phone once a day. Render's one process remembers it; Supabase's many short-lived workers
// count it in the database (lib/rateLimitStore.js).
const RINGS_AGAIN_MS = 24 * 60 * 60_000
const rang = new Map() // who asked whom → when it rang, the oldest first
let sharedRings = null

async function mayRing(askerId, askedId) {
  if (onSupabase()) {
    if (!sharedRings) {
      sharedRings = databaseRateLimitStore({ name: 'friend-request', secret: env.JWT_SECRET, database: supabase })
      sharedRings.init({ windowMs: RINGS_AGAIN_MS })
    }
    return (await sharedRings.increment(`${askerId} ${askedId}`)).totalHits === 1
  }
  const now = Date.now()
  for (const [pair, at] of rang) {
    if (now - at < RINGS_AGAIN_MS) break
    rang.delete(pair)
  }
  const pair = `${askerId} ${askedId}`
  if (rang.has(pair)) return false
  rang.set(pair, now)
  return true
}

/** Tells the other person. If the count can't be read it stays quiet: the request shows in their app anyway. */
async function ring(userId, friendId, friends) {
  if (friends || (await mayRing(userId, friendId))) await notifyUser(friendId, friends ? 'friend_accepted' : 'friend_request')
}

/** Adds this side's row. When the other side's is there already, they are friends now. */
async function say(userId, friendId) {
  const { data, error } = await supabase
    .from('film_friends')
    .upsert([{ user_id: userId, friend_id: friendId, created_at: new Date().toISOString() }], { onConflict: 'user_id,friend_id', ignoreDuplicates: true })
    .select('friend_id')
  if (error) throw error
  const friends = await wants(friendId, userId)
  if (data?.length) runInBackground(ring(userId, friendId, friends))
  return { friendId, status: friends ? 'friends' : 'requested' }
}

/** Asks whoever has this code to be film friends (or accepts, if they asked first). */
export async function addFriendByCode(userId, code) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!normalized) throw new AppError('Enter a friend code', 400, 'VALIDATION_ERROR')

  const { data: friend, error } = await supabase
    .from('users')
    .select('id, deleted_at, is_active')
    .eq('referral_code', normalized)
    .maybeSingle()
  if (error) throw error
  if (!friend || friend.deleted_at || friend.is_active === false) throw new AppError('No one has that code', 404, 'NOT_FOUND')
  if (friend.id === userId) throw new AppError("That's your own code", 400, 'INVALID_TARGET')

  const blocked = await getBlockedUserIds(userId)
  if (blocked.has(friend.id)) throw new AppError('No one has that code', 404, 'NOT_FOUND')
  return say(userId, friend.id)
}

export async function acceptFriend(userId, otherId) {
  const other = await findUserById(otherId)
  const blocked = await getBlockedUserIds(userId)
  if (!other || other.deleted_at || other.is_active === false || blocked.has(otherId) || !(await wants(otherId, userId))) {
    throw new AppError('That request is no longer there', 404, 'NOT_FOUND')
  }
  return say(userId, otherId)
}

/** Ends a friendship, turns a request down, or takes one back. */
export async function removeFriend(userId, friendId) {
  // Both directions at once: with only one gone, the other person would show up as asking to be friends.
  const { error } = await supabase
    .from('film_friends')
    .delete()
    .or(`and(user_id.eq.${userId},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${userId})`)
  if (error) throw error
  return { ok: true }
}

async function friendRows(userId) {
  const [asked, askedMe] = await Promise.all([
    selectAll(() => supabase.from('film_friends').select('friend_id').eq('user_id', userId).order('friend_id')),
    selectAll(() => supabase.from('film_friends').select('user_id').eq('friend_id', userId).order('user_id'))
  ])
  const mine = new Set(asked.map((row) => row.friend_id))
  const theirs = askedMe.map((row) => row.user_id)
  const friends = theirs.filter((id) => mine.has(id))
  return { friends, requests: theirs.filter((id) => !mine.has(id)), sent: mine.size - friends.length }
}

/** Who they are friends with, asked or were asked by, and who is blocked: read once for the whole Friends page. */
export const readCircle = (userId) => Promise.all([friendRows(userId), getBlockedUserIds(userId)])

/**
 * Who asked to be film friends, with what it takes to recognise them and nothing more, and how many
 * people haven't answered this member yet (not who: a code's owner isn't named before they accept).
 */
export async function listFriendRequests(userId, circle = readCircle(userId)) {
  const [{ requests, sent }, blocked] = await circle
  const ids = requests.filter((id) => !blocked.has(id))
  if (!ids.length) return { requests: [], sent }
  const people = await selectAllIn(ids, (part) => supabase.from('users').select(PERSON_COLUMNS).in('id', part).order('id'))
  return {
    requests: people
      .filter((p) => !p.deleted_at && p.is_active !== false)
      .map(mapPublicUser)
      .map(({ id, name, photo_url }) => ({ id, name, photo_url })),
    sent
  }
}

const PERSON_COLUMNS = 'id, display_name, bio, hobbies, city, country, photo_url, verification_status, deleted_at, is_active'

/** A film friend, for the other one's app: without the age and gender, which are for Meet people. */
function friendCard(row) {
  const { age: _age, gender: _gender, ...person } = mapPublicUser(row)
  return person
}

export async function listFriends(userId, circle = readCircle(userId)) {
  const [rows, blocked] = await circle
  const ids = rows.friends.filter((id) => !blocked.has(id))
  if (!ids.length) return []

  // What each part of a friend's card needs, read once for all of them.
  const everyone = [userId, ...ids]
  const [people, answers, accounts, odds] = await Promise.all([
    selectAllIn(ids, (part) => supabase.from('users').select(PERSON_COLUMNS).in('id', part).order('id')),
    readAnswers(everyone),
    readTopRows(everyone),
    getCommunityOdds()
  ])
  const ratings = await getRatingsForUsers(everyone, { answers, accounts })
  const mine = ratings.get(userId)
  const friends = people
    .filter((p) => !p.deleted_at && p.is_active !== false)
    .map((p) => {
      const stats = compareTaste(mine, ratings.get(p.id), { odds })
      return {
        ...friendCard(p),
        score: stats.score,
        // False: nothing to go on yet (the score is only the 50% starting point), so the app shows no %.
        scored: stats.scored,
        sharedCount: stats.sharedCount,
        sharedTopIds: stats.sharedTopIds,
        sharedTopCount: stats.sharedTopCount,
        sharedBottomIds: stats.sharedBottomIds,
        sharedPickCount: stats.sharedPickCount,
        favorite: stats.favorite
      }
    })
    .sort(rankByTaste)
  return withTopFilms(await withPersonalities(friends, { accounts, answers }), { accounts })
}

async function canCompare(userId, otherId) {
  if (userId === otherId) return false
  const other = await findUserById(otherId)
  if (!other || other.deleted_at || other.is_active === false) return false
  const blocked = await getBlockedUserIds(userId)
  if (blocked.has(otherId)) return false

  if (await areFriends(userId, otherId)) return other
  return (await getMutualMatchRow(userId, otherId)) ? other : false
}

// Films one person loved that the other has said nothing about yet (unseen or unrated), rarest first. Not one they
// found so-so, picked as a favourite or as one they can't stand, or gave stars in their diary.
export function watchTogetherPicks(from, to, limit = 8) {
  if (!from) return []
  return lovedBy(from)
    .filter((id) => newTo(to, id))
    .sort((x, y) => rarityWeight(from.popularity?.get(y)) - rarityWeight(from.popularity?.get(x)))
    .slice(0, limit)
    .map((id) => from.titles?.get(id) || String(id))
}

export async function compareWith(userId, otherId) {
  const other = await canCompare(userId, otherId)
  if (!other) throw new AppError('You can compare taste with your film friends and matches', 404, 'NOT_FOUND')

  const [ratings, personalities, odds, picks, bothWatchlistIds] = await Promise.all([
    getRatingsForUsers([userId, otherId]),
    getPersonalityBadges([userId, otherId]),
    getCommunityOdds(),
    getFilmPicksForUsers([userId, otherId]),
    sharedWatchlistIds(userId, otherId)
  ])
  const mine = ratings.get(userId)
  const theirs = ratings.get(otherId)
  const lead = compareHighlights(mine, theirs, odds)
  const leadIds = [lead.bothLoved, lead.split, lead.nextWatch].filter(Boolean).map((h) => h.id)
  const [bothFilms, matchRow, leadFilms] = await Promise.all([
    filmsById(bothWatchlistIds),
    getMutualMatchRow(userId, otherId),
    leadIds.length ? filmsById(leadIds) : new Map()
  ])
  // Each lead film with both answers; one whose film can't be found is left out rather than shown blank.
  const withFilm = (h) => (h && leadFilms.get(h.id) ? { ...h, film: leadFilms.get(h.id) } : null)
  const stats = compareTaste(mine, theirs, { odds })
  const myFavorite = mine?.favorite != null ? mine.titles?.get(mine.favorite) || null : null

  return {
    person: { ...friendCard(other), personality: personalities.get(otherId) },
    myPersonality: personalities.get(userId),
    score: stats.score,
    sharedCount: stats.sharedCount,
    conflicts: stats.conflicts,
    sharedLoved: stats.sharedLovedTitles,
    sharedHated: stats.sharedHatedTitles,
    theirFavorite: stats.favorite,
    myFavorite,
    // Shared picks (films you both love most, films you both can't stand), films one loves and the other
    // can't stand (something to argue about), and why you match, in plain words.
    sharedTopIds: stats.sharedTopIds,
    sharedBottomIds: stats.sharedBottomIds,
    pickClashes: stats.pickClashTitles,
    reasons: stats.reasons,
    confidence: stats.confidence,
    scored: stats.scored,
    // A match can turn a shared film into a chat invite; a film friend can share it another way.
    isMatch: Boolean(matchRow),
    theirTopFilms: picks.get(otherId)?.loved || [],
    myTopFilms: picks.get(userId)?.loved || [],
    theirHatedFilms: picks.get(otherId)?.hated || [],
    myHatedFilms: picks.get(userId)?.hated || [],
    // "Turn your watchlist into a date": films you both saved to watch (only the overlap, never the rest).
    bothWatchlist: bothWatchlistIds.map((id) => bothFilms.get(id)).filter(Boolean),
    // What the comparison leads with: one both loved, one split, one to watch next (null when none).
    highlights: { bothLoved: withFilm(lead.bothLoved), split: withFilm(lead.split), nextWatch: withFilm(lead.nextWatch) },
    watchTogether: {
      // "They loved these and you haven't rated them" — and the other way round.
      forYou: watchTogetherPicks(theirs, mine),
      forThem: watchTogetherPicks(mine, theirs)
    }
  }
}
