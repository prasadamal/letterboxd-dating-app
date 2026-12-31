import express from 'express'
import jwt from 'jsonwebtoken'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { env } from '../config/env.js'
import { asyncHandler } from '../middleware/errors.js'
import { stillSignedIn } from '../middleware/auth.js'
import { findUserById } from '../db.js'
import { getPublicTasteCard } from '../services/growthService.js'
import { answerChallenge, getPublicChallenge } from '../services/challengeService.js'
import { dailyNumber, getPublicDailyWithCommunity } from '../services/dailyService.js'

// Unauthenticated, read-only endpoints for shared links.
const router = express.Router()

router.get(
  '/taste/:code',
  asyncHandler(async (req, res) => {
    return res.json({ card: await getPublicTasteCard(req.params.code) })
  })
)

// Answering a challenge needs no account. A link goes round a whole class or office on one address, so the
// allowance is for each link there, with a wider one for the address. A link takes 200 answers in all.
const answerLimiter = (limit, linkOf) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    keyGenerator: (req) => `challenge:${ipKeyGenerator(req.ip || '')}:${linkOf(req)}`,
    standardHeaders: false,
    legacyHeaders: false,
    message: { message: 'Too many answers from here. Try again in a few minutes.', code: 'RATE_LIMITED' }
  })

// A signed-in viewer is remembered on their answer (and can't answer their own challenge); anyone else
// answers anonymously. An invalid token is simply ignored here, and so is one of an account that was deleted,
// suspended or signed out everywhere: its id must not be kept with an answer.
async function optionalViewer(req) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  let claims
  try {
    claims = jwt.verify(header.slice(7), env.JWT_SECRET, { algorithms: ['HS256'] })
  } catch {
    return null
  }
  return claims?.id && stillSignedIn(claims, await findUserById(claims.id)) ? claims.id : null
}

// Today's ten for someone who hasn't made an account yet: they swipe first and sign in at "See how everyone
// voted". Their answers stay on their phone until then; this only reads, mostly from memory. A generous allowance per
// address: mobile carriers put many people behind one, and a link that goes round brings them all at once.
const dailyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  keyGenerator: (req) => `public-daily:${ipKeyGenerator(req.ip || '')}`,
  standardHeaders: false,
  legacyHeaders: false,
  message: { message: 'Too many tries from here. Try again in a few minutes.', code: 'RATE_LIMITED' }
})

router.get(
  '/daily',
  dailyLimiter,
  asyncHandler(async (req, res) => res.json({ movies: await getPublicDailyWithCommunity(), number: dailyNumber() }))
)

router.get(
  '/challenges/:code',
  asyncHandler(async (req, res) => res.json({ challenge: await getPublicChallenge(req.params.code) }))
)

router.post(
  '/challenges/:code/answers',
  answerLimiter(100, (req) => String(req.params.code).trim().toUpperCase().slice(0, 40)),
  answerLimiter(400, () => 'all'),
  asyncHandler(async (req, res) => {
    const { name, answers } = req.body || {}
    const result = await answerChallenge(req.params.code, { name, answers }, await optionalViewer(req))
    return res.status(201).json({ result })
  })
)

export default router
