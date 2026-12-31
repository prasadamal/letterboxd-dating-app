import { shouldCountSwipe, shouldNotifyMatch, swipeKind } from './lib/swipeIdempotency.js'
import { supabase } from './supabaseClient.js'
import {
  buildTasteLines,
  computeCompatibilityFromMaps,
  findUserById,
  getMutualMatchRow,
  getRatingsForUsers,
  isChatOpen,
  mapPublicUser,
  orderedMatchUsers
} from './db.js'
import { assertDatingLaunched } from './platformService.js'
import { getBlockedUserIds } from './safetyService.js'
import { assertMatchmakingReady } from './services/profileService.js'
import { passesDiscoveryFilters } from './services/discoveryPrefs.js'
import { notifyUser } from './services/notificationService.js'
import { logger } from './lib/logger.js'
import { rankByTaste } from './lib/tasteMatch.js'
import { rankDeck } from './lib/deckRanking.js'
import { getCommunityOdds } from './services/filmOddsService.js'
import { selectAll, selectAllIn } from './lib/paging.js'
import { genderQueryValues, isAdult, isMutualInterest } from './lib/datingEligibility.js'
import { sameCountry } from './lib/regionLaunch.js'
import { isPlusActive } from './lib/plus.js'
import { publicPrompts } from './lib/profilePrompts.js'
import { withPersonalities } from './services/personalityService.js'
import { hatedIdsOf, topIdsOf, withTopFilms } from './services/topFilmsService.js'
import { withFreshFriendCode } from './lib/friendCode.js'

const CARD_COLUMNS = 'id, display_name, bio, hobbies, city, age, country, gender, photo_url, verification_status, prompts'
const POOL_COLUMNS = 'id, age, country, gender, interested_in, last_active_at, created_at'

function datingOff() {
  const error = new Error('Dating is switched off. Turn it on in Settings to meet people.')
  error.code = 'DATING_OFF'
  return error
}

function ageNeeded() {
  const error = new Error('Add your age before meeting people. TwoTickets is 18+.')
  error.code = 'PROFILE_INCOMPLETE'
  error.details = { missing: ['age'] }
  return error
}

/** Still a member, dating, with a finished profile and a known age, and each is someone the other wants to meet. */
function canBeMet(status, self, other) {
  return Boolean(
    other && !other.deleted_at && other.is_active !== false && other.dating_enabled && other.matchmaking_enabled &&
    isAdult(other) && isMutualInterest(self, other) && inDatingArea(status, self, other)
  )
}

// Decks stay within one country: before the global launch for a country that opened on its own, and always
// while People can be limited to DATING_COUNTRIES (anywhere unless that is set).
function inDatingArea(status, self, other) {
  return !status.regionOnly || sameCountry(self.country, other.country)
}

async function getSwipeMap(userId) {
  const rows = await selectAll(() =>
    supabase.from('user_swipes').select('target_id, action').eq('swiper_id', userId).order('id')
  )
  return new Map(rows.map((row) => [row.target_id, row.action]))
}

// Returns the match and whether this call created it (so only the creator sends notifications).
async function createMutualMatch(userId, peerId) {
  const existing = await getMutualMatchRow(userId, peerId)
  if (existing) return { row: existing, created: false }

  const [ratings, odds] = await Promise.all([getRatingsForUsers([userId, peerId]), getCommunityOdds()])
  const stats = computeCompatibilityFromMaps(ratings.get(userId), ratings.get(peerId), odds)

  const [userA, userB] = await orderedMatchUsers(userId, peerId)
  const { data, error } = await supabase
    .from('matches')
    .insert({
      user_a: userA,
      user_b: userB,
      compatibility: stats.score,
      shared_loves: stats.sharedLove || 0,
      shared_hates: stats.sharedHate || 0,
      conflicts: stats.conflicts || 0,
      chat_unlocked: false,
      user_a_intro_sent: false,
      user_b_intro_sent: false
    })
    .select('*')
    .single()

  // Both people liking at the same moment race to insert the same pair; the loser reads the winner's row.
  if (error?.code === '23505') return { row: await getMutualMatchRow(userId, peerId), created: false }
  if (error) throw error
  return { row: data, created: true }
}

// Writes the decision only if it changes something. Conditional writes make two identical requests
// arriving together resolve to one write and one 'repeat'.
async function saveSwipe(userId, targetId, action, attempt = 0) {
  const { data: existing, error: readError } = await supabase
    .from('user_swipes')
    .select('action')
    .eq('swiper_id', userId)
    .eq('target_id', targetId)
    .maybeSingle()
  if (readError) throw readError

  const kind = swipeKind(existing?.action, action)
  if (kind === 'repeat') return kind
  const now = new Date().toISOString()

  const { data, error } =
    kind === 'new'
      ? await supabase
          .from('user_swipes')
          .upsert({ swiper_id: userId, target_id: targetId, action, created_at: now }, { onConflict: 'swiper_id,target_id', ignoreDuplicates: true })
          .select('swiper_id')
      : await supabase
          .from('user_swipes')
          .update({ action, created_at: now })
          .eq('swiper_id', userId)
          .eq('target_id', targetId)
          .eq('action', existing.action)
          .select('swiper_id')
  if (error) throw error
  if (data?.length) return kind
  // Another request wrote first: look again once and decide from what is saved now.
  return attempt ? 'repeat' : saveSwipe(userId, targetId, action, 1)
}

export async function recordSwipe(userId, targetId, action) {
  if (userId === targetId) throw new Error('Invalid swipe target')
  if (!['like', 'pass'].includes(action)) throw new Error('Invalid swipe action')

  const self = await findUserById(userId)
  const target = await findUserById(targetId)
  if (!self) throw new Error('User not found')

  if (!self.dating_enabled) throw datingOff()
  const status = await assertDatingLaunched(self)
  await assertMatchmakingReady(userId)
  if (!isAdult(self)) throw ageNeeded()

  // Only people this member's own deck could show. One answer for all the others: a reason would tell anyone who has a
  // member's id whether they are dating, who they want to meet, where they live, or that they blocked them.
  const blocked = await getBlockedUserIds(userId)
  if (blocked.has(targetId) || !canBeMet(status, self, target)) throw new Error('This person isn’t available right now.')

  const kind = await saveSwipe(userId, targetId, action)
  if (shouldCountSwipe(kind)) await bumpSwipeStats(userId, action)

  let matched = false
  let matchRow = null

  if (action === 'like') {
    const { data: reverse, error: reverseError } = await supabase
      .from('user_swipes')
      .select('action')
      .eq('swiper_id', targetId)
      .eq('target_id', userId)
      .maybeSingle()

    if (reverseError) throw reverseError
    if (reverse?.action === 'like') {
      const { row, created } = await createMutualMatch(userId, targetId)
      matchRow = row
      matched = true
      if (shouldNotifyMatch({ matched, created })) {
        await Promise.all([
          notifyUser(userId, 'new_match', { peerId: targetId }),
          notifyUser(targetId, 'new_match', { peerId: userId })
        ])
      }
    }
  }

  return { ok: true, matched, matchId: matchRow?.id || null }
}

async function bumpSwipeStats(userId, action) {
  const { data, error: readError } = await supabase
    .from('user_deck_stats')
    .select('swipes_total, likes_total, passes_total')
    .eq('user_id', userId)
    .maybeSingle()

  if (readError && readError.code !== 'PGRST116') {
    logger.warn('deck stats read skipped', { message: readError.message })
    return
  }

  const base = data || { swipes_total: 0, likes_total: 0, passes_total: 0 }
  const { error } = await supabase.from('user_deck_stats').upsert({
    user_id: userId,
    swipes_total: base.swipes_total + 1,
    likes_total: base.likes_total + (action === 'like' ? 1 : 0),
    passes_total: base.passes_total + (action === 'pass' ? 1 : 0),
    updated_at: new Date().toISOString()
  })

  if (error) logger.warn('deck stats write skipped', { message: error.message })
}

// What a profile card shows: the person, then what you two agree on. Their full lists stay private.
function tasteCardFields(candidate, stats) {
  const lines = buildTasteLines(stats, candidate.display_name)
  return {
    ...mapPublicUser(candidate),
    score: stats.score,
    sharedCount: stats.sharedCount,
    sharedLoved: stats.sharedLovedTitles.slice(0, 12),
    sharedHated: stats.sharedHatedTitles.slice(0, 12),
    conflicts: stats.conflicts,
    // Their all-time favourite and how it relates to you ('same' | 'you_liked' | 'you_disliked' | 'not_rated').
    favorite: stats.favorite,
    prompts: publicPrompts(candidate.prompts),
    tasteSummary: stats.summary,
    likedLine: lines.likedLine,
    dislikedLine: lines.dislikedLine,
    // Shared picks lead the match: films you both love most and films you both can't stand (ids, your
    // order first), and how many in all.
    sharedTopIds: stats.sharedTopIds || [],
    sharedTopCount: stats.sharedTopCount || 0,
    sharedBottomIds: stats.sharedBottomIds || [],
    sharedPickCount: stats.sharedPickCount || 0,
    // Why you match, in plain words (picks first), and how sure the score is: 'low' | 'medium' | 'high'.
    reasons: stats.reasons || [],
    confidence: stats.confidence || 'low',
    scored: stats.scored !== false
  }
}

// Everyone who could appear in the deck, light columns only. With each member's picks when the columns exist.
async function readDeckPool(userId, self) {
  const build = (columns) => () =>
    supabase
      .from('users')
      .select(columns)
      .neq('id', userId)
      .is('deleted_at', null)
      // Only people with a name and a photo, whom the inactivity job has not paused.
      .eq('matchmaking_enabled', true)
      .eq('dating_enabled', true)
      .eq('is_active', true)
      .in('gender', genderQueryValues(self))
      .order('id')
  for (const picks of [', top_movie_ids, hated_movie_ids, favorite_movie_id', ', top_movie_ids, favorite_movie_id']) {
    try {
      return await selectAll(build(`${POOL_COLUMNS}${picks}`))
    } catch (error) {
      if (error?.code !== '42703') throw error
    }
  }
  return selectAll(build(POOL_COLUMNS))
}

// Candidates scored per request. The rest of the pool is still counted, and swiping moves new people in.
const DECK_SCORING_POOL = 300

export async function getDatingDeckWithMeta(userId, limit = 1) {
  const self = await findUserById(userId)
  if (!self) throw new Error('User not found')
  if (!self.dating_enabled) throw datingOff()
  const status = await assertDatingLaunched(self)
  await assertMatchmakingReady(userId)

  const [blocked, swipes] = await Promise.all([getBlockedUserIds(userId), getSwipeMap(userId)])
  const prefs = self.discovery_prefs || {}
  const plus = isPlusActive(self)
  // Plus: hide people below a chosen taste match (score is only known after scoring, so it filters the shortlist).
  const minScore = plus ? Number(prefs.minScore) || 0 : 0

  // Light columns for the whole pool; full profiles only for the people we actually score.
  const candidates = await readDeckPool(userId, self)

  const eligible = candidates.filter(
    (candidate) =>
      !blocked.has(candidate.id) &&
      !swipes.has(candidate.id) &&
      isMutualInterest(self, candidate) &&
      inDatingArea(status, self, candidate) &&
      passesDiscoveryFilters(candidate, prefs)
  )

  const byId = new Map(eligible.map((candidate) => [candidate.id, candidate]))
  // Who gets scored: people who share your picks (films you both love most or both can't stand) first,
  // then the most recently active.
  const myTop = new Set(topIdsOf(self))
  const myBottom = new Set(hatedIdsOf(self))
  const favouritesInCommon = new Map(
    eligible.map((candidate) => [
      candidate.id,
      topIdsOf(candidate).filter((id) => myTop.has(id)).length + hatedIdsOf(candidate).filter((id) => myBottom.has(id)).length
    ])
  )
  const shortlistIds = [...eligible]
    .sort(
      (a, b) =>
        favouritesInCommon.get(b.id) - favouritesInCommon.get(a.id) ||
        String(b.last_active_at || '').localeCompare(String(a.last_active_at || ''))
    )
    .slice(0, DECK_SCORING_POOL)
    .map((candidate) => candidate.id)

  const since = new Date(Date.now() - 14 * 86_400_000).toISOString()
  const [profiles, ratings, odds, likedMe, incoming, deckStats] = await Promise.all([
    selectAllIn(shortlistIds, (ids) => supabase.from('users').select(CARD_COLUMNS).in('id', ids).order('id')),
    getRatingsForUsers([userId, ...shortlistIds]),
    getCommunityOdds(),
    // Who already liked you: they are certain to like you back.
    selectAllIn(shortlistIds, (ids) =>
      supabase.from('user_swipes').select('swiper_id').eq('target_id', userId).eq('action', 'like').in('swiper_id', ids).order('swiper_id')
    ),
    // Likes each candidate received lately: flooded profiles are shown a little less.
    selectAllIn(shortlistIds, (ids) =>
      supabase.from('user_swipes').select('target_id').eq('action', 'like').gte('created_at', since).in('target_id', ids).order('target_id')
    ),
    selectAllIn(shortlistIds, (ids) =>
      supabase.from('user_deck_stats').select('user_id, swipes_total, likes_total').in('user_id', ids).order('user_id')
    )
  ])
  const selfMap = ratings.get(userId)
  const likedYou = new Set(likedMe.map((r) => r.swiper_id))
  const pending = new Map()
  for (const r of incoming) pending.set(r.target_id, (pending.get(r.target_id) || 0) + 1)
  const stats = new Map(deckStats.map((r) => [r.user_id, r]))
  const daysSince = (iso) => (iso ? Math.max(0, (Date.now() - new Date(iso).getTime()) / 86_400_000) : undefined)

  const scored = profiles
    .map((candidate) => {
      const match = computeCompatibilityFromMaps(selfMap, ratings.get(candidate.id), odds)
      const light = byId.get(candidate.id) || {}
      return {
        card: tasteCardFields(candidate, match),
        id: candidate.id,
        score: match.score,
        alpha: match.alpha,
        beta: match.beta,
        sharedTop: match.sharedPickCount || 0,
        topLinks: match.topLinkCount || 0,
        likedYou: likedYou.has(candidate.id),
        likes: stats.get(candidate.id)?.likes_total || 0,
        swipes: stats.get(candidate.id)?.swipes_total || 0,
        pendingLikes: pending.get(candidate.id) || 0,
        daysSinceActive: daysSince(light.last_active_at),
        daysSinceJoined: daysSince(light.created_at)
      }
    })
    .filter((entry) => entry.score >= minScore)

  // Two-sided ranking: favourites in common first, taste (sampled, so promising-but-unproven people get
  // seen), likely to like you back, active lately, not already flooded with likes (lib/deckRanking.js).
  // Same order all day; every fifth card, counted over all the viewer has answered, is a wildcard.
  const ranked = rankDeck(scored, `${userId}:${new Date().toISOString().slice(0, 10)}`, swipes.size)
    .slice(0, limit)
    // A wildcard is a random card (any taste, any cinema); apps may label it.
    .map((entry) => (entry.wildcard ? { ...entry.card, wildcard: true } : entry.card))
  const deck = await withTopFilms(await withPersonalities(ranked))

  const { data: statsRow } = await supabase
    .from('user_deck_stats')
    .select('swipes_total, likes_total, passes_total')
    .eq('user_id', userId)
    .maybeSingle()

  return {
    deck,
    meta: {
      swipedCount: swipes.size,
      remainingInPool: eligible.length,
      discoveryPrefs: prefs,
      regionOnly: status.regionOnly,
      plus,
      stats: statsRow || { swipes_total: swipes.size, likes_total: 0, passes_total: 0 }
    }
  }
}

export async function getMutualMatches(userId) {
  await assertDatingLaunched(await findUserById(userId))

  const blocked = await getBlockedUserIds(userId)

  const rows = await selectAll(() =>
    supabase
      .from('matches')
      .select('*')
      .or(`user_a.eq.${userId},user_b.eq.${userId}`)
      .order('updated_at', { ascending: false })
      .order('id')
  )

  const peerIds = rows
    .map((row) => (row.user_a === userId ? row.user_b : row.user_a))
    .filter((peerId) => !blocked.has(peerId))

  if (!peerIds.length) return []

  const users = await selectAllIn(peerIds, (ids) =>
    supabase
      .from('users')
      .select(CARD_COLUMNS)
      .in('id', ids)
      .is('deleted_at', null)
      .eq('is_active', true)
      .order('id')
  )

  const [ratings, odds] = await Promise.all([getRatingsForUsers([userId, ...peerIds]), getCommunityOdds()])
  const selfMap = ratings.get(userId)
  const byId = new Map((users || []).map((row) => [row.id, row]))

  const matches = rows
    .map((row) => {
      const peerId = row.user_a === userId ? row.user_b : row.user_a
      const candidate = byId.get(peerId)
      if (!candidate) return null

      const stats = computeCompatibilityFromMaps(selfMap, ratings.get(peerId), odds)
      return {
        ...tasteCardFields(candidate, stats),
        matchId: row.id,
        chatUnlocked: isChatOpen(row),
        introPending: !isChatOpen(row)
      }
    })
    .filter(Boolean)
  return withTopFilms(await withPersonalities(matches))
}

// People who liked you and are waiting for your answer. Everyone sees the count; Plus sees who they are.
export async function getLikesYou(userId) {
  const self = await findUserById(userId)
  if (!self) throw new Error('User not found')
  const status = await assertDatingLaunched(self)
  if (!self.dating_enabled) return { count: 0, plus: isPlusActive(self), profiles: [] }

  const [blocked, swipes] = await Promise.all([getBlockedUserIds(userId), getSwipeMap(userId)])
  const incoming = await selectAll(() =>
    supabase.from('user_swipes').select('swiper_id, created_at').eq('target_id', userId).eq('action', 'like').order('id')
  )
  const pendingIds = incoming.map((row) => row.swiper_id).filter((id) => !blocked.has(id) && !swipes.has(id))
  if (!pendingIds.length) return { count: 0, plus: isPlusActive(self), profiles: [] }

  const people = await selectAllIn(pendingIds, (ids) =>
    supabase
      .from('users')
      .select(`${CARD_COLUMNS}, interested_in, dating_enabled, matchmaking_enabled`)
      .in('id', ids)
      .is('deleted_at', null)
      .eq('is_active', true)
      .order('id')
  )
  // The same people a like can go to: a like that can't be returned is not counted.
  const visible = people.filter((p) => canBeMet(status, self, p))
  const plus = isPlusActive(self)
  if (!plus) return { count: visible.length, plus, profiles: [] }

  const [ratings, odds] = await Promise.all([getRatingsForUsers([userId, ...visible.map((p) => p.id)]), getCommunityOdds()])
  const selfMap = ratings.get(userId)
  const profiles = await withTopFilms(
    await withPersonalities(visible.map((p) => tasteCardFields(p, computeCompatibilityFromMaps(selfMap, ratings.get(p.id), odds))).sort(rankByTaste))
  )
  return { count: profiles.length, plus, profiles }
}

export async function undoLastSwipe(userId) {
  await assertDatingLaunched(await findUserById(userId))
  await assertMatchmakingReady(userId)

  const { data: swipe, error } = await supabase
    .from('user_swipes')
    .select('target_id, action, created_at')
    .eq('swiper_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw error
  if (!swipe) {
    const missing = new Error('Nothing to undo')
    missing.code = 'NO_SWIPE'
    throw missing
  }

  if (swipe.action === 'like') {
    const match = await getMutualMatchRow(userId, swipe.target_id)
    if (match) {
      const locked = new Error('A match cannot be undone')
      locked.code = 'MATCH_LOCKED'
      throw locked
    }
  }

  const { error: deleteError } = await supabase
    .from('user_swipes')
    .delete()
    .eq('swiper_id', userId)
    .eq('target_id', swipe.target_id)

  if (deleteError) throw deleteError
  return { ok: true, targetId: swipe.target_id, action: swipe.action }
}

export async function getReferralInfo(userId, { account = null } = {}) {
  const user = account || (await findUserById(userId))
  if (!user) throw new Error('User not found')

  let code = user.referral_code
  if (!code) {
    // Accounts created before friend codes existed get one the first time it is needed.
    code = await withFreshFriendCode(async (fresh) => {
      const { error } = await supabase.from('users').update({ referral_code: fresh }).eq('id', userId)
      if (error) throw error
      return fresh
    })
  }

  const { count, error } = await supabase
    .from('users')
    .select('*', { count: 'exact', head: true })
    .eq('referred_by', userId)

  if (error) throw error

  return {
    code,
    referrals: count || 0,
    shareMessage: `Join TwoTickets with my code ${code} — match through movie taste.`
  }
}

export async function applyReferralCode(userId, code) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!normalized) throw new Error('Referral code required')
  if (normalized.length > 32) throw new Error('Invalid referral code')

  const { data: referrer, error } = await supabase
    .from('users')
    .select('id')
    .eq('referral_code', normalized)
    .eq('is_active', true)
    .is('deleted_at', null)
    .maybeSingle()

  if (error) throw error
  if (!referrer) throw new Error('Invalid referral code')
  if (referrer.id === userId) throw new Error('You cannot use your own code')

  // Whoever invited them did it once: a code typed later doesn't move the invitation to somebody else.
  const { data: thanked, error: updateError } = await supabase
    .from('users')
    .update({ referred_by: referrer.id })
    .eq('id', userId)
    .is('referred_by', null)
    .select('id')
  if (updateError) throw updateError
  if (!thanked?.length) throw new Error('You already used an invite code.')
  return { ok: true }
}
