import express from 'express'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { createUser, ensureUserProfile, findUserByEmail, findUserByGoogleSub, findUserById, getUserProfile, updateUserProfile } from '../db.js'
import { signToken, authMiddleware } from '../middleware/auth.js'
import { getPlatformStatusForUser } from '../platformService.js'
import { applyReferralCode } from '../datingService.js'
import { addFriendByCode } from '../services/friendsService.js'
import { asyncHandler, AppError } from '../middleware/errors.js'
import {
  validateBody,
  signupSchema,
  googleSignInSchema,
  googleConnectSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  refreshSchema,
  logoutSchema
} from '../middleware/validate.js'
import { env } from '../config/env.js'
import { writeAuditLog, computeProfileCompletion } from '../services/auditService.js'
import {
  requestPasswordReset,
  resetPassword,
  requestEmailVerification,
  verifyEmail,
  claimForGoogle
} from '../services/authLifecycleService.js'
import { googleSignInPlan, verifyGoogleIdToken } from '../services/googleAuthService.js'
import { issueRefreshToken, rotateRefreshToken, revokeRefreshToken } from '../services/authService.js'
import { syncProfileCompletion } from '../services/profileService.js'
import { authRateLimiter } from '../middleware/security.js'
import { unregisterPushToken } from '../services/notificationService.js'
import { containsBlockedContent } from '../lib/contentFilter.js'
import { normalizeInterestedIn } from '../lib/datingEligibility.js'
import { isUniqueViolation, withFreshFriendCode } from '../lib/friendCode.js'

const router = express.Router()

// Strict limit on endpoints that take credentials or send email; session endpoints use the global limit.
const credentialLimiter = authRateLimiter({ name: 'sign-in' })
const googleLimiter = authRateLimiter({ google: true, name: 'google' })

// A new member: one code path for email sign-up and Google sign-up.
async function createMemberAccount({ email, passwordHash, profile, extra = {} }, req) {
  const { name, age, country, city, bio, gender, interestedIn, datingEnabled, referralCode } = profile
  if ([name, bio, city, country].some(containsBlockedContent)) {
    throw new AppError('Your profile text breaks our community rules.', 422, 'CONTENT_BLOCKED')
  }
  if (await findUserByEmail(email)) {
    throw new AppError('User already exists', 409, 'USER_EXISTS')
  }
  const now = new Date().toISOString()
  let row
  try {
    row = await withFreshFriendCode((friendCode) => createUser({
      email: email.trim().toLowerCase(),
      password_hash: passwordHash,
      display_name: name,
      age: age ?? null,
      country: country || '',
      city: city || country || '',
      bio: bio?.trim() || '',
      hobbies: ['Cinema'],
      gender,
      // Only what the member chose. With nothing chosen the deck still uses the default for their gender
      // (lib/datingEligibility.js), but Settings no longer shows a choice they never made.
      interested_in: Array.isArray(interestedIn) && interestedIn.length ? normalizeInterestedIn(interestedIn, gender) : [],
      // Older app versions don't send it; they were dating-only, so default to on.
      dating_enabled: datingEnabled ?? true,
      terms_accepted_at: now,
      referral_code: friendCode,
      last_active_at: now,
      ...extra
    }))
  } catch (error) {
    // Two sign-ups with the same email (or Google account) at the same moment: the second one loses.
    if (isUniqueViolation(error)) throw new AppError('User already exists', 409, 'USER_EXISTS')
    throw error
  }

  // The code of whoever invited you: credits the referral and asks them to be film friends.
  // They accept, because a code can also come from a public taste card.
  if (referralCode) {
    await applyReferralCode(row.id, referralCode).catch(() => null)
    await addFriendByCode(row.id, referralCode).catch(() => null)
  }

  await updateUserProfile(row.id, { profile_completion: computeProfileCompletion(row) })
  await writeAuditLog({
    actorId: row.id,
    action: extra.google_sub ? 'auth.signup_google' : 'auth.signup',
    resourceType: 'user',
    resourceId: row.id,
    ip: req.ip,
    requestId: req.requestId
  })
  return row
}

// Tokens, profile and platform status for a signed-in member (sign-up, log-in and Google all answer this).
async function sessionFor(row) {
  const token = signToken({ id: row.id, email: row.email, authVersion: row.auth_version ?? 0 })
  const { refreshToken, expiresAt } = await issueRefreshToken(row.id, row.auth_version ?? 0)
  await syncProfileCompletion(row.id)
  const user = await getUserProfile(row.id)
  const platform = await getPlatformStatusForUser(row)
  return { token, refreshToken, refreshExpiresAt: expiresAt, user: ensureUserProfile(user), platform }
}

const GOOGLE_ERRORS = {
  ACCOUNT_DELETED: { status: 403, message: 'This account was deleted.' },
  ACCOUNT_SUSPENDED: { status: 403, message: 'This account has been suspended. Contact support@ariyoo.app.' },
  GOOGLE_ACCOUNT_MISMATCH: { status: 409, message: 'This email is connected to a different Google account.' },
  EMAIL_NOT_VERIFIED: {
    status: 409,
    message: 'There is already an account with this email, and Google can’t open it yet. Email support@ariyoo.app and we’ll help.'
  }
}

export const passwordSignupOpen = () => env.PASSWORD_SIGNUP === 'on'

// What the sign-up screens offer. Public: the website hides email sign-up when it is closed.
router.get('/options', (req, res) => res.json({ passwordSignup: passwordSignupOpen() }))

// Refuses email sign-up while it is closed, before anything else is checked or stored.
function requirePasswordSignup(req, res, next) {
  if (passwordSignupOpen()) return next()
  return next(new AppError('New accounts are made in the TwoTickets app, with Google.', 403, 'SIGNUP_CLOSED'))
}

function assertCanSignIn(user) {
  if (user.is_active === false) {
    throw new AppError('This account has been suspended. Contact support@ariyoo.app.', 403, 'ACCOUNT_SUSPENDED')
  }
}

router.post(
  '/signup',
  credentialLimiter,
  requirePasswordSignup,
  validateBody(signupSchema),
  asyncHandler(async (req, res) => {
    const { email, password, ...profile } = req.body
    const passwordHash = await bcrypt.hash(password, 10)
    const row = await createMemberAccount({ email, passwordHash, profile }, req)
    return res.status(201).json(await sessionFor(row))
  })
)

// Sign in with Google, new or returning: a Google-connected member signs in; the owner of an existing account's email
// gets that account, with Google connected, and signs in; anyone else needs the sign-up's answers (`profile`) to
// create an account, else NEEDS_SIGNUP.
router.post(
  '/google',
  googleLimiter,
  validateBody(googleSignInSchema),
  asyncHandler(async (req, res) => {
    const google = await verifyGoogleIdToken(req.body.idToken, { secret: req.body.secret })
    const bySub = await findUserByGoogleSub(google.sub)
    const byEmail = bySub ? null : await findUserByEmail(google.email)
    const plan = googleSignInPlan({ bySub, byEmail, sub: google.sub, ownsEmail: google.ownsEmail, hasProfile: Boolean(req.body.profile) })
    if (plan.error) throw new AppError(GOOGLE_ERRORS[plan.error].message, GOOGLE_ERRORS[plan.error].status, plan.error)
    let member = plan.user
    if (plan.action === 'connect') member = await updateUserProfile(member.id, { google_sub: google.sub })
    if (plan.action === 'claim') member = await claimForGoogle(member.id, google.sub)
    if (plan.action === 'connect' || plan.action === 'claim') {
      await writeAuditLog({ actorId: member.id, action: plan.action === 'claim' ? 'auth.google_claimed' : 'auth.google_connected', resourceType: 'user', resourceId: member.id, ip: req.ip, requestId: req.requestId })
    }
    if (member) {
      await updateUserProfile(member.id, { last_active_at: new Date().toISOString() })
      return res.json(await sessionFor(member))
    }
    if (plan.action === 'needs_signup') {
      // The app runs the signup wizard, then calls again with the answers.
      return res.status(404).json({ message: 'No TwoTickets account for this Google account yet.', code: 'NEEDS_SIGNUP', email: google.email, name: google.name })
    }
    // Nobody can sign in with a password to an account created with Google: the hash is of random bytes. Those
    // can't be guessed, so the cheapest hash will do; a slow one held up everyone else when many people joined at once.
    const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 4)
    const row = await createMemberAccount(
      { email: google.email, passwordHash, profile: req.body.profile, extra: { google_sub: google.sub, email_verified_at: new Date().toISOString() } },
      req
    )
    // isNew: the app goes on to the photo step; an existing member signed in this way goes straight home.
    return res.status(201).json({ ...(await sessionFor(row)), isNew: true })
  })
)

// Connect Google to the signed-in account, so the member can sign in with Google from now on.
router.post(
  '/google/connect',
  credentialLimiter,
  authMiddleware,
  validateBody(googleConnectSchema),
  asyncHandler(async (req, res) => {
    const google = await verifyGoogleIdToken(req.body.idToken, { secret: req.body.secret })
    const owner = await findUserByGoogleSub(google.sub)
    if (owner && owner.id !== req.user.id) {
      throw new AppError('That Google account is already connected to another TwoTickets account.', 409, 'GOOGLE_ACCOUNT_IN_USE')
    }
    if (!owner) {
      // One Google account each. Taking a second one used to replace the first without a word: its owner could not
      // sign in with it any more, and whoever held an unlocked phone for a minute could put in their own.
      const current = await findUserById(req.user.id)
      if (current?.google_sub) {
        throw new AppError('Another Google account is connected to your TwoTickets account already. Email support@ariyoo.app to change it.', 409, 'GOOGLE_ALREADY_CONNECTED')
      }
      try {
        await updateUserProfile(req.user.id, { google_sub: google.sub })
      } catch (error) {
        if (isUniqueViolation(error)) throw new AppError('That Google account is already connected to another TwoTickets account.', 409, 'GOOGLE_ACCOUNT_IN_USE')
        throw error
      }
      await writeAuditLog({ actorId: req.user.id, action: 'auth.google_connected', resourceType: 'user', resourceId: req.user.id, ip: req.ip, requestId: req.requestId })
    }
    const user = await getUserProfile(req.user.id)
    return res.json({ user: ensureUserProfile(user), email: google.email })
  })
)

// The hash of a password nobody has.
const NOBODYS_HASH = '$2a$10$FLgm0QkAeA0xTT3UW2gF4ehKt2VlHYFq/cJAESe5E/blFwkl4SvcW'

/** Whether the password is this account's. A "no" takes as long for an email nobody uses, or an account made with
 * Google (its hash is a cheap one), as for a wrong password: the time must not say who has an account. */
async function passwordMatches(password, account) {
  const hash = account && !account.deleted_at ? account.password_hash : null
  const matches = hash ? await bcrypt.compare(password, hash) : false
  if (!hash || bcrypt.getRounds(hash) < 10) await bcrypt.compare(password, NOBODYS_HASH)
  return matches
}

router.post(
  '/login',
  credentialLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body
    const user = await findUserByEmail(email)

    if (!(await passwordMatches(password, user))) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS')
    }
    assertCanSignIn(user)

    await updateUserProfile(user.id, { last_active_at: new Date().toISOString() })
    return res.json(await sessionFor(user))
  })
)

router.post('/forgot-password', credentialLimiter, validateBody(forgotPasswordSchema), asyncHandler(async (req, res) => {
  const result = await requestPasswordReset(req.body.email)
  const body = { ok: true, message: 'If that email exists, a reset link was sent.' }
  if (env.NODE_ENV !== 'production' && result.devResetUrl) body.devResetUrl = result.devResetUrl
  return res.json(body)
}))

router.post('/reset-password', credentialLimiter, validateBody(resetPasswordSchema), asyncHandler(async (req, res) => {
  try {
    await resetPassword(req.body.token, req.body.password)
  } catch (error) {
    throw new AppError(error.message, error.status || 500, error.status ? error.code : 'RESET_UNAVAILABLE')
  }
  return res.json({ ok: true })
}))

router.post('/verify-email/request', credentialLimiter, authMiddleware, asyncHandler(async (req, res) => {
  const result = await requestEmailVerification(req.user.id)
  const body = { ok: true, alreadyVerified: Boolean(result.alreadyVerified) }
  if (env.NODE_ENV !== 'production' && result.devVerifyUrl) body.devVerifyUrl = result.devVerifyUrl
  return res.json(body)
}))

router.post('/verify-email/confirm', credentialLimiter, validateBody(verifyEmailSchema), asyncHandler(async (req, res) => {
  try {
    await verifyEmail(req.body.token)
  } catch (error) {
    throw new AppError(error.message, error.status || 500, error.status ? error.code : 'VERIFY_UNAVAILABLE')
  }
  return res.json({ ok: true })
}))

router.post('/refresh', validateBody(refreshSchema), asyncHandler(async (req, res) => {
  const { refreshToken } = req.body
  if (!refreshToken) throw new AppError('refreshToken required', 400, 'VALIDATION_ERROR')

  const rotated = await rotateRefreshToken(refreshToken)
  if (!rotated) throw new AppError('Invalid refresh token', 401, 'INVALID_REFRESH')

  const account = await findUserById(rotated.userId)
  if (!account || account.deleted_at || account.is_active === false) {
    throw new AppError('Session ended', 401, 'INVALID_REFRESH')
  }
  const profile = await getUserProfile(rotated.userId)
  const token = signToken({ id: rotated.userId, email: profile.email, authVersion: rotated.authVersion })
  return res.json({
    token,
    refreshToken: rotated.refreshToken,
    refreshExpiresAt: rotated.expiresAt,
    user: ensureUserProfile(profile)
  })
}))

router.post('/logout', validateBody(logoutSchema), authMiddleware, asyncHandler(async (req, res) => {
  const { refreshToken, pushToken } = req.body
  if (refreshToken) await revokeRefreshToken(refreshToken, req.user.id)
  // The next person to sign in on this device must not get the previous user's notifications.
  if (pushToken) await unregisterPushToken(pushToken, req.user.id)
  return res.json({ ok: true })
}))

router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
  const user = await getUserProfile(req.user.id)
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND')
  const platform = await getPlatformStatusForUser(user, { includeMatches: true })
  return res.json({ user: ensureUserProfile(user), platform })
}))

export default router
