import express from 'express'
import { z } from 'zod'
import { getUserProfile, updateUserProfile, ensureUserProfile, findUserById } from '../db.js'
import { authMiddleware } from '../middleware/auth.js'
import { asyncHandler, AppError } from '../middleware/errors.js'
import { countryField, filmIdField, nameField, validateBody } from '../middleware/validate.js'
import { containsBlockedContent } from '../lib/contentFilter.js'
import { detectImageType, uploadAvatar } from '../services/storageService.js'
import { writeAuditLog } from '../services/auditService.js'
import { saveProfilePhotoRecord, syncProfileCompletion } from '../services/profileService.js'
import { setUserVerification } from '../services/verificationService.js'
import { getTasteStats } from '../services/filmService.js'
import { getOwnTasteCardPreview, setTasteCardPublic } from '../services/growthService.js'
import { getNextStamp, setStampPins } from '../services/stampService.js'
import { MAX_HATED_PICKS, MAX_LEGACY_TOP, MAX_LOVED_PICKS, setFavoriteFilm, setFilmPicks, setTopFilms } from '../services/topFilmsService.js'
import { normalizeInterestedIn } from '../lib/datingEligibility.js'
import { MAX_PROMPT_ANSWER, MAX_PROMPTS, PROFILE_PROMPTS, normalizePrompts } from '../lib/profilePrompts.js'

const router = express.Router()

const profileUpdateSchema = z.object({
  name: nameField.optional(),
  city: z.string().trim().max(80).optional(),
  // Empty clears it: country is optional, so a member can take it off their profile again.
  country: z.union([z.string().trim().length(0), countryField]).optional(),
  bio: z.string().max(280).optional(),
  age: z.coerce.number().int().min(18).max(100).optional(),
  // Other members can see these, so they are limited and checked like the rest of the profile text.
  hobbies: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  gender: z.enum(['male', 'female', 'nonbinary']).optional(),
  datingEnabled: z.boolean().optional(),
  interestedIn: z.array(z.enum(['male', 'female', 'nonbinary'])).min(1).max(3).optional(),
  prompts: z
    .array(z.object({ key: z.enum(Object.keys(PROFILE_PROMPTS)), answer: z.string().max(MAX_PROMPT_ANSWER) }))
    .max(MAX_PROMPTS)
    .optional(),
  discoveryPrefs: z
    .object({
      minAge: z.number().int().min(18).max(100).optional(),
      maxAge: z.number().int().min(18).max(100).optional(),
      countries: z.array(z.string().trim().max(80)).max(60).optional(),
      // TwoTickets Plus: only show people at or above this taste match (ignored without Plus).
      minScore: z.number().int().min(0).max(95).optional()
    })
    .optional()
})

const avatarSchema = z.object({
  imageBase64: z.string().min(20),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp'])
})

router.get(
  '/profile',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = await getUserProfile(req.user.id, { account: req.account })
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND')
    return res.json({ user: ensureUserProfile(user) })
  })
)

router.put(
  '/profile',
  authMiddleware,
  validateBody(profileUpdateSchema),
  asyncHandler(async (req, res) => {
    const { name, city, country, bio, hobbies, age, discoveryPrefs, gender, interestedIn, prompts, datingEnabled } = req.body
    const promptAnswers = (prompts || []).map((p) => p.answer)
    if ([name, bio, city, country, ...promptAnswers, ...(hobbies || [])].some(containsBlockedContent)) {
      throw new AppError('Your profile text breaks our community rules.', 422, 'CONTENT_BLOCKED')
    }
    const updates = {}

    if (name) updates.display_name = name
    if (city !== undefined) updates.city = city
    if (country !== undefined) updates.country = country
    // Sign-up copies the country into city, and profiles show the city when there is no country.
    if (country === '' && city === undefined) updates.city = ''
    if (bio !== undefined) updates.bio = bio
    if (age !== undefined) updates.age = age
    if (hobbies) updates.hobbies = hobbies
    if (discoveryPrefs) updates.discovery_prefs = discoveryPrefs
    if (gender) updates.gender = gender
    if (interestedIn || gender) {
      const current = interestedIn ? null : await findUserById(req.user.id)
      updates.interested_in = normalizeInterestedIn(interestedIn || current?.interested_in, gender || current?.gender)
    }
    if (prompts) updates.prompts = normalizePrompts(prompts)
    if (datingEnabled !== undefined) updates.dating_enabled = datingEnabled
    if (datingEnabled === true && (!gender || age === undefined)) {
      const current = await findUserById(req.user.id)
      if (!gender && !current?.gender) throw new AppError('Choose how you identify before turning on dating.', 400, 'GENDER_REQUIRED')
      // Sign-up no longer asks for age (name, Google and four films). Meeting people needs it: 18+.
      if (age === undefined && !Number.isInteger(current?.age)) throw new AppError('Add your age before turning on dates. TwoTickets is 18+.', 400, 'AGE_REQUIRED')
    }
    updates.last_active_at = new Date().toISOString()

    const row = await updateUserProfile(req.user.id, updates)
    const state = await syncProfileCompletion(req.user.id)

    const user = await getUserProfile(req.user.id)
    return res.json({ user: ensureUserProfile(user), profile: state })
  })
)

router.post(
  '/avatar',
  authMiddleware,
  validateBody(avatarSchema),
  asyncHandler(async (req, res) => {
    const buffer = Buffer.from(req.body.imageBase64, 'base64')
    if (buffer.length > 2_500_000) throw new AppError('Image too large (max 2.5MB)', 400, 'FILE_TOO_LARGE')

    const detected = detectImageType(buffer)
    if (!detected) throw new AppError('Upload a JPEG, PNG or WebP photo', 400, 'INVALID_IMAGE')

    const publicUrl = await uploadAvatar(req.user.id, buffer, detected)
    const state = await saveProfilePhotoRecord(req.user.id, publicUrl, true)

    await writeAuditLog({
      actorId: req.user.id,
      action: 'profile.avatar_upload',
      resourceType: 'user',
      resourceId: req.user.id,
      requestId: req.requestId
    })

    const user = await getUserProfile(req.user.id)
    return res.json({ user: ensureUserProfile(user), photoUrl: publicUrl, profile: state })
  })
)

router.get(
  '/profile/completeness',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = await getUserProfile(req.user.id)
    const completion = user?.profile_completion ?? 0
    const missing = []
    if (completion < 100) {
      if (!user.photo_url) missing.push('photo')
      if (!user.bio) missing.push('bio')
      if (!user.country) missing.push('country')
      if (!user.email_verified) missing.push('email_verification')
    }
    return res.json({ completion, complete: completion >= 80, missing })
  })
)

const verificationRequestSchema = z.object({
  notes: z.string().max(500).optional()
})

router.post(
  '/verification/request',
  authMiddleware,
  validateBody(verificationRequestSchema),
  asyncHandler(async (req, res) => {
    // Asking again must not take away a badge already given (it used to reset it to pending).
    const current = await findUserById(req.user.id)
    if (current?.verification_status === 'verified') {
      return res.json({ user: { id: current.id, verification_status: current.verification_status, verified_at: current.verified_at } })
    }
    const user = await setUserVerification(req.user.id, 'pending', req.body.notes || 'User requested verification')
    return res.json({ user })
  })
)

// One all-time favourite film (or null to clear): the film loved most. Kept for older app versions; the
// film moves to first and the other loved pick moves down.
const favoriteSchema = z.object({ movieId: filmIdField.nullable() })

router.put(
  '/favorite',
  authMiddleware,
  validateBody(favoriteSchema),
  asyncHandler(async (req, res) => {
    await setFavoriteFilm(req.user.id, req.body.movieId)
    const user = await getUserProfile(req.user.id)
    return res.json({ user: ensureUserProfile(user) })
  })
)

// Older app versions' Top Four/Five, number one first: the first two become the loved picks.
const topFilmsSchema = z.object({ movieIds: z.array(filmIdField).max(MAX_LEGACY_TOP) })

router.put(
  '/top-films',
  authMiddleware,
  validateBody(topFilmsSchema),
  asyncHandler(async (req, res) => {
    await setTopFilms(req.user.id, req.body.movieIds)
    const user = await getUserProfile(req.user.id)
    return res.json({ user: ensureUserProfile(user) })
  })
)

// Picks: the two films you love most (the one loved most first) and the two you can't stand. Both
// lead matching. A film can't be in both lists.
const filmPicksSchema = z.object({
  loved: z.array(filmIdField).max(MAX_LOVED_PICKS),
  hated: z.array(filmIdField).max(MAX_HATED_PICKS)
})

router.put(
  '/film-picks',
  authMiddleware,
  validateBody(filmPicksSchema),
  asyncHandler(async (req, res) => {
    await setFilmPicks(req.user.id, req.body)
    const user = await getUserProfile(req.user.id)
    return res.json({ user: ensureUserProfile(user) })
  })
)

router.get(
  '/taste-stats',
  authMiddleware,
  asyncHandler(async (req, res) => {
    return res.json({ stats: await getTasteStats(req.user.id, { account: req.account }) })
  })
)

// The film stamp closest to its next tier, for the line above Today's films.
router.get(
  '/next-stamp',
  authMiddleware,
  asyncHandler(async (req, res) => res.json(await getNextStamp(req.user.id, { account: req.account })))
)

// Pins up to three held film stamps for others to see (an empty list shows their best three).
router.put(
  '/stamp-pins',
  authMiddleware,
  validateBody(z.object({ keys: z.array(z.string().min(1).max(120)).max(3) })),
  asyncHandler(async (req, res) => res.json(await setStampPins(req.user.id, req.body.keys)))
)

// The member's own taste card as anyone with the link would see it (public or not yet).
router.get(
  '/taste-card/preview',
  authMiddleware,
  asyncHandler(async (req, res) => res.json(await getOwnTasteCardPreview(req.user.id)))
)

// Turns the public taste card (/taste/<friend code>) on or off.
router.put(
  '/taste-card',
  authMiddleware,
  validateBody(z.object({ public: z.boolean() })),
  asyncHandler(async (req, res) => {
    return res.json(await setTasteCardPublic(req.user.id, req.body.public))
  })
)

export default router
