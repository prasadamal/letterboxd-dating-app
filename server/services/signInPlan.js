/**
 * What signing in with Google or Apple does, from who already has that account (`bySub`, found in `column`) and that
 * confirmed email (`byEmail`):  signin | connect (then sign in; only an account whose email is already verified) |
 * create | needs_signup, or an error code. `email`: null when Apple shared no confirmed address.
 */
export function signInPlan({ column, bySub, byEmail, sub, email, hasProfile }) {
  const account = bySub || byEmail
  if (account?.deleted_at) return { error: 'ACCOUNT_DELETED' }
  if (account?.is_active === false) return { error: 'ACCOUNT_SUSPENDED' }
  if (bySub) return { action: 'signin', user: bySub }
  if (byEmail) {
    if (byEmail[column] && byEmail[column] !== sub) return { error: 'ACCOUNT_MISMATCH' }
    // Anyone could have typed this address into a password sign-up. Connect only an account whose owner has
    // proved the email is theirs; otherwise they log in with the password and connect Google or Apple in Settings.
    if (!byEmail.email_verified_at) return { error: 'EMAIL_NOT_VERIFIED' }
    return { action: 'connect', user: byEmail }
  }
  // An account can't be made without an address. Said before the sign-up's questions, not after them.
  if (email === null) return { error: 'NO_EMAIL' }
  return { action: hasProfile ? 'create' : 'needs_signup' }
}
