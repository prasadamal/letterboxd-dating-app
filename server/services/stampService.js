import { supabase } from '../supabaseClient.js'
import { AppError } from '../middleware/errors.js'
import { cleanPins, filmStamps, nearStamps, shownStamps } from '../lib/filmStamps.js'
import { getAnswers } from './answersService.js'

// Postgres "undefined column": pinned_stamps arrives with supabase/migrations/20261231120000_pinned_stamps.sql.
const prefsOf = (row) => ({ bestStreak: row.streak_best || 0, pins: Array.isArray(row.pinned_stamps) ? row.pinned_stamps : [] })
const missingColumn = (error) => error?.code === '42703' || /pinned_stamps/.test(error?.message || '')

/** Map<user id, { bestStreak, pins }>. Works before the pinned_stamps column exists (no pins then). */
export async function getStampPrefs(userIds) {
  const ids = [...new Set(userIds)].filter(Boolean)
  const out = new Map(ids.map((id) => [id, { bestStreak: 0, pins: [] }]))
  if (!ids.length) return out
  let { data, error } = await supabase.from('users').select('id, streak_best, pinned_stamps').in('id', ids)
  if (error && missingColumn(error)) ({ data, error } = await supabase.from('users').select('id, streak_best').in('id', ids))
  if (error) throw error
  for (const row of data || []) out.set(row.id, prefsOf(row))
  return out
}

/** The same for one member, from their row when the request has just read it (`account`). */
export async function stampPrefsOf(userId, account = null) {
  return account ? prefsOf(account) : (await getStampPrefs([userId])).get(userId)
}

/** The member's own stamps, the pins they chose and what others see. */
export function stampsFor(films, prefs = {}) {
  const stamps = filmStamps(films, { bestStreak: prefs.bestStreak })
  return { stamps, pins: cleanPins(stamps, prefs.pins), shown: shownStamps(stamps, prefs.pins) }
}

/** Pins up to three held stamps for others to see; an empty list goes back to their best three. */
export async function setStampPins(userId, keys) {
  const [people, prefs] = await Promise.all([getAnswers([userId]), getStampPrefs([userId])])
  const { stamps } = stampsFor(people.get(userId)?.films || [], prefs.get(userId))
  const pins = cleanPins(stamps, keys)
  const { error } = await supabase.from('users').update({ pinned_stamps: pins }).eq('id', userId)
  if (error && missingColumn(error)) throw new AppError('Pinning stamps isn’t ready yet. Your best three show for now.', 503, 'STAMPS_NOT_READY')
  if (error) throw error
  return { pins, shown: shownStamps(stamps, pins) }
}

/**
 * For the line on Today: `stamp`, the one closest to its next tier (null when none is a film or two away), and all that are
 * that close, so the app can tell a stamp that was just earned from one that only stopped being the closest.
 */
export async function getNextStamp(userId, { account = null } = {}) {
  const [people, prefs] = await Promise.all([
    getAnswers([userId], { accounts: account && [account] }),
    stampPrefsOf(userId, account).catch(() => null)
  ])
  const near = nearStamps(filmStamps(people.get(userId)?.films || [], { bestStreak: prefs?.bestStreak }), { within: 2 })
  return { stamp: near[0] || null, near: near.map(({ key, next }) => ({ key, tier: next.tier })) }
}
