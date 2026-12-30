// Someone Google or Apple has just confirmed who has no TwoTickets account yet: the sign-up screen asks their name and
// age, then makes the account with the same answer, so nobody has to choose their account twice. Kept in memory only.
// Google's answer is good for an hour and Apple's for about ten minutes; after that the sign-up screen asks them again.
import type { AppleSignIn } from './appleAuth'

export type NewMember = { firstName: string } & ({ via: 'google'; idToken: string } | { via: 'apple'; signIn: AppleSignIn })

let waiting: NewMember | null = null

function firstNameOf(given: unknown): string {
  const name = typeof given === 'string' ? given.trim() : ''
  const first = name.split(/\s+/)[0]
  // "A. Prasad" or a single letter is no name to call someone by: they type it themselves.
  return first.replace(/\.$/, '').length >= 2 ? first : ''
}

export function noteNewMember(idToken: string, googleName: unknown) {
  waiting = { via: 'google', idToken, firstName: firstNameOf(googleName) }
}

/** Apple gives the name only the first time someone signs in, so it is taken along here. */
export function noteNewAppleMember(signIn: AppleSignIn) {
  waiting = { via: 'apple', signIn, firstName: firstNameOf(signIn.name) }
}

export const newMember = () => waiting

export function forgetNewMember() {
  waiting = null
}
