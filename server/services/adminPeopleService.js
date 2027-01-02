// Members in the admin app (ariyoo.app/control): find one, see the account, correct the profile, sign out, close, delete.
//
// What is shown is what it takes to help somebody or judge a report: the account, what other members see, and numbers. Never
// the text of a chat (only a reported one, moderationService.js), a diary note, who they are interested in or their birth date.
import { supabase } from '../supabaseClient.js'
import { AppError } from '../middleware/errors.js'
import { findUserById, updateUserProfile } from '../db.js'
import { deleteUserAccount } from '../safetyService.js'
import { canonicalGenres } from '../lib/genres.js'
import { posterUrl } from '../lib/films/filmFeatures.js'
import { filmRowsById } from './filmCatalogueService.js'
import { filmEditsReady } from './filmEditsService.js'
import { personCard } from './moderationService.js'
import { revokeAllRefreshTokens } from './authService.js'
import { syncProfileCompletion } from './profileService.js'

export const PEOPLE_FILTERS = ['all', 'new', 'active', 'suspended', 'waiting', 'plus']
const PAGE = 30
const notFound = () => new AppError('User not found', 404, 'NOT_FOUND')
const plusUntil = (at) => (at && Date.parse(at) > Date.now() ? at : null)

export async function findPeople({ search = '', filter = 'all', page = 0 }) {
  const { data, error } = await supabase.rpc('admin_find_people', { p_search: search, p_filter: filter, p_limit: PAGE, p_offset: page * PAGE })
  if (error) throw error
  const total = Number(data?.[0]?.total || 0)
  return {
    people: (data || []).map((row) => ({
      id: row.id, name: row.display_name, email: row.email, country: row.country || '', photoUrl: row.photo_url || null, joined: row.created_at, lastActive: row.last_active_at,
      suspended: row.is_active === false, verification: row.verification_status, plusUntil: plusUntil(row.plus_until), films: Number(row.films || 0)
    })),
    total,
    more: (page + 1) * PAGE < total
  }
}

async function member(id) {
  const user = await findUserById(id)
  if (!user || user.deleted_at) throw notFound()
  return user
}

/** One member, with the reports about them. */
export async function getPerson(id) {
  const user = await member(id)
  const picks = [...(user.top_movie_ids || []), ...(user.hated_movie_ids || [])]
  const [numbers, about, by, films] = await Promise.all([
    supabase.rpc('admin_person_numbers', { p_user: id }),
    supabase.from('reports').select('id, reason, details, status, created_at').eq('reported_id', id).order('created_at', { ascending: false }).limit(50),
    supabase.from('reports').select('id', { count: 'exact', head: true }).eq('reporter_id', id),
    filmRowsById(picks, { fromList: false }),
    filmEditsReady()
  ])
  for (const { error } of [numbers, about, by]) if (error) throw error
  const film = (filmId) => {
    const row = films.get(filmId)
    return row && { id: row.id, title: row.title, year: row.year, genres: canonicalGenres(row.genres), poster: posterUrl(row) }
  }
  return {
    ...personCard(user),
    email: user.email,
    emailConfirmed: Boolean(user.email_verified_at),
    signsInWith: [user.google_sub && 'Google', user.apple_sub && 'Apple', /^\$2/.test(user.password_hash || '') && !user.google_sub && !user.apple_sub && 'Password'].filter(Boolean),
    city: user.city || '',
    gender: user.gender || '',
    hobbies: user.hobbies || [],
    language: user.language || '',
    joined: user.created_at,
    lastActive: user.last_active_at,
    meeting: Boolean(user.dating_enabled),
    verification: user.verification_status,
    plusUntil: plusUntil(user.plus_until),
    inviteCode: user.referral_code || '',
    streak: { now: user.streak_current || 0, best: user.streak_best || 0 },
    loved: (user.top_movie_ids || []).map(film).filter(Boolean),
    hated: (user.hated_movie_ids || []).map(film).filter(Boolean),
    numbers: numbers.data,
    reports: (about.data || []).map((report) => ({ id: report.id, reason: report.reason, details: report.details || '', status: report.status, at: report.created_at })),
    reported: by.count || 0
  }
}

/** Corrects what stands in the profile. Returns the person and the names of what changed, for the log. */
export async function changePerson(id, { name, bio, city, country, age, hobbies }) {
  const user = await member(id)
  const change = Object.fromEntries(
    Object.entries({ display_name: name, bio, city, country, age, hobbies }).filter(([key, value]) => value !== undefined && JSON.stringify(value) !== JSON.stringify(user[key] ?? null))
  )
  if (Object.keys(change).length) {
    await updateUserProfile(id, change)
    await syncProfileCompletion(id)
  }
  return { person: await getPerson(id), changed: Object.keys(change) }
}

/** Signed out on every phone and browser at once, and no notifications there until they sign in again. */
export async function signOutEverywhere(id) {
  const user = await member(id)
  await revokeAllRefreshTokens(id)
  await updateUserProfile(id, { auth_version: (user.auth_version || 0) + 1 })
  const { error } = await supabase.from('push_tokens').delete().eq('user_id', id)
  if (error) throw error
  return getPerson(id)
}

/** Deletes the account for good, as the member could. `name` has to be theirs: typed by hand, so that it isn't a slip. */
export async function deletePerson(id, name) {
  const user = await member(id)
  const plain = (text) => String(text || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
  if (plain(name) !== plain(user.display_name)) throw new AppError('The name you typed isn’t this person’s name', 400, 'NAME_DIFFERS')
  await deleteUserAccount(id)
}

/** What was done in the admin app, newest first. `before`: the id to go on from. */
export async function readLog(before = null) {
  let query = supabase.from('audit_logs').select('id, action, resource_type, resource_id, metadata, created_at').like('action', 'admin.%').order('id', { ascending: false }).limit(PAGE + 1)
  if (before) query = query.lt('id', before)
  const { data, error } = await query
  if (error) throw error
  const rows = (data || []).slice(0, PAGE)
  return { entries: rows.map((row) => ({ id: row.id, action: row.action.slice(6), type: row.resource_type, target: row.resource_id, details: row.metadata || {}, at: row.created_at })), more: (data || []).length > PAGE }
}

export async function getOverview() {
  const { data, error } = await supabase.rpc('admin_overview')
  if (error) throw error
  return data
}
