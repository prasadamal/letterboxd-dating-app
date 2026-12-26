// Someone Google has just confirmed who has no TwoTickets account yet: the sign-up screen asks their name and age, then
// makes the account with the same answer from Google, so nobody has to choose their account twice. Kept in memory only.
// Google's answer is good for an hour; after that the server says GOOGLE_TOKEN_INVALID and the screen asks Google again.
export type NewMember = { idToken: string; firstName: string }

let waiting: NewMember | null = null

export function noteNewMember(idToken: string, googleName: unknown) {
  const name = typeof googleName === 'string' ? googleName.trim() : ''
  const first = name.split(/\s+/)[0]
  // "A. Prasad" or a single letter is no name to call someone by: they type it themselves.
  waiting = { idToken, firstName: first.replace(/\.$/, '').length >= 2 ? first : '' }
}

export const newMember = () => waiting

export function forgetNewMember() {
  waiting = null
}
