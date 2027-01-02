import express from 'express'
import { adminMiddleware } from '../middleware/admin.js'
import { asyncHandler, AppError } from '../middleware/errors.js'
import { getReportedChat, listModerationQueue, removeUserPhoto, setUserSuspended, updateModerationItem } from '../services/moderationService.js'
import { listVerificationRequests, setUserVerification } from '../services/verificationService.js'
import { validateBody } from '../middleware/validate.js'
import { z } from 'zod'
import { writeAuditLog } from '../services/auditService.js'
import { getCountryProgress, getPlatformStatus, updatePlatformSettings } from '../platformService.js'
import { supabase } from '../supabaseClient.js'
import { getInsights } from '../services/insightsService.js'
import adminApp from './adminApp.js'
import { BODY_MAX, checkAnnouncement, getAnnouncements, sendAnnouncement, testAnnouncement, TITLE_MAX } from '../services/announcementService.js'

const router = express.Router()

router.use(adminMiddleware)

// Written down with who it was, where the sign-in says so.
const audit = (req, entry) => writeAuditLog({ ...entry, metadata: { ...entry.metadata, ...(req.admin?.id ? { by: req.admin.id } : {}) } })

// Ids go into the database's filters: one that can't exist is "not found", not a server error.
router.param('userId', (req, res, next, value) => {
  if (!z.string().uuid().safeParse(value).success) return next(new AppError('User not found', 404, 'NOT_FOUND'))
  next()
})
router.param('id', (req, res, next, value) => {
  if (!/^[1-9]\d{0,14}$/.test(value)) return next(new AppError('Not found', 404, 'NOT_FOUND'))
  next()
})

router.use(adminApp)

router.get(
  '/moderation/queue',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'open'
    const items = await listModerationQueue(status)
    return res.json({ items })
  })
)

const statusSchema = z.object({ status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']) })

router.patch(
  '/moderation/:id',
  validateBody(statusSchema),
  asyncHandler(async (req, res) => {
    const item = await updateModerationItem(Number(req.params.id), req.body.status)
    await audit(req, { action: 'admin.report_status', resourceType: 'report', resourceId: String(item.report_id ?? item.id), metadata: { status: req.body.status }, requestId: req.requestId })
    return res.json({ item })
  })
)

// The chat of a reported pair. Not part of the queue: it is opened one report at a time, and each look is logged.
router.get(
  '/moderation/:id/chat',
  asyncHandler(async (req, res) => {
    const chat = await getReportedChat(Number(req.params.id))
    await audit(req, { action: 'admin.report_chat_view', resourceType: 'report', resourceId: String(chat.reportId), requestId: req.requestId })
    return res.json({ chat })
  })
)

router.get(
  '/verifications',
  asyncHandler(async (req, res) => res.json({ people: await listVerificationRequests() }))
)

const verificationSchema = z.object({
  status: z.enum(['unverified', 'pending', 'verified', 'rejected']),
  notes: z.string().max(500).optional()
})

router.patch(
  '/users/:userId/verification',
  validateBody(verificationSchema),
  asyncHandler(async (req, res) => {
    const user = await setUserVerification(req.params.userId, req.body.status, req.body.notes)
    await audit(req, {
      action: 'admin.verification_update',
      resourceType: 'user',
      resourceId: req.params.userId,
      metadata: { status: req.body.status },
      requestId: req.requestId
    })
    return res.json({ user })
  })
)

const suspendSchema = z.object({ suspended: z.boolean(), reason: z.string().max(500).optional() })

router.patch(
  '/users/:userId/suspension',
  validateBody(suspendSchema),
  asyncHandler(async (req, res) => {
    const user = await setUserSuspended(req.params.userId, req.body.suspended)
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND')
    await audit(req, {
      action: req.body.suspended ? 'admin.user_suspend' : 'admin.user_unsuspend',
      resourceType: 'user',
      resourceId: req.params.userId,
      metadata: { reason: req.body.reason || null },
      requestId: req.requestId
    })
    return res.json({ user })
  })
)

// Takes a reported photo down (the policies give two hours for some of them) without closing the account.
router.delete(
  '/users/:userId/photo',
  asyncHandler(async (req, res) => {
    const user = await removeUserPhoto(req.params.userId)
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND')
    await audit(req, { action: 'admin.photo_remove', resourceType: 'user', resourceId: req.params.userId, requestId: req.requestId })
    return res.json({ user })
  })
)

router.get(
  '/platform',
  asyncHandler(async (req, res) => {
    return res.json({ platform: await getPlatformStatus({ fresh: true }) })
  })
)

const platformSchema = z
  .object({
    maleTarget: z.number().int().min(1).max(1_000_000).optional(),
    femaleTarget: z.number().int().min(1).max(1_000_000).optional(),
    datingOpen: z.boolean().optional(),
    // Regional launch: per-country men AND women needed to open a country on its own, and countries opened by hand.
    countryTarget: z.number().int().min(1).max(1_000_000).optional(),
    openCountries: z.array(z.string().min(2).max(80)).max(250).optional()
  })
  .refine((body) => Object.keys(body).length > 0, 'Send at least one setting')

router.patch(
  '/platform',
  validateBody(platformSchema),
  asyncHandler(async (req, res) => {
    const platform = await updatePlatformSettings(req.body)
    await audit(req, {
      action: 'admin.platform_update',
      resourceType: 'platform_settings',
      resourceId: '1',
      metadata: req.body,
      requestId: req.requestId
    })
    return res.json({ platform })
  })
)

// Country progress for the regional launch (any country name, as members typed it).
router.get(
  '/platform/country',
  asyncHandler(async (req, res) => {
    const country = typeof req.query.name === 'string' ? req.query.name : ''
    if (!country.trim()) throw new AppError('name required', 400, 'VALIDATION_ERROR')
    return res.json({ country: await getCountryProgress(country) })
  })
)

// Give or remove TwoTickets Plus by hand (testers, support, giveaways). days: null ends it now.
router.patch(
  '/users/:userId/plus',
  validateBody(z.object({ days: z.number().int().min(1).max(3650).nullable() })),
  asyncHandler(async (req, res) => {
    const plusUntil = req.body.days ? new Date(Date.now() + req.body.days * 86_400_000).toISOString() : null
    const { data, error } = await supabase
      .from('users')
      .update({ plus_until: plusUntil })
      .eq('id', req.params.userId)
      .select('id, plus_until')
      .maybeSingle()
    if (error) throw error
    if (!data) throw new AppError('User not found', 404, 'NOT_FOUND')
    await audit(req, {
      action: 'admin.plus_update',
      resourceType: 'user',
      resourceId: req.params.userId,
      metadata: { days: req.body.days },
      requestId: req.requestId
    })
    return res.json({ user: data })
  })
)

// Product insights (aggregates only): match outcomes by score, daily-ten drop-off, unseen films,
// searches that found nothing, signup funnel, safety. ?days= sets the period (1-365, default 30).
router.get(
  '/insights',
  asyncHandler(async (req, res) => res.json({ insights: await getInsights(req.query.days) }))
)

// A message of the owner's as a notification: tried on one member's own devices first, then sent to everyone who allowed
// notifications. The service holds the rules.
router.get(
  '/announcements',
  asyncHandler(async (req, res) => {
    const me = z.string().uuid().safeParse(req.query.me)
    return res.json(await getAnnouncements(me.success ? me.data : null))
  })
)

const wordsSchema = { title: z.string().trim().min(1).max(TITLE_MAX), body: z.string().trim().min(1).max(BODY_MAX) }

router.post(
  '/announcements/test',
  validateBody(z.object({ ...wordsSchema, personId: z.string().uuid() })),
  asyncHandler(async (req, res) => res.json({ announcement: await testAnnouncement(req.body) }))
)

router.post(
  '/announcements/send',
  validateBody(z.object({ ...wordsSchema, people: z.number().int().min(1) })),
  asyncHandler(async (req, res) => res.json({ announcement: await sendAnnouncement(req.body) }))
)

router.post(
  '/announcements/:id/check',
  asyncHandler(async (req, res) => res.json({ announcement: await checkAnnouncement(Number(req.params.id)) }))
)

router.get(
  '/feedback',
  asyncHandler(async (req, res) => {
    const status = ['new', 'read', 'done'].includes(req.query.status) ? req.query.status : 'new'
    const { data, error } = await supabase
      .from('feedback')
      .select('id, category, message, app_version, platform, status, created_at')
      .eq('status', status)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) throw error
    return res.json({ items: data || [] })
  })
)

router.patch(
  '/feedback/:id',
  validateBody(z.object({ status: z.enum(['new', 'read', 'done']) })),
  asyncHandler(async (req, res) => {
    const { error } = await supabase.from('feedback').update({ status: req.body.status }).eq('id', Number(req.params.id))
    if (error) throw error
    return res.json({ ok: true })
  })
)

export default router
