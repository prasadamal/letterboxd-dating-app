import { supabase } from '../supabaseClient.js'
import { findUserById } from '../db.js'
import { AppError } from '../middleware/errors.js'
import { PERSON_COLUMNS, personCard } from './moderationService.js'

/** People who asked for the "Verified" badge and are waiting for an answer, the longest-standing members first. */
export async function listVerificationRequests() {
  const { data, error } = await supabase
    .from('users')
    .select(PERSON_COLUMNS)
    .eq('verification_status', 'pending')
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
    .limit(100)
  if (error) throw error
  return (data || []).map(personCard)
}

export async function setUserVerification(userId, status, notes = '') {
  const allowed = ['unverified', 'pending', 'verified', 'rejected']
  if (!allowed.includes(status)) throw new Error('Invalid verification status')

  const user = await findUserById(userId)
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND')

  const patch = {
    verification_status: status,
    verification_notes: notes ? String(notes).slice(0, 500) : null,
    verified_at: status === 'verified' ? new Date().toISOString() : null
  }

  const { data, error } = await supabase.from('users').update(patch).eq('id', userId).select('id, verification_status, verified_at').single()
  if (error) throw error
  return data
}
