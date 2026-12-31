import { supabase } from './supabaseClient.js'
import { notifyUser } from './services/notificationService.js'
import { broadcastChatEvent, chatChannelName } from './services/realtimeService.js'
import { runInBackground } from './lib/host.js'
import { AppError } from './middleware/errors.js'
import { movieCatalog } from './movieCatalog.js'
import { pendingDailyMovies } from './lib/dailyMovies.js'
import { getDailySet, slotInfo } from './services/dailySetService.js'
import { filmDetails, posterUrl, wikidataFacts } from './lib/films/filmFeatures.js'
import { getFilmPicksForUsers, hatedIdsOf, readTopRows, topIdsOf } from './services/topFilmsService.js'
import { mapLimit, selectAll, selectAllIn } from './lib/paging.js'
import { compareTaste } from './lib/tasteMatch.js'
import { normalizeInterestedIn } from './lib/datingEligibility.js'
import { publicPrompts } from './lib/profilePrompts.js'
import { displayStreak } from './lib/streaks.js'
import { plusSummary } from './lib/plus.js'
import { canonicalGenres } from './lib/genres.js'
import { filmRowsById } from './services/filmCatalogueService.js'

function formatMovieLabel(movie) {
  return `${movie.title} (${movie.year})`
}

export const DAILY_MOVIE_COUNT = Number(process.env.DAILY_MOVIE_COUNT || 10)

export async function getRatingsForUsers(userIds) {
  if (!userIds.length) return new Map()

  // Paged and chunked: a few hundred active users already exceed the 1000-row response cap.
  // "Haven't seen" answers and the film's details feed matching too (lib/tasteMatch.js). For one person the
  // films come along with the answers. For several they'd come along again with every person who answered them
  // (3 MB for one deck of 300 people), so only the answers are read and the films come from the shared list.
  const several = new Set(userIds).size > 1
  const answers = await selectAllIn(userIds, (ids) =>
    supabase
      .from('user_ratings')
      .select(several ? 'user_id, rating, movie_id' : 'user_id, rating, movie_id, movies(id, title, year, popularity, genres, origin_language, tags)')
      .in('user_id', ids)
      .in('rating', ['love', 'hate', 'meh', 'skip'])
      .order('user_id')
      .order('movie_id')
  )
  const films = several ? await filmRowsById(answers.map((row) => row.movie_id)) : null

  const byUser = new Map()
  const bucketFor = (userId) => {
    if (!byUser.has(userId)) {
      byUser.set(userId, {
        love: new Set(),
        hate: new Set(),
        meh: new Set(),
        skip: new Set(),
        stars: new Map(),
        films: new Map(),
        labels: { love: [], hate: [] },
        titles: new Map(),
        popularity: new Map()
      })
    }
    return byUser.get(userId)
  }
  for (const row of answers) {
    const bucket = bucketFor(row.user_id)
    const film = films ? films.get(row.movie_id) : row.movies
    const label = film ? formatMovieLabel(film) : String(row.movie_id)
    bucket.titles.set(row.movie_id, label)
    // The same object for everyone who answered this film (never change it): its features are worked out once.
    if (film) bucket.films.set(row.movie_id, film)
    if (film?.popularity != null) bucket.popularity.set(row.movie_id, film.popularity)
    if (row.rating === 'love') {
      bucket.love.add(row.movie_id)
      bucket.labels.love.push(label)
    }
    if (row.rating === 'hate') {
      bucket.hate.add(row.movie_id)
      bucket.labels.hate.push(label)
    }
    if (row.rating === 'meh') bucket.meh.add(row.movie_id)
    if (row.rating === 'skip') bucket.skip.add(row.movie_id)
  }

  // Diary stars (1–10) shade agreement; the latest entry for a film wins.
  const diary = await selectAllIn(userIds, (ids) =>
    supabase
      .from('diary_entries')
      .select('user_id, movie_id, stars, watched_on')
      .in('user_id', ids)
      .not('stars', 'is', null)
      .order('user_id')
      .order('watched_on')
  )
  for (const row of diary) bucketFor(row.user_id).stars.set(row.movie_id, row.stars)

  // Each person's picks lead the match (see lib/tasteMatch.js): the two films they love most (`top`, the
  // first also their favourite) and the two they can't stand (`bottom`). Rows from before the picks
  // only have the favourite, which then counts as the film they love most.
  const rows = await readTopRows(userIds)
  const pickIds = new Set()
  for (const row of rows) {
    const top = topIdsOf(row)
    const bottom = hatedIdsOf(row)
    if (!top.length && !bottom.length) continue
    const bucket = bucketFor(row.id)
    bucket.top = top
    bucket.bottom = bottom
    bucket.favorite = top[0] ?? null
    for (const id of [...top, ...bottom]) pickIds.add(id)
  }
  if (pickIds.size) {
    const byId = await filmRowsById(pickIds, { fromList: several })
    for (const bucket of byUser.values()) {
      for (const id of [...(bucket.top || []), ...(bucket.bottom || [])]) {
        const film = byId.get(id)
        if (!film) continue
        bucket.titles.set(id, formatMovieLabel(film))
        if (!bucket.films.has(id)) bucket.films.set(id, film)
        if (film.popularity != null) bucket.popularity.set(id, film.popularity)
      }
      // Films removed from the catalog drop out of the picks.
      if (bucket.top) {
        bucket.top = bucket.top.filter((id) => byId.has(id))
        bucket.favorite = bucket.top[0] ?? null
      }
      if (bucket.bottom) bucket.bottom = bucket.bottom.filter((id) => byId.has(id))
    }
  }

  return byUser
}

// Fields another member may see. Never add email, referral code or account state here.
export function mapPublicUser(row, taste = { loved: [], hated: [] }) {
  return {
    id: row.id,
    name: row.display_name,
    age: row.age ?? null,
    city: row.city ?? '',
    country: row.country ?? '',
    gender: row.gender ?? null,
    bio: row.bio ?? '',
    hobbies: row.hobbies ?? [],
    avatar_url: row.photo_url || null,
    photo_url: row.photo_url || null,
    verification_status: row.verification_status === 'verified' ? 'verified' : 'unverified',
    loved: taste.loved,
    hated: taste.hated
  }
}

export function mapUserRow(row, taste = { loved: [], hated: [] }) {
  return {
    id: row.id,
    email: row.email,
    name: row.display_name,
    // Null when the member never gave one: Settings asks for it before dates can be turned on.
    age: row.age ?? null,
    city: row.city ?? '',
    country: row.country ?? '',
    gender: row.gender ?? null,
    bio: row.bio ?? '',
    hobbies: row.hobbies ?? [],
    avatar_url: row.photo_url || null,
    photo_url: row.photo_url || null,
    referral_code: row.referral_code || null,
    email_verified: Boolean(row.email_verified_at),
    google_connected: Boolean(row.google_sub),
    apple_connected: Boolean(row.apple_sub),
    profile_completion: row.profile_completion ?? 0,
    matchmaking_enabled: Boolean(row.matchmaking_enabled),
    discovery_prefs: row.discovery_prefs || {},
    interested_in: normalizeInterestedIn(row.interested_in, row.gender),
    dating_enabled: row.dating_enabled !== false,
    prompts: publicPrompts(row.prompts),
    streak: displayStreak({ current: row.streak_current, best: row.streak_best, lastDay: row.streak_last_day, freezeDay: row.streak_freeze_day }),
    plus: plusSummary(row),
    taste_card_public: Boolean(row.taste_card_public),
    verification_status: row.verification_status || 'unverified',
    verified_at: row.verified_at || null,
    loved: taste.loved,
    hated: taste.hated
  }
}

export function buildTasteLines(result, candidateName = 'They') {
  const loved = result?.sharedLovedTitles?.slice(0, 2) || []
  const hated = result?.sharedHatedTitles?.slice(0, 2) || []
  return {
    likedLine: loved.length ? `${candidateName} liked ${loved.join(' and ')} like you` : null,
    dislikedLine: hated.length ? `${candidateName} didn't like ${hated.join(' and ')} like you` : null
  }
}

export function ensureUserProfile(user) {
  const { password_hash: _passwordHash, password: _password, ...safe } = user
  return {
    ...safe,
    loved: user.loved || [],
    hated: user.hated || []
  }
}

export async function findUserByEmail(email) {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('email', String(email).trim().toLowerCase())
    .maybeSingle()

  if (error) throw error
  return data
}

export async function findUserById(id) {
  const { data, error } = await supabase.from('users').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data
}

export async function getUserProfile(userId) {
  const user = await findUserById(userId)
  if (!user || user.deleted_at) return null

  const [ratings, movie, filmPicks] = await Promise.all([
    getRatingsForUsers([userId]),
    user.favorite_movie_id ? getMovieById(user.favorite_movie_id) : null,
    getFilmPicksForUsers([userId])
  ])
  const bucket = ratings.get(userId)
  const taste = bucket?.labels || { love: [], hate: [] }
  // `title` stays the "Title (Year)" label older clients show; the rest lets the app draw a poster.
  const favorite = user.favorite_movie_id
    ? {
        id: user.favorite_movie_id,
        title: bucket?.titles?.get(user.favorite_movie_id) || (movie ? formatMovieLabel(movie) : null),
        name: movie?.title || null,
        year: movie?.year || null,
        genres: canonicalGenres(movie?.genres)
      }
    : null
  const picks = filmPicks.get(userId)
  return { ...mapUserRow(user, { loved: taste.love, hated: taste.hate }), favorite, topFilms: picks?.loved || [], hatedFilms: picks?.hated || [] }
}

export async function findUserByGoogleSub(sub) {
  const { data, error } = await supabase.from('users').select('*').eq('google_sub', String(sub)).maybeSingle()
  if (error) throw error
  return data
}

export async function findUserByAppleSub(sub) {
  const { data, error } = await supabase.from('users').select('*').eq('apple_sub', String(sub)).maybeSingle()
  // 42703, no such column: the server is newer than the database (migration 20261225140000_apple_sign_in.sql).
  if (error?.code === '42703') throw new AppError('Apple sign-in isn’t set up yet.', 503, 'APPLE_NOT_CONFIGURED')
  if (error) throw error
  return data
}

export async function createUser(payload) {
  const { data, error } = await supabase
    .from('users')
    .insert(payload)
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function updateUserProfile(userId, updates) {
  const { data, error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', userId)
    .select('*')
    .single()

  if (error) throw error
  return data
}

async function ratedMovieIdsSince(userId, sinceIso) {
  const { data, error } = await supabase
    .from('user_ratings')
    .select('movie_id')
    .eq('user_id', userId)
    .gte('rated_at', sinceIso)

  if (error) throw error
  return new Set((data || []).map((row) => row.movie_id))
}

export async function getMovieById(id) {
  const { data, error } = await supabase.from('movies').select('*').eq('id', Number(id)).maybeSingle()
  if (error) throw error
  return data
}

export async function getDailyMovies(userId) {
  const day = new Date().toISOString().slice(0, 10)

  const { data: batch, error: batchError } = await supabase
    .from('daily_batches')
    .select('movie_ids')
    .eq('user_id', userId)
    .eq('day', day)
    .eq('seq', 0)
    .maybeSingle()

  if (batchError) throw batchError

  // Everyone gets the same ten today, one from each slot (see lib/films/dailyPicker.js).
  const set = await getDailySet(day)
  const slots = slotInfo(set)
  const withSlot = (movie) => ({ ...movie, poster_url: posterUrl(movie), details: filmDetails(movie), ...(slots.has(movie.id) ? { slot: slots.get(movie.id) } : {}) })

  const ids = batch?.movie_ids?.length ? batch.movie_ids : set.movie_ids || []
  if (!batch?.movie_ids?.length && ids.length) {
    const { error: insertError } = await supabase.from('daily_batches').insert({ user_id: userId, day, seq: 0, movie_ids: ids })
    // Two screens opening at once both try to create today's batch; the second one reads the first's.
    if (insertError?.code === '23505') return getDailyMovies(userId)
    if (insertError) throw insertError
  }
  if (!ids.length) return []

  const { data: movies, error } = await supabase.from('movies').select('*').in('id', ids)
  if (error) throw error
  const order = new Map(ids.map((id, index) => [id, index]))
  const sorted = (movies || []).sort((a, b) => order.get(a.id) - order.get(b.id)).map(withSlot)
  const ratedToday = await ratedMovieIdsSince(userId, `${day}T00:00:00.000Z`)
  return pendingDailyMovies(sorted, ratedToday)
}

// Today's ten for someone without an account (the welcome page's "Swipe today's films"): the same set as
// everyone's, in the same order, with nothing about any member. It writes nothing but the day's set on its
// first use, as a member's first visit of the day would.
export async function getPublicDailyMovies() {
  const day = new Date().toISOString().slice(0, 10)
  const set = await getDailySet(day)
  const ids = set?.movie_ids || []
  if (!ids.length) return []
  const slots = slotInfo(set)
  const { data: movies, error } = await supabase.from('movies').select('*').in('id', ids)
  if (error) throw error
  const order = new Map(ids.map((id, index) => [id, index]))
  return (movies || [])
    .sort((a, b) => order.get(a.id) - order.get(b.id))
    .map((movie) => ({ ...movie, poster_url: posterUrl(movie), details: filmDetails(movie), ...(slots.has(movie.id) ? { slot: slots.get(movie.id) } : {}) }))
}

/** Saves the member's answer for one film. */
export async function rateMovie(userId, movieId, reaction) {
  if (reaction === 'skip') {
    // "Haven't seen": recorded so it isn't offered again today and feeds "watch together", never the
    // liked-or-not part of the match. ('meh', "seen it, so-so", is saved like an opinion below.)
    const { error: skipError } = await supabase.from('user_ratings').upsert(
      {
        user_id: userId,
        movie_id: movieId,
        rating: 'skip',
        rated_at: new Date().toISOString()
      },
      { onConflict: 'user_id,movie_id' }
    )
    if (skipError) throw skipError
    return
  }

  const { error } = await supabase.from('user_ratings').upsert(
    {
      user_id: userId,
      movie_id: movieId,
      rating: reaction,
      rated_at: new Date().toISOString()
    },
    { onConflict: 'user_id,movie_id' }
  )

  if (error) throw error
}

/** The member's saved answer for one film ('love' | 'hate' | 'meh' | 'skip'), or null. */
export async function getUserRating(userId, movieId) {
  const { data, error } = await supabase.from('user_ratings').select('rating').eq('user_id', userId).eq('movie_id', movieId).maybeSingle()
  if (error) throw error
  return data?.rating ?? null
}

/** Removes the member's answer for one film (undo of a fresh answer). Removing nothing is fine. */
export async function deleteUserRating(userId, movieId) {
  const { error } = await supabase.from('user_ratings').delete().eq('user_id', userId).eq('movie_id', movieId)
  if (error) throw error
}

// Scoring lives in lib/tasteMatch.js (shared likes + shared dislikes on films both people rated).
export function computeCompatibilityFromMaps(userMap, candidateMap, odds) {
  const result = compareTaste(userMap, candidateMap, { odds })
  return { ...result, summary: tasteSummaryFrom(result) }
}

function tasteSummaryFrom(result) {
  const parts = []
  if (result.sharedLovedTitles.length) parts.push(`Loved: ${result.sharedLovedTitles.slice(0, 2).join(' · ')}`)
  if (result.sharedHatedTitles.length) parts.push(`Disliked: ${result.sharedHatedTitles.slice(0, 2).join(' · ')}`)
  return parts.join(' · ') || 'No films in common yet.'
}

export function buildTasteSummary(userLabels, candidateLabels) {
  const sharedLoved = (candidateLabels?.love || [])
    .filter((title) => (userLabels?.love || []).includes(title))
    .slice(0, 2)
  const sharedHated = (candidateLabels?.hate || [])
    .filter((title) => (userLabels?.hate || []).includes(title))
    .slice(0, 2)

  const parts = []
  if (sharedLoved.length) parts.push(`Loved: ${sharedLoved.join(' · ')}`)
  if (sharedHated.length) parts.push(`Disliked: ${sharedHated.join(' · ')}`)

  return parts.join(' · ') || 'Different taste, but worth a conversation.'
}

export async function orderedMatchUsers(a, b) {
  return a < b ? [a, b] : [b, a]
}

export async function getMutualMatchRow(userId, peerId) {
  const [userA, userB] = await orderedMatchUsers(userId, peerId)
  const { data, error } = await supabase
    .from('matches')
    .select('*')
    .eq('user_a', userA)
    .eq('user_b', userB)
    .maybeSingle()

  if (error) throw error
  return data
}

async function getOrCreateConversation(matchId) {
  const { data: existing, error: findError } = await supabase
    .from('conversations')
    .select('*')
    .eq('match_id', matchId)
    .maybeSingle()

  if (findError) throw findError
  if (existing) return existing

  const { data, error } = await supabase.from('conversations').insert({ match_id: matchId }).select('*').single()
  // Both people opening (or messaging) a new match at once race to create it; the loser reads the winner's row.
  if (error?.code === '23505') {
    const { data: winner, error: rereadError } = await supabase.from('conversations').select('*').eq('match_id', matchId).single()
    if (rereadError) throw rereadError
    return winner
  }
  if (error) throw error
  return data
}

// A match stops being a conversation once either side blocks the other or deletes their account.
async function isChatClosed(userId, peerId) {
  const peer = await findUserById(peerId)
  if (!peer || peer.deleted_at || peer.is_active === false) return true

  const { data, error } = await supabase
    .from('blocks')
    .select('blocker_id')
    .or(`and(blocker_id.eq.${userId},blocked_id.eq.${peerId}),and(blocker_id.eq.${peerId},blocked_id.eq.${userId})`)
    .limit(1)

  if (error) throw error
  return (data || []).length > 0
}

/**
 * Open once both have said hello. The flag is written in a step of its own after the second hello; if that step was
 * lost, both were told "you already sent your hello" for ever.
 */
export function isChatOpen(match) {
  return Boolean(match && (match.chat_unlocked || (match.user_a_intro_sent && match.user_b_intro_sent)))
}

export async function getChatMeta(userId, peerId) {
  if (await isChatClosed(userId, peerId)) return null
  const match = await getMutualMatchRow(userId, peerId)
  if (!match) return null
  const conversation = await getOrCreateConversation(match.id)
  const [userA] = await orderedMatchUsers(userId, peerId)
  const viewerIsA = userId === userA
  const viewerIntroSent = Boolean(viewerIsA ? match.user_a_intro_sent : match.user_b_intro_sent)
  const peerIntroSent = Boolean(viewerIsA ? match.user_b_intro_sent : match.user_a_intro_sent)
  const chatUnlocked = isChatOpen(match)
  return {
    conversationId: conversation.id,
    realtimeChannel: chatChannelName(conversation.id),
    chatUnlocked,
    introPending: !chatUnlocked && !viewerIntroSent,
    waitingOnPeer: !chatUnlocked && viewerIntroSent && !peerIntroSent,
    viewerIntroSent,
    peerIntroSent
  }
}

export const MESSAGE_PAGE = 200

export async function getMessagesBetween(userId, peerId, options = {}) {
  if (await isChatClosed(userId, peerId)) return []
  const match = await getMutualMatchRow(userId, peerId)
  if (!match) return []

  const conversation = await getOrCreateConversation(match.id)

  // Full history would hit the row cap and drop the newest messages; load the latest page instead.
  let query = supabase.from('messages').select('id, sender_id, body, created_at, read_at').eq('conversation_id', conversation.id)

  // `before`: the page of older messages that ends just before that time (the app's "Show earlier").
  query = options.since
    ? query.gt('created_at', options.since).order('created_at', { ascending: true }).limit(500)
    : options.before
      ? query.lt('created_at', options.before).order('created_at', { ascending: false }).limit(MESSAGE_PAGE)
      : query.order('created_at', { ascending: false }).limit(MESSAGE_PAGE)

  const { data, error } = await query

  if (error) throw error

  const rows = options.since ? data || [] : (data || []).reverse()
  return rows.map((row) => ({
    id: row.id,
    from_user_id: row.sender_id,
    to_user_id: row.sender_id === userId ? peerId : userId,
    text: row.body,
    created_at: row.created_at,
    read_at: row.read_at
  }))
}

export async function markMessagesRead(userId, peerId) {
  if (await isChatClosed(userId, peerId)) return 0
  const match = await getMutualMatchRow(userId, peerId)
  if (!match) return 0

  const conversation = await getOrCreateConversation(match.id)
  const now = new Date().toISOString()

  const { data, error } = await supabase
    .from('messages')
    .update({ read_at: now })
    .eq('conversation_id', conversation.id)
    .neq('sender_id', userId)
    .is('read_at', null)
    .select('id')

  if (error) throw error
  const count = (data || []).length
  if (count) {
    runInBackground(broadcastChatEvent(conversation.id, 'read'))
  }
  return count
}

export async function sendMessage(userId, peerId, text) {
  if (await isChatClosed(userId, peerId)) {
    const error = new Error('This conversation is no longer available.')
    error.code = 'CHAT_CLOSED'
    throw error
  }

  const match = await getMutualMatchRow(userId, peerId)
  if (!match) {
    const error = new Error('You can only message mutual matches.')
    error.code = 'NO_MATCH'
    throw error
  }

  const conversation = await getOrCreateConversation(match.id)
  const [userA, userB] = await orderedMatchUsers(userId, peerId)
  const isUserA = userId === userA

  const introFlag = isUserA ? 'user_a_intro_sent' : 'user_b_intro_sent'
  // While chat is locked each person gets one hello. Claim it with a conditional update before the
  // message is written, so two quick sends can't both pass a check made on an earlier read.
  let claimedHello = false
  if (!isChatOpen(match)) {
    const { data: claimed, error: claimError } = await supabase
      .from('matches')
      .update({ [introFlag]: true, updated_at: new Date().toISOString() })
      .eq('id', match.id)
      .eq('chat_unlocked', false)
      .eq(introFlag, false)
      .select('id')
    if (claimError) throw claimError
    claimedHello = (claimed || []).length > 0
    if (!claimedHello) {
      // Either the hello was already sent, or the other person's reply just unlocked the chat.
      const fresh = await getMutualMatchRow(userId, peerId)
      if (!isChatOpen(fresh)) {
        const error = new Error('You already sent your hello. Chat unlocks after they reply once.')
        error.code = 'INTRO_LIMIT'
        throw error
      }
    }
  }

  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversation.id,
      sender_id: userId,
      body: text
    })
    .select('id, sender_id, body, created_at')
    .single()

  if (error) {
    // The hello wasn't written: give the slot back so they can try again.
    if (claimedHello) await supabase.from('matches').update({ [introFlag]: false }).eq('id', match.id).then(() => null, () => null)
    throw error
  }

  // Set only this person's hello flag (two hellos sent at the same moment must not overwrite each other),
  // and bump updated_at on every message so active chats sort first.
  const touched = { updated_at: new Date().toISOString() }
  if (claimedHello) touched[introFlag] = true
  const { data: flags, error: flagError } = await supabase
    .from('matches')
    .update(touched)
    .eq('id', match.id)
    .select('user_a_intro_sent, user_b_intro_sent, chat_unlocked')
    .single()
  if (flagError) throw flagError
  if (!flags.chat_unlocked && flags.user_a_intro_sent && flags.user_b_intro_sent) {
    const { error: unlockError } = await supabase.from('matches').update({ chat_unlocked: true }).eq('id', match.id)
    if (unlockError) throw unlockError
  }

  // Push and realtime are best-effort and must not slow down or fail the send itself.
  // No message text in the push payload: it passes through Expo, Apple and Google servers.
  runInBackground(notifyUser(peerId, 'new_message', { fromUserId: userId }))

  const message = {
    id: data.id,
    from_user_id: data.sender_id,
    to_user_id: peerId,
    text: data.body,
    created_at: data.created_at,
    read_at: null
  }

  runInBackground(broadcastChatEvent(conversation.id, 'message'))

  return message
}

export async function getConversationsForUser(userId) {
  const matches = await selectAll(() =>
    supabase
      .from('matches')
      .select('id, user_a, user_b, compatibility, chat_unlocked, user_a_intro_sent, user_b_intro_sent, updated_at')
      .or(`user_a.eq.${userId},user_b.eq.${userId}`)
      .order('updated_at', { ascending: false })
      .order('id')
  )
  if (!matches.length) return []

  const blockRows = await selectAll(() =>
    supabase
      .from('blocks')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)
      .order('blocker_id')
      .order('blocked_id')
  )

  const blocked = new Set()
  for (const row of blockRows) {
    if (row.blocker_id === userId) blocked.add(row.blocked_id)
    if (row.blocked_id === userId) blocked.add(row.blocker_id)
  }

  const peerOf = (match) => (match.user_a === userId ? match.user_b : match.user_a)
  const peerIds = matches.map(peerOf).filter((peerId) => !blocked.has(peerId))
  if (!peerIds.length) return []

  const users = await selectAllIn(peerIds, (ids) =>
    supabase
      .from('users')
      .select('id, display_name, photo_url, age')
      .in('id', ids)
      .is('deleted_at', null)
      .eq('is_active', true)
      .order('id')
  )
  const byId = new Map(users.map((u) => [u.id, u]))
  const visible = matches.filter((match) => byId.has(peerOf(match)))

  const conversations = await selectAllIn(
    visible.map((match) => match.id),
    (ids) => supabase.from('conversations').select('id, match_id').in('match_id', ids).order('id')
  )
  const conversationByMatch = new Map(conversations.map((row) => [row.match_id, row.id]))

  // Two small indexed queries per conversation (latest message, unread count), a few conversations at a time.
  const details = await mapLimit(visible, 8, async (match) => {
    const conversationId = conversationByMatch.get(match.id)
    if (!conversationId) return { last: null, unread: 0 }
    const [latest, unread] = await Promise.all([
      supabase
        .from('messages')
        .select('body, created_at, sender_id')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', conversationId)
        .neq('sender_id', userId)
        .is('read_at', null)
    ])
    if (latest.error) throw latest.error
    if (unread.error) throw unread.error
    return { last: latest.data, unread: unread.count || 0 }
  })

  return visible
    .map((match, index) => {
      const peer = byId.get(peerOf(match))
      const { last, unread } = details[index]
      return {
        matchId: match.id,
        peer: {
          id: peer.id,
          name: peer.display_name,
          age: peer.age,
          avatar_url: peer.photo_url
        },
        compatibility: match.compatibility,
        chatUnlocked: isChatOpen(match),
        unread,
        lastActivity: last?.created_at || match.updated_at,
        lastMessage: last ? { text: last.body, at: last.created_at, fromSelf: last.sender_id === userId } : null
      }
    })
    .sort((a, b) => String(b.lastActivity).localeCompare(String(a.lastActivity)))
}

// Films imported from Wikidata are numbered from here (see the wikidata_film_lookup migration).
export const IMPORTED_FILM_ID_START = 1_000_000

export async function seedMoviesIfEmpty() {
  // Seeds an empty database; also tops up a database that is missing catalog films (e.g. newly added ones).
  // Only catalog films count: films imported from Wikidata (ids from one million) must not stop a top-up.
  const { count, error: countError } = await supabase
    .from('movies')
    .select('*', { count: 'exact', head: true })
    .lt('id', IMPORTED_FILM_ID_START)
  if (countError) throw countError
  if (count && count >= movieCatalog.length) return { seeded: 0, total: count }

  // Only films that aren't there yet: rows already stored keep what was added to them since (IMDb ids filled in
  // by hand, Wikidata links).
  const stored = new Set(
    (await selectAll(() => supabase.from('movies').select('id').lt('id', IMPORTED_FILM_ID_START).order('id'))).map((row) => row.id)
  )
  const rows = movieCatalog.filter((movie) => !stored.has(movie.id)).map((movie) => ({
    id: movie.id,
    title: movie.title,
    year: movie.year,
    genres: movie.genres,
    popularity: movie.popularity,
    in_deck: movie.in_deck,
    origin_language: movie.origin_language,
    tags: movie.tags || [],
    franchise: null,
    // The Wikidata id itself is linked on the first Wikidata search that finds the film
    // (import_wikidata_films matches title and year), so it can never clash with an imported row.
    // search_terms is left out on purpose: a database trigger fills it from the title.
    imdb_id: movie.imdb_id || wikidataFacts(movie)?.imdb || null
  }))

  const chunkSize = 100
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize)
    const { error } = await supabase.from('movies').upsert(chunk, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw error
  }

  return { seeded: rows.length, total: stored.size + rows.length }
}

export { movieCatalog }
