import { z } from 'zod'
import { readWebPushToken } from '../lib/webPushToken.js'

// Country names are compared for the regional launch, so store them trimmed with single spaces.
export const countryField = z.string().transform((value) => value.trim().replace(/\s+/g, ' ')).pipe(z.string().min(2).max(80))
// Trimmed before it is measured, so a name can't be blank spaces.
export const nameField = z.string().trim().min(2).max(80)
// The database keeps film ids as 32-bit numbers and refuses to look for a larger one.
export const filmIdField = z.number().int().positive().max(2147483647)

function firstFieldMessage(fieldErrors) {
  const first = Object.entries(fieldErrors || {}).find(([, messages]) => Array.isArray(messages) && messages.length)
  return first ? `${first[0]}: ${first[1][0]}` : 'Validation failed'
}

export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors
      return res.status(400).json({
        message: firstFieldMessage(fieldErrors),
        code: 'VALIDATION_ERROR',
        details: fieldErrors,
        requestId: req.requestId
      })
    }
    req.body = parsed.data
    next()
  }
}

export function validateQuery(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
        requestId: req.requestId
      })
    }
    req.query = parsed.data
    next()
  }
}

export const signupSchema = z
  .object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(128),
  name: nameField,
  age: z.coerce.number().int().min(18).max(100),
  country: countryField,
  city: z.string().max(80).optional(),
  bio: z.string().max(280).optional(),
  // Only needed for dating: people here for films & friends can skip it.
  gender: z.enum(['male', 'female', 'nonbinary']).optional(),
  // Who they want to see in the deck; defaults from gender when left out (see lib/datingEligibility.js).
  interestedIn: z.array(z.enum(['male', 'female', 'nonbinary'])).min(1).max(3).optional(),
  // "Here for": films & friends only (false) or dating too (true, the default for older clients).
  datingEnabled: z.boolean().optional(),
  termsAccepted: z.literal(true),
  referralCode: z.string().max(32).optional()
  })
  .refine((body) => body.datingEnabled === false || Boolean(body.gender), {
    message: 'Choose how you identify to use dating',
    path: ['gender']
  })

// Google or Apple sign-in. `profile` (the sign-up's answers) is only needed to create a new account; without it, an
// unknown account gets NEEDS_SIGNUP so the app can run sign-up first. Sign-up asks for a name and age
// (TwoTickets is 18+, so an age under 18 or none at all is refused), then Google or Apple, then the member's four
// films; country is optional. The terms box, with its 18+ line, is still required.
const signUpAnswers = z
  .object({
    name: nameField,
    age: z.coerce.number().int().min(18).max(100),
    country: countryField.optional(),
    gender: z.enum(['male', 'female', 'nonbinary']).optional(),
    interestedIn: z.array(z.enum(['male', 'female', 'nonbinary'])).min(1).max(3).optional(),
    datingEnabled: z.boolean().optional(),
    termsAccepted: z.literal(true),
    referralCode: z.string().max(32).optional()
  })
  .refine((body) => body.datingEnabled === false || Boolean(body.gender), { message: 'Choose how you identify to use dating', path: ['gender'] })
  .optional()

const idToken = z.string().min(20).max(5000)
const signInSecret = z.string().min(32).max(200)
// Google: only with a token that came back through the phone's browser (nonceMatches in services/googleAuthService.js).
const googleSecret = signInSecret.optional()

export const googleSignInSchema = z.object({ idToken, secret: googleSecret, profile: signUpAnswers })
export const googleConnectSchema = z.object({ idToken, secret: googleSecret })

// Apple: always (services/appleAuthService.js).
export const appleSignInSchema = z.object({ idToken, secret: signInSecret, profile: signUpAnswers })
export const appleConnectSchema = z.object({ idToken, secret: signInSecret })
export const appleRevokeSchema = z.object({ code: z.string().min(1).max(2000) })

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128)
})

export const swipeSchema = z.object({
  targetId: z.string().uuid(),
  action: z.enum(['like', 'pass'])
})

export const messageSchema = z.object({
  toUserId: z.string().uuid(),
  // Trimmed first: a message of only spaces is refused here instead of failing in the database.
  text: z.string().trim().min(1).max(2000)
})

// Must match the reports.reason / reports.details constraints in the database.
// 'underage': someone who seems under 18, or anything sexual involving a child. Needs the
// 20261221120000_report_reason_underage migration (the reports table checks the reason).
export const REPORT_REASONS = ['spam', 'harassment', 'fake_profile', 'inappropriate', 'underage', 'other']

export const reportSchema = z.object({
  userId: z.string().uuid(),
  reason: z.enum(REPORT_REASONS),
  details: z.string().max(1000).optional(),
  block: z.boolean().optional()
})

export const blockSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().max(200).optional()
})

export const forgotPasswordSchema = z.object({
  email: z.string().email()
})

export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password: z.string().min(8).max(128)
})

export const verifyEmailSchema = z.object({
  token: z.string().min(20)
})

const refreshTokenField = z.string().regex(/^[a-f0-9]{96}$/)
// A phone's app gives Expo's token, the web version its browser's address and keys (lib/webPushToken.js).
export const pushTokenField = z.union([
  z.string().max(256).regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/),
  z.string().max(2000).refine((token) => readWebPushToken(token) !== null, 'Not a push address')
])
export const refreshSchema = z.object({ refreshToken: refreshTokenField })
export const logoutSchema = z.object({
  refreshToken: refreshTokenField.nullish(),
  pushToken: pushTokenField.nullish()
})
