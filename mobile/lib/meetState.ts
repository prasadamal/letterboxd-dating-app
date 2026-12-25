import type { DatingProfile, PlatformStatus, User } from './types'

/**
 * Where a member stands with Meet people, the first card on the People tab:
 * - join: not open yet, and they haven't said they want in
 * - waiting: not open yet, and they are counted in
 * - elsewhere: opening somewhere else first
 * - off: open, but switched off for them
 * - open: they have a deck
 * The server decides whether it is open and who is in the deck; this only chooses what to show.
 */
export type MeetState = 'join' | 'waiting' | 'elsewhere' | 'off' | 'open'

type Member = Pick<User, 'dating_enabled' | 'gender' | 'age'> | null | undefined
type Status = Pick<PlatformStatus, 'datingLaunched' | 'datingCountries' | 'inDatingCountry'> | null | undefined

/** The server refuses to switch it on without both. */
export const hasMeetIdentity = (user: Member) => Boolean(user?.gender && user?.age)

export function meetState(user: Member, platform: Status): MeetState {
  const on = user?.dating_enabled !== false
  if (platform?.datingLaunched) return on ? 'open' : 'off'
  if (platform?.inDatingCountry === false && platform.datingCountries?.length) return 'elsewhere'
  // Accounts from before the switch count as on without ever saying who they are: they aren't counted in yet.
  return on && hasMeetIdentity(user) ? 'waiting' : 'join'
}

/** Said wherever "Count me in" can be pressed once it is open: before that, nobody sees anyone. */
export const SEEN_ONCE_IN = 'Once you’re in, people you could match with can see you.'

/** The line about the next person on the card: who, and the best reason. */
export function nextLine(profile: Pick<DatingProfile, 'name' | 'reasons'>) {
  const reason = profile.reasons?.[0]?.replace(/[.!]$/, '')
  return `${profile.name} is next.${reason ? ` ${reason}.` : ''}`
}
