import express from 'express'
import rateLimit from 'express-rate-limit'
import { authMiddleware } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/errors.js'
import { createChallenge, createThreeChallenge, getMyChallenge, getMyThreeChallenges, threePickOptions } from '../services/challengeService.js'

// The signed-in side of taste challenges. Opening and answering one is public (routes/public.js).
const router = express.Router()

router.post(
  '/',
  authMiddleware,
  asyncHandler(async (req, res) => res.status(201).json({ challenge: await createChallenge(req.user.id) }))
)

router.get(
  '/today',
  authMiddleware,
  asyncHandler(async (req, res) => res.json(await getMyChallenge(req.user.id)))
)

// Three-film friend challenges. Making links is limited per member on top of the daily cap in the service.
const threeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => `three:${req.user?.id || 'anon'}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many challenges at once. Try again in a few minutes.', code: 'RATE_LIMITED' }
})

router.get(
  '/three',
  authMiddleware,
  asyncHandler(async (req, res) => res.json(await getMyThreeChallenges(req.user.id)))
)

router.get(
  '/three/films',
  authMiddleware,
  asyncHandler(async (req, res) => res.json({ films: await threePickOptions(req.user.id) }))
)

router.post(
  '/three',
  authMiddleware,
  threeLimiter,
  asyncHandler(async (req, res) => res.status(201).json({ challenge: await createThreeChallenge(req.user.id, req.body?.movieIds) }))
)

export default router
