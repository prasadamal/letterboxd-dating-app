import { supabase } from '../supabaseClient.js'
import { getMutualMatchRow, updateUserProfile } from '../db.js'
import { AppError } from '../middleware/errors.js'
import { selectAll, selectAllIn } from '../lib/paging.js'
import { publicPrompts } from '../lib/profilePrompts.js'
import { revokeAllRefreshTokens } from './authService.js'
import { syncProfileCompletion } from './profileService.js'
import { removeUserAvatars } from './storageService.js'

// Reports nobody has closed yet. One marked as being looked at is still waiting: the admin page used to ask for "open"
// alone, and such a report vanished from it for good.
const WAITING = ['open', 'reviewing']

export const PERSON_COLUMNS = 'id, display_name, age, country, bio, prompts, photo_url, is_active, deleted_at'

/** What the admin page shows of a person, to judge a report or a verification request: what other members see. */
export function personCard(user) {
  if (!user) return null
  const gone = Boolean(user.deleted_at)
  return {
    id: user.id,
    name: gone ? 'Deleted account' : user.display_name,
    age: user.age ?? null,
    country: user.country || '',
    bio: user.bio || '',
    prompts: publicPrompts(user.prompts),
    photoUrl: user.photo_url || null,
    suspended: !gone && user.is_active === false,
    deleted: gone
  }
}

const QUEUE_COLUMNS = 'id, report_id, status, created_at, updated_at'
const PAGE = 100

// Child safety first, whatever else is waiting: behind a hundred older reports it used to be missing from the page.
async function waitingReports() {
  const waiting = await selectAll(() =>
    supabase.from('moderation_queue').select(QUEUE_COLUMNS).in('status', WAITING).order('created_at', { ascending: true }).order('id')
  )
  if (waiting.length <= PAGE) return waiting
  const urgent = new Set(
    (
      await selectAllIn(waiting.map((row) => row.report_id), (ids) =>
        supabase.from('reports').select('id').in('id', ids).eq('reason', 'underage').order('id')
      )
    ).map((report) => report.id)
  )
  return [...waiting.filter((row) => urgent.has(row.report_id)), ...waiting.filter((row) => !urgent.has(row.report_id))].slice(0, PAGE)
}

async function closedReports(status) {
  let query = supabase.from('moderation_queue').select(QUEUE_COLUMNS).order('created_at', { ascending: false }).limit(PAGE)
  if (status !== 'all') query = query.eq('status', status)
  const { data, error } = await query
  if (error) throw error
  return data || []
}

/** The reports to deal with ('open': everything not closed yet), child safety first, then the longest waiting. */
export async function listModerationQueue(status = 'open') {
  const queue = status === 'open' ? await waitingReports() : await closedReports(status)
  if (!queue.length) return []

  const reports = await selectAllIn(queue.map((row) => row.report_id), (ids) =>
    supabase.from('reports').select('id, reporter_id, reported_id, reason, details, status, created_at').in('id', ids).order('id')
  )
  const reportById = new Map(reports.map((r) => [r.id, r]))
  const [people, about] = await Promise.all([
    selectAllIn(reports.flatMap((r) => [r.reported_id, r.reporter_id]), (ids) => supabase.from('users').select(PERSON_COLUMNS).in('id', ids).order('id')),
    selectAllIn(reports.map((r) => r.reported_id), (ids) => supabase.from('reports').select('id, reporter_id, reported_id').in('reported_id', ids).order('id'))
  ])
  const cardById = new Map(people.map((user) => [user.id, personCard(user)]))
  const history = (userId) => {
    const all = about.filter((r) => r.reported_id === userId)
    return { reports: all.length, reporters: new Set(all.map((r) => r.reporter_id)).size }
  }

  const items = queue.map((row) => {
    const report = reportById.get(row.report_id) || null
    const reported = report && cardById.get(report.reported_id)
    return {
      ...row,
      report,
      reported: reported ? { ...reported, ...history(reported.id) } : null,
      reporter: (report && cardById.get(report.reporter_id)) || null
    }
  })
  const urgent = (item) => (item.report?.reason === 'underage' ? 0 : 1)
  return status === 'open' ? items.sort((a, b) => urgent(a) - urgent(b)) : items
}

const CHAT_LINES = 200

/** The chat between the two people of a report (its newest messages), for the review the app promises after a report. */
export async function getReportedChat(queueId) {
  const { data: item, error: itemError } = await supabase.from('moderation_queue').select('id, report_id').eq('id', queueId).maybeSingle()
  if (itemError) throw itemError
  const { data: report, error: reportError } = item?.report_id
    ? await supabase.from('reports').select('id, reporter_id, reported_id').eq('id', item.report_id).maybeSingle()
    : { data: null, error: null }
  if (reportError) throw reportError
  if (!report) throw new AppError('Report not found', 404, 'NOT_FOUND')

  const none = { reportId: report.id, messages: [], more: false }
  const match = await getMutualMatchRow(report.reporter_id, report.reported_id)
  if (!match) return none
  const { data: conversation, error: conversationError } = await supabase.from('conversations').select('id').eq('match_id', match.id).maybeSingle()
  if (conversationError) throw conversationError
  if (!conversation) return none

  const { data, error } = await supabase
    .from('messages')
    .select('id, sender_id, body, created_at')
    .eq('conversation_id', conversation.id)
    .order('created_at', { ascending: false })
    .limit(CHAT_LINES)
  if (error) throw error
  return {
    reportId: report.id,
    messages: [...(data || [])].reverse().map((m) => ({ id: m.id, from: m.sender_id === report.reported_id ? 'reported' : 'reporter', text: m.body, at: m.created_at })),
    more: (data || []).length >= CHAT_LINES
  }
}

/**
 * Takes someone's profile photo down without closing the account. The file goes first: the bucket is public, so
 * anyone who has the photo's address could open it for as long as the file is there.
 */
export async function removeUserPhoto(userId) {
  const { data: user, error } = await supabase.from('users').select('id, verification_status').eq('id', userId).is('deleted_at', null).maybeSingle()
  if (error) throw error
  if (!user) return null
  await removeUserAvatars(userId)
  const { error: rowsError } = await supabase.from('profile_photos').delete().eq('user_id', userId)
  if (rowsError) throw rowsError
  // The Verified badge goes with the photo it was given for.
  const badge = user.verification_status === 'verified' ? { verification_status: 'unverified', verified_at: null, verification_notes: null } : {}
  await updateUserProfile(userId, { photo_url: null, ...badge })
  // Without a photo the profile may fall below what matching asks for.
  await syncProfileCompletion(userId)
  return { id: userId, photoUrl: null }
}

export async function updateModerationItem(queueId, status) {
  const allowed = ['open', 'reviewing', 'resolved', 'dismissed']
  if (!allowed.includes(status)) throw new Error('Invalid status')

  const { data, error } = await supabase
    .from('moderation_queue')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', queueId)
    .select('*')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new AppError('Report not found', 404, 'NOT_FOUND')
  if (data.report_id) {
    // reports.status only allows open / reviewed / dismissed.
    const reportStatus = status === 'dismissed' ? 'dismissed' : status === 'resolved' ? 'reviewed' : 'open'
    const { error: reportError } = await supabase.from('reports').update({ status: reportStatus }).eq('id', data.report_id)
    if (reportError) throw reportError
  }
  return data
}

// Suspension hides the person from discovery and chat and ends their sessions; lifting it restores access.
export async function setUserSuspended(userId, suspended) {
  const { data, error } = await supabase
    .from('users')
    .update({ is_active: !suspended, ...(suspended ? { matchmaking_enabled: false } : {}) })
    .eq('id', userId)
    .is('deleted_at', null)
    .select('id, is_active')
    .maybeSingle()

  if (error) throw error
  if (!data) return null
  if (suspended) await revokeAllRefreshTokens(userId)
  return data
}
