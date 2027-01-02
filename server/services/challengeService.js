// Taste challenges: share today's ten answers as a link; anyone answers the same ten (no account
// needed) and sees how connected they are. Scoring lives in lib/challenge.js.
import crypto from 'node:crypto'
import { supabase } from '../supabaseClient.js'
import { env } from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { canonicalGenres } from '../lib/genres.js'
import { ANSWERS, scoreChallenge, validateAnswers } from '../lib/challenge.js'
import { utcDay } from '../lib/streaks.js'
import { containsBlockedContent } from '../lib/contentFilter.js'
import { cutText } from '../lib/storableText.js'
import { getDailySet, slotInfo } from './dailySetService.js'
import { filmDetails, posterUrl } from '../lib/films/filmFeatures.js'
import { getCommunityOdds } from './filmOddsService.js'
import { notifyUser } from './notificationService.js'
import { getBlockedUserIds } from '../safetyService.js'
import { runInBackground } from '../lib/host.js'
import { selectAll } from '../lib/paging.js'
import { dailyNumber } from './dailyService.js'
import {
  RESPONSES_PER_CHALLENGE,
  SEEN,
  THREE_PER_DAY,
  isExpired,
  threeExpiry,
  threeShareText,
  validateThreePick
} from '../lib/threeChallenge.js'

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no 0/O, 1/I/L
const CODE_LENGTH = 8
const RESPONSES_SHOWN = 50

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'A TwoTickets member'
const dayNumberLabel = (day) => dailyNumber(new Date(`${day}T12:00:00Z`))

export function newCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH)
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('')
}

export function normalizeCode(code) {
  const value = String(code || '').trim().toUpperCase()
  if (!new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`).test(value)) throw new AppError('Challenge not found', 404, 'NOT_FOUND')
  return value
}

function publicUrl(code) {
  const base = (env.SHARE_PUBLIC_URL || 'https://ariyoo.app/twotickets').replace(/\/$/, '')
  // A query string, not /c/<code>: ariyoo.app is a static site with one page per screen, not per code.
  return `${base}/c/?code=${code}`
}

export function shareText(name, number, url) {
  return `I rated today's 10 films on TwoTickets (Daily #${number}). Rate the same 10 and see how connected our film taste is 🎬\n${url}`
}

async function films(ids) {
  const { data, error } = await supabase.from('movies').select('id, title, year, genres, origin_language, imdb_id').in('id', ids)
  if (error) throw error
  const byId = new Map((data || []).map((f) => [f.id, { ...f, genres: canonicalGenres(f.genres), poster_url: posterUrl(f) }]))
  return ids.map((id) => byId.get(id)).filter(Boolean)
}

async function readChallenge(code) {
  const { data, error } = await supabase
    .from('challenges')
    .select('code, owner_id, day, kind, expires_at, movie_ids, answers, owner:users!challenges_owner_id_fkey(display_name, deleted_at, is_active)')
    .eq('code', code)
    .maybeSingle()
  if (error) throw error
  if (!data || data.owner?.deleted_at || data.owner?.is_active === false) throw new AppError('Challenge not found', 404, 'NOT_FOUND')
  if (isExpired(data.expires_at)) throw new AppError('This challenge has ended. Ask for a new link.', 410, 'CHALLENGE_ENDED')
  return data
}

/** Create (or refresh) today's challenge for this member. Needs all of today's films answered. */
export async function createChallenge(userId, now = new Date()) {
  const day = utcDay(now)
  // Their own ten: a film swapped in the admin app during the day stays as it was for whoever had answered it.
  const { data: batch, error: batchError } = await supabase.from('daily_batches').select('movie_ids').eq('user_id', userId).eq('day', day).eq('seq', 0).maybeSingle()
  if (batchError) throw batchError
  const ids = batch?.movie_ids?.length ? batch.movie_ids : (await getDailySet(day)).movie_ids || []
  if (!ids.length) throw new AppError("Today's films aren't ready yet.", 409, 'NO_DAILY')

  const { data: rated, error } = await supabase.from('user_ratings').select('movie_id, rating').eq('user_id', userId).in('movie_id', ids)
  if (error) throw error
  const answers = Object.fromEntries((rated || []).filter((r) => ANSWERS.includes(r.rating)).map((r) => [r.movie_id, r.rating]))
  if (ids.some((id) => !answers[id])) {
    throw new AppError("Rate all of today's films first, then challenge a friend.", 409, 'DAILY_NOT_FINISHED')
  }

  const { data: existing, error: existingError } = await supabase
    .from('challenges')
    .select('code')
    .eq('owner_id', userId)
    .eq('day', day)
    .eq('kind', 'daily')
    .maybeSingle()
  if (existingError) throw existingError
  let code = existing?.code
  if (code) {
    const { error: updateError } = await supabase
      .from('challenges')
      .update({ answers, movie_ids: ids, updated_at: new Date().toISOString() })
      .eq('code', code)
    if (updateError) throw updateError
  } else {
    for (let attempt = 0; attempt < 5 && !code; attempt += 1) {
      const candidate = newCode()
      const { error: insertError } = await supabase.from('challenges').insert({ code: candidate, owner_id: userId, day, kind: 'daily', movie_ids: ids, answers })
      if (!insertError) code = candidate
      else if (insertError.code === '23505') {
        // Either the code was taken (try another) or a second tap already created today's challenge.
        const { data: raced } = await supabase.from('challenges').select('code').eq('owner_id', userId).eq('day', day).eq('kind', 'daily').maybeSingle()
        if (raced?.code) code = raced.code
      } else throw insertError
    }
    if (!code) throw new AppError('Could not create the challenge. Try again.', 500, 'CHALLENGE_FAILED')
  }

  const { data: me } = await supabase.from('users').select('display_name').eq('id', userId).maybeSingle()
  const url = publicUrl(code)
  const number = dayNumberLabel(day)
  return { code, url, day, number, shareText: shareText(firstName(me?.display_name), number, url) }
}

/** What someone opening the link sees before answering: who, which day, which films. No answers. */
export async function getPublicChallenge(rawCode) {
  const code = normalizeCode(rawCode)
  const challenge = await readChallenge(code)
  const [list, set, countResult] = await Promise.all([
    films(challenge.movie_ids),
    challenge.kind === 'three' ? null : getDailySet(challenge.day).catch(() => null),
    supabase.from('challenge_responses').select('id', { count: 'exact', head: true }).eq('code', code)
  ])
  const kind = challenge.kind === 'three' ? 'three' : 'daily'
  const slots = kind === 'daily' ? slotInfo(set) : new Map()
  return {
    code,
    kind,
    name: firstName(challenge.owner?.display_name),
    day: challenge.day,
    number: dayNumberLabel(challenge.day),
    responses: countResult.count || 0,
    films: list.map((f) => ({ ...f, details: filmDetails(f), slot: slots.get(f.id) || null }))
  }
}

export const CHALLENGE_PUSHES_PER_HOUR = 5

/** Whether the owner gets a push for this answer: not from someone blocked either way, and not too often. */
export async function shouldNotifyOwner(code, ownerId, responderId, now = Date.now()) {
  if (responderId) {
    const { data: blocks, error } = await supabase
      .from('blocks')
      .select('blocker_id')
      .or(`and(blocker_id.eq.${ownerId},blocked_id.eq.${responderId}),and(blocker_id.eq.${responderId},blocked_id.eq.${ownerId})`)
      .limit(1)
    if (error) throw error
    if ((blocks || []).length) return false
  }
  // This answer is already saved, so it counts itself.
  const { count, error: countError } = await supabase
    .from('challenge_responses')
    .select('id', { count: 'exact', head: true })
    .eq('code', code)
    .gte('created_at', new Date(now - 3600_000).toISOString())
  if (countError) throw countError
  return (count || 0) <= CHALLENGE_PUSHES_PER_HOUR
}

/** Answer a challenge. Returns the result with both people's answers. */
export async function answerChallenge(rawCode, { name, answers }, viewerId = null) {
  const code = normalizeCode(rawCode)
  const challenge = await readChallenge(code)
  if (viewerId && viewerId === challenge.owner_id) throw new AppError("This is your own challenge. Share it with a friend.", 400, 'OWN_CHALLENGE')

  const cleanName = cutText(String(name || '').replace(/\s+/g, ' ').trim(), 40)
  if (!cleanName) throw new AppError('Add your name so they know who answered.', 400, 'NAME_REQUIRED')
  if (containsBlockedContent(cleanName)) throw new AppError('Please use a different name.', 400, 'NAME_BLOCKED')

  let mine
  try {
    mine = validateAnswers(answers, challenge.movie_ids)
  } catch (error) {
    throw new AppError(error.message, 400, 'ANSWERS_INCOMPLETE')
  }

  // A link that leaked can't fill the table: each challenge takes a set number of answers.
  const { count: answeredSoFar, error: countError } = await supabase
    .from('challenge_responses')
    .select('id', { count: 'exact', head: true })
    .eq('code', code)
  if (countError) throw countError
  if ((answeredSoFar || 0) >= RESPONSES_PER_CHALLENGE) {
    throw new AppError('This challenge has all the answers it can take. Ask for a new link.', 409, 'CHALLENGE_FULL')
  }

  const [list, odds] = await Promise.all([films(challenge.movie_ids), getCommunityOdds()])
  const titles = new Map(list.map((f) => [f.id, f.title]))
  const result = scoreChallenge({ filmIds: challenge.movie_ids, mine, theirs: challenge.answers, odds, titles })

  const { data: row, error } = await supabase
    .from('challenge_responses')
    .insert({ code, responder_name: cleanName, responder_id: viewerId, answers: mine, score: result.score, same_count: result.same })
    .select('id')
    .single()
  if (error) throw error

  const owner = firstName(challenge.owner?.display_name)
  // Best effort and off the response path. No push from someone either side has blocked, and at most a
  // few an hour per challenge, so a replayed link can't be used to keep notifying the owner.
  runInBackground(shouldNotifyOwner(code, challenge.owner_id, viewerId)
    .then((ok) => ok && notifyUser(challenge.owner_id, 'challenge_answered', {
      title: challenge.kind === 'three' ? `${cleanName} answered your three films` : `${cleanName} took your film challenge`,
      body: challenge.kind === 'three' ? `See where you agree and what to watch next.` : `${result.score}% connected · ${result.verdict.title}`,
      code,
      kind: challenge.kind === 'three' ? 'three' : 'daily'
    })))

  return {
    id: row.id,
    kind: challenge.kind === 'three' ? 'three' : 'daily',
    owner,
    name: cleanName,
    day: challenge.day,
    number: dayNumberLabel(challenge.day),
    ...result,
    filmsInfo: list
  }
}

/**
 * The answers the owner sees: none from someone either side has blocked. Their answer is still taken, because a
 * refusal would tell them about the block. (An answer given without signing in has no account to check.)
 */
async function withoutBlocked(ownerId, rows) {
  if (!rows.some((r) => r.responder_id)) return rows
  const blocked = await getBlockedUserIds(ownerId)
  return rows.filter((r) => !blocked.has(r.responder_id))
}

/** The member's challenge for today (if any) and who has answered it, best match first. */
export async function getMyChallenge(userId, now = new Date()) {
  const day = utcDay(now)
  const { data: challenge, error } = await supabase
    .from('challenges')
    .select('code, day')
    .eq('owner_id', userId)
    .eq('day', day)
    .eq('kind', 'daily')
    .maybeSingle()
  if (error) throw error
  if (!challenge) return { challenge: null }
  const { data: rows, error: responsesError } = await supabase
    .from('challenge_responses')
    .select('id, responder_id, responder_name, score, same_count, created_at')
    .eq('code', challenge.code)
    .order('created_at', { ascending: false })
    .limit(RESPONSES_PER_CHALLENGE)
  if (responsesError) throw responsesError
  const shown = (await withoutBlocked(userId, rows || [])).slice(0, RESPONSES_SHOWN)
  const url = publicUrl(challenge.code)
  const number = dayNumberLabel(day)
  const { data: me } = await supabase.from('users').select('display_name').eq('id', userId).maybeSingle()
  return {
    challenge: {
      code: challenge.code,
      url,
      day,
      number,
      shareText: shareText(firstName(me?.display_name), number, url),
      responses: shown
        .map((r) => ({ id: r.id, name: r.responder_name, score: r.score, same: r.same_count, at: r.created_at }))
        .sort((a, b) => b.score - a.score)
    }
  }
}

// ---- Three-film friend challenges ----------------------------------------------------------------

const THREE_SHOWN = 10 // newest links listed for the owner
const RATED_SHOWN = 60 // newest seen films offered to pick from

/** Films the member has seen and answered, newest first: what they can pick three from. */
export async function threePickOptions(userId) {
  const { data, error } = await supabase
    .from('user_ratings')
    .select('movie_id, rating, rated_at')
    .eq('user_id', userId)
    .in('rating', SEEN)
    .order('rated_at', { ascending: false })
    .limit(RATED_SHOWN)
  if (error) throw error
  const rows = data || []
  const list = rows.length ? await films(rows.map((r) => r.movie_id)) : []
  const answerOf = new Map(rows.map((r) => [r.movie_id, r.rating]))
  return list.map((f) => ({ ...f, answer: answerOf.get(f.id) }))
}

/** Make a three-film link from films the member already rated. Only these three answers are stored on it. */
export async function createThreeChallenge(userId, movieIds, now = new Date()) {
  const wanted = Array.isArray(movieIds) ? movieIds.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647).slice(0, 3) : []
  const { data: rated, error } = wanted.length
    ? await supabase.from('user_ratings').select('movie_id, rating').eq('user_id', userId).in('movie_id', wanted)
    : { data: [], error: null }
  if (error) throw error
  let pick
  try {
    pick = validateThreePick(movieIds, new Map((rated || []).map((r) => [r.movie_id, r.rating])))
  } catch (err) {
    throw new AppError(err.message, 400, 'PICK_INVALID')
  }

  const { count, error: countError } = await supabase
    .from('challenges')
    .select('code', { count: 'exact', head: true })
    .eq('owner_id', userId)
    .eq('kind', 'three')
    .gte('created_at', new Date(now.getTime() - 86_400_000).toISOString())
  if (countError) throw countError
  if ((count || 0) >= THREE_PER_DAY) throw new AppError("That's a lot of challenges for one day. Try again tomorrow.", 429, 'TOO_MANY_CHALLENGES')

  let code = null
  for (let attempt = 0; attempt < 5 && !code; attempt += 1) {
    const candidate = newCode()
    const { error: insertError } = await supabase.from('challenges').insert({
      code: candidate,
      owner_id: userId,
      day: utcDay(now),
      kind: 'three',
      expires_at: threeExpiry(now),
      movie_ids: pick.ids,
      answers: pick.answers
    })
    if (!insertError) code = candidate
    else if (insertError.code !== '23505') throw insertError
  }
  if (!code) throw new AppError('Could not create the challenge. Try again.', 500, 'CHALLENGE_FAILED')

  const list = await films(pick.ids)
  const url = publicUrl(code)
  return { code, url, films: list, shareText: threeShareText(list.map((f) => f.title), url) }
}

/** The member's newest three-film links, each with who answered and how, for the side-by-side view. */
export async function getMyThreeChallenges(userId) {
  const { data: rows, error } = await supabase
    .from('challenges')
    .select('code, movie_ids, answers, created_at, expires_at')
    .eq('owner_id', userId)
    .eq('kind', 'three')
    .order('created_at', { ascending: false })
    .limit(THREE_SHOWN)
  if (error) throw error
  const challenges = rows || []
  if (!challenges.length) return { challenges: [] }
  const ids = [...new Set(challenges.flatMap((c) => c.movie_ids || []))]
  const [list, answered] = await Promise.all([
    films(ids),
    // All of them, in pages: with one limit for the ten links together, a busy link hid the answers of an older one.
    selectAll(() =>
      supabase
        .from('challenge_responses')
        .select('id, code, responder_id, responder_name, answers, created_at')
        .in('code', challenges.map((c) => c.code))
        .order('created_at', { ascending: false })
        .order('id')
    )
  ])
  const filmById = new Map(list.map((f) => [f.id, f]))
  const byCode = new Map()
  for (const r of await withoutBlocked(userId, answered)) {
    const bucket = byCode.get(r.code) || []
    if (bucket.length < RESPONSES_SHOWN) bucket.push({ id: r.id, name: r.responder_name, answers: r.answers, at: r.created_at })
    byCode.set(r.code, bucket)
  }
  return {
    challenges: challenges.map((c) => ({
      code: c.code,
      url: publicUrl(c.code),
      createdAt: c.created_at,
      expiresAt: c.expires_at,
      ended: isExpired(c.expires_at),
      films: (c.movie_ids || []).map((id) => filmById.get(id)).filter(Boolean),
      mine: c.answers,
      shareText: threeShareText((c.movie_ids || []).map((id) => filmById.get(id)?.title).filter(Boolean), publicUrl(c.code)),
      responses: byCode.get(c.code) || []
    }))
  }
}
