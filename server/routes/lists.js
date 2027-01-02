import express from 'express'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { z } from 'zod'
import { authMiddleware, optionalViewer } from '../middleware/auth.js'
import { AppError, asyncHandler } from '../middleware/errors.js'
import { filmIdField, validateBody } from '../middleware/validate.js'
import { changeList, createList, deleteList, filmListsOn, getList, LIST_FILMS, listsFor } from '../services/filmListsService.js'
import { touchListNews } from '../services/listNewsService.js'

// Lists of films that members make (services/filmListsService.js). Until FILM_LISTS=on there is nothing here.
const router = express.Router()
router.use((_req, _res, next) => next(filmListsOn() ? undefined : new AppError('Not found', 404, 'NOT_FOUND')))

const CODE = /^[A-HJ-NP-Z2-9]{8}$/
router.param('code', (req, _res, next, value) => {
  const code = String(value).trim().toUpperCase()
  if (!CODE.test(code)) return next(new AppError('This list isn’t there any more.', 404, 'NOT_FOUND'))
  req.listCode = code
  next()
})

// A link goes round a whole class on one address; nobody tries codes at this pace.
const lookLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  keyGenerator: (req) => `film-list:${ipKeyGenerator(req.ip || '')}`,
  standardHeaders: false,
  legacyHeaders: false,
  message: { message: 'Too many tries from here. Try again in a few minutes.', code: 'RATE_LIMITED' }
})

// The title's own rules, with words of their own, are in the service.
const body = validateBody(z.object({ title: z.string().max(400), movieIds: z.array(filmIdField).max(LIST_FILMS + 20) }))

router.get(
  '/',
  authMiddleware,
  asyncHandler(async (req, res) => {
    touchListNews()
    return res.json(await listsFor(req.user.id))
  })
)
router.post('/', authMiddleware, body, asyncHandler(async (req, res) => res.status(201).json({ list: await createList(req.user.id, req.body) })))
// Open to whoever has the link, with or without an account.
router.get('/:code', lookLimiter, asyncHandler(async (req, res) => res.json({ list: await getList(req.listCode, await optionalViewer(req)) })))
router.put('/:code', authMiddleware, body, asyncHandler(async (req, res) => res.json({ list: await changeList(req.user.id, req.listCode, req.body) })))
router.delete('/:code', authMiddleware, asyncHandler(async (req, res) => res.json(await deleteList(req.user.id, req.listCode))))

export default router
