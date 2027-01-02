import express from 'express'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { asyncHandler } from '../middleware/errors.js'
import { getOmdbPoster, posterVersion, posterWidth, validPosterSignature } from '../lib/films/omdbPosters.js'
import { logger } from '../lib/logger.js'

const router = express.Router()
const FILE = /^(tt\d{5,10}|[fc]\d{1,9})\.jpg$/
const MONTH = 30 * 24 * 60 * 60

// Images load without a sign-in header, and a scroll through Explore loads dozens, so posters get their own
// generous per-address budget instead of counting against the API's: about 100 new people on one address.
const posterLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10_000,
  keyGenerator: (req) => `poster:${ipKeyGenerator(req.ip || '')}`,
  standardHeaders: false,
  legacyHeaders: false,
  message: { message: 'Too many poster requests', code: 'RATE_LIMITED' }
})

// GET /posters/tt0111161.jpg?s=<signature>&w=780 — the film's poster, fetched from TMDB or OMDb and cached. f3010.jpg: a film
// without an IMDb id, by our own number for it. c3010.jpg&v=2: the one chosen in the admin app.
router.get(
  '/:file',
  posterLimiter,
  asyncHandler(async (req, res) => {
    const imdbId = FILE.exec(req.params.file)?.[1]
    if (!imdbId || !validPosterSignature(imdbId, req.query.s)) {
      return res.status(404).json({ message: 'Poster not found', code: 'NOT_FOUND' })
    }
    let image
    try {
      image = await getOmdbPoster(imdbId, Date.now(), posterWidth(req.query.w), posterVersion(req.query.v))
    } catch (error) {
      logger.warn('Poster unavailable', { imdbId, status: error.status, error: error.message })
      return res.status(502).json({ message: 'Poster temporarily unavailable', code: 'POSTER_UNAVAILABLE' })
    }
    if (!image) {
      res.set('Cache-Control', 'public, max-age=86400')
      return res.status(404).json({ message: 'Poster not found', code: 'NOT_FOUND' })
    }
    res.set({
      'Content-Type': image.type,
      // A better one is being looked for: this one is kept for an hour only.
      'Cache-Control': image.lasting ? `public, max-age=${MONTH}, immutable` : 'public, max-age=3600',
      'Cross-Origin-Resource-Policy': 'cross-origin'
    })
    return res.send(image.body)
  })
)

export default router
