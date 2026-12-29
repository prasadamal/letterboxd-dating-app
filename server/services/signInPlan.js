/**
 * What signing in with Google or Apple does, from who already has that account (`bySub`, found in `column`) and that
 * confirmed email (`byEmail`):  signin | connect | claim (both: then sign in) | create | needs_signup, or an error code.
 * `email`: null when Apple shared no confirmed address. `ownsEmail`: the mailbox is run by whoever confirmed it.
 */
export function signInPlan({ column, bySub, byEmail, sub, email, ownsEmail = false, hasProfile }) {
  const account = bySub || byEmail
  if (account?.deleted_at) return { error: 'ACCOUNT_DELETED' }
  if (account?.is_active === false) return { error: 'ACCOUNT_SUSPENDED' }
  if (bySub) return { action: 'signin', user: bySub }
  if (byEmail) {
    if (byEmail[column] && byEmail[column] !== sub) return { error: 'ACCOUNT_MISMATCH' }
    if (byEmail.email_verified_at) return { action: 'connect', user: byEmail }
    // Anyone could have typed this address into a password sign-up. When Google or Apple say whose it is, its owner gets
    // the account, and whoever still holds the password loses it (claimAccount in authLifecycleService.js).
    if (ownsEmail) return { action: 'claim', user: byEmail }
    return { error: 'EMAIL_NOT_VERIFIED' }
  }
  // An account can't be made without an address. Said before the sign-up's questions, not after them.
  if (email === null) return { error: 'NO_EMAIL' }
  return { action: hasProfile ? 'create' : 'needs_signup' }
}
