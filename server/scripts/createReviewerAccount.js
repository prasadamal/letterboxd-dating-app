// A log-in for app-store reviewers (Google Play's "App access"), who can't use anyone's Google account.
// They sign in with "Tester login" on the phone's log-in screen. Run it yourself with the email and a
// password you choose; neither is stored in the code, and the password is never printed:
//
//   REVIEWER_EMAIL=review@example.com REVIEWER_PASSWORD='a long password' npm run db:reviewer-account
//
// It needs the API's SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (from .env or the shell). Running it again
// with a new password changes the password. The account is a normal member, not a demo account, so the
// pre-launch cleanup keeps it. Its email counts as confirmed (it is yours), so its password goes on working if you
// also sign in to it with Google. Then give the same email and password in Play Console → App access.
import dotenv from 'dotenv'

dotenv.config()

const email = String(process.env.REVIEWER_EMAIL || '').trim().toLowerCase()
const password = String(process.env.REVIEWER_PASSWORD || '')
const name = String(process.env.REVIEWER_NAME || 'Play Reviewer').trim().slice(0, 40)

if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Set REVIEWER_EMAIL to the email the reviewers will type.')
  process.exit(1)
}
if (password.length < 12) {
  console.error('Set REVIEWER_PASSWORD to a password of at least 12 characters.')
  process.exit(1)
}

const bcrypt = (await import('bcryptjs')).default
const { createUser, findUserByEmail } = await import('../db.js')
const { withFreshFriendCode } = await import('../lib/friendCode.js')
const { supabase } = await import('../supabaseClient.js')

const hash = await bcrypt.hash(password, 10)
const existing = await findUserByEmail(email)
const now = new Date().toISOString()

if (existing) {
  const { error } = await supabase.from('users').update({ password_hash: hash, deleted_at: null, is_active: true, email_verified_at: existing.email_verified_at ?? now }).eq('id', existing.id)
  if (error) throw error
  console.log(`Reviewer log-in updated: ${email} (password changed)`)
} else {
  await withFreshFriendCode((friendCode) =>
    createUser({
      email,
      password_hash: hash,
      display_name: name,
      age: 30,
      country: '',
      city: '',
      bio: '',
      hobbies: ['Cinema'],
      dating_enabled: false,
      terms_accepted_at: now,
      email_verified_at: now,
      referral_code: friendCode,
      last_active_at: now
    })
  )
  console.log(`Reviewer log-in created: ${email}`)
}
