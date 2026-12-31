import express from 'express'
import { z } from 'zod'
import { authMiddleware } from '../middleware/auth.js'
import { asyncHandler, AppError } from '../middleware/errors.js'
import { validateBody } from '../middleware/validate.js'
import { getReferralInfo } from '../datingService.js'
import { authRateLimiter } from '../middleware/security.js'
import { acceptFriend, addFriendByCode, compareWith, listFriendRequests, listFriends, readCircle, removeFriend } from '../services/friendsService.js'

const router = express.Router()
// The answer says whether a code exists, and asking rings the other person's phone: neither may be quick to repeat.
const codeLimiter = authRateLimiter({ name: 'friend-code' })
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

router.param('userId', (req, res, next, value) => {
  if (!UUID_RE.test(value)) return next(new AppError('Not found', 404, 'NOT_FOUND'))
  next()
})

router.get(
  '/',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const circle = readCircle(req.user.id)
    const [friends, asked, referral] = await Promise.all([
      listFriends(req.user.id, circle),
      listFriendRequests(req.user.id, circle),
      getReferralInfo(req.user.id, { account: req.account })
    ])
    return res.json({ friends, ...asked, myCode: referral.code })
  })
)

router.post(
  '/',
  codeLimiter,
  authMiddleware,
  validateBody(z.object({ code: z.string().trim().min(4).max(32) })),
  asyncHandler(async (req, res) => {
    const result = await addFriendByCode(req.user.id, req.body.code)
    return res.status(201).json(result)
  })
)

router.post(
  '/:userId/accept',
  authMiddleware,
  asyncHandler(async (req, res) => {
    return res.json(await acceptFriend(req.user.id, req.params.userId))
  })
)

router.delete(
  '/:userId',
  authMiddleware,
  asyncHandler(async (req, res) => {
    return res.json(await removeFriend(req.user.id, req.params.userId))
  })
)

// Taste comparison + "watch together" ideas with a film friend or a dating match.
router.get(
  '/compare/:userId',
  authMiddleware,
  asyncHandler(async (req, res) => {
    return res.json(await compareWith(req.user.id, req.params.userId))
  })
)

export default router
