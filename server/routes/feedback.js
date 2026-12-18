import express from 'express'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { z } from 'zod'
import { authMiddleware } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/errors.js'
import { validateBody } from '../middleware/validate.js'
import { supabase } from '../supabaseClient.js'
import { logger } from '../lib/logger.js'
import { scrubReport } from '../lib/scrubReport.js'

const router = express.Router()

const feedbackSchema = z.object({
  category: z.enum(['bug', 'idea', 'film', 'other']),
  message: z.string().trim().min(3).max(2000),
  appVersion: z.string().max(32).optional(),
  platform: z.enum(['ios', 'android', 'web']).optional()
})

router.post(
  '/',
  authMiddleware,
  validateBody(feedbackSchema),
  asyncHandler(async (req, res) => {
    const { category, message, appVersion, platform } = req.body
    const { error } = await supabase.from('feedback').insert({
      user_id: req.user.id,
      category,
      message,
      app_version: appVersion || null,
      platform: platform || null
    })
    if (error) throw error
    return res.status(201).json({ ok: true })
  })
)

// Error reports from the apps (crashes, a failed Google sign-in, a screen that broke), so problems testers hit
// show in the API's logs as client_error lines. No sign-in needed (a crash can happen before it), no
// account details, a short message and stack only, and a modest allowance per address.
const reportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => `client-error:${ipKeyGenerator(req.ip || '')}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many reports', code: 'RATE_LIMITED' }
})

const clientErrorSchema = z.object({
  kind: z.string().trim().min(1).max(40),
  message: z.string().max(500),
  stack: z.string().max(2000).optional(),
  screen: z.string().max(120).optional(),
  appVersion: z.string().max(32).optional(),
  platform: z.enum(['ios', 'android', 'web']).optional(),
  fatal: z.boolean().optional()
})

router.post(
  '/client-errors',
  reportLimiter,
  validateBody(clientErrorSchema),
  asyncHandler(async (req, res) => {
    const { kind, message, stack, screen, appVersion, platform, fatal } = req.body
    logger.warn('client_error', {
      kind,
      message: scrubReport(message),
      stack: stack ? scrubReport(stack).split('\n').slice(0, 8).join('\n') : undefined,
      screen: screen ? scrubReport(screen) : undefined,
      appVersion,
      platform,
      fatal: Boolean(fatal)
    })
    return res.status(202).json({ ok: true })
  })
)

export default router
