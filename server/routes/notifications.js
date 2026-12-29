import express from 'express'
import { z } from 'zod'
import { authMiddleware } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/errors.js'
import { validateBody, pushTokenField } from '../middleware/validate.js'
import { registerPushToken, unregisterPushToken } from '../services/notificationService.js'
import { webPushPublicKey } from '../services/webPushService.js'

const router = express.Router()

const registerSchema = z.object({
  token: pushTokenField,
  platform: z.enum(['ios', 'android', 'web'])
})

router.post(
  '/register',
  authMiddleware,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const result = await registerPushToken(req.user.id, req.body.token, req.body.platform)
    return res.json(result)
  })
)

// Someone switches notifications off on this device and stays signed in. (Signing out does it too: routes/auth.js.)
router.post(
  '/unregister',
  authMiddleware,
  validateBody(z.object({ token: pushTokenField })),
  asyncHandler(async (req, res) => {
    await unregisterPushToken(req.body.token, req.user.id)
    return res.json({ ok: true })
  })
)

// The web version signs its browser up with this key. It is public by design.
router.get('/web-key', authMiddleware, (_req, res) => res.json({ publicKey: webPushPublicKey() }))

export default router
