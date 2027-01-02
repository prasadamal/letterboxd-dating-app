import express from 'express'
import { createHealthHandler } from './health.js'
import { touchFilmNews } from './services/filmNewsService.js'
import { touchPosters } from './services/posterAheadService.js'
import { touchListNews } from './services/listNewsService.js'
import { filmEditsReady } from './services/filmEditsService.js'
import cors from 'cors'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

import { env, missingProductionConfig } from './config/env.js'
import { logger } from './lib/logger.js'
import { storableBody } from './lib/storableText.js'
import { trustedProxies, visitorFromGateway } from './lib/visitorAddress.js'
import { onSupabase } from './lib/host.js'
import { answerAfterUpload } from './middleware/answerAfterUpload.js'
import { requestIdMiddleware } from './middleware/requestId.js'
import { applySecurityMiddleware } from './middleware/security.js'
import { errorHandler, notFoundHandler, asyncHandler } from './middleware/errors.js'
import { supabase } from './supabaseClient.js'

import authRoutes from './routes/auth.js'
import moviesRoutes from './routes/movies.js'
import matchesRoutes from './routes/matches.js'
import usersRoutes from './routes/users.js'
import messagesRoutes from './routes/messages.js'
import platformRoutes from './routes/platform.js'
import datingRoutes from './routes/dating.js'
import safetyRoutes from './routes/safety.js'
import notificationsRoutes from './routes/notifications.js'
import adminRoutes from './routes/admin.js'
import internalRoutes from './routes/internal.js'
import friendsRoutes from './routes/friends.js'
import feedbackRoutes from './routes/feedback.js'
import publicRoutes from './routes/public.js'
import challengesRoutes from './routes/challenges.js'
import listsRoutes from './routes/lists.js'
import { getPublicChallenge } from './services/challengeService.js'
import { challengePreviewHtml } from './lib/linkPreview.js'
import billingRoutes from './routes/billing.js'
import postersRoutes from './routes/posters.js'
import { configureOmdbPosters } from './lib/films/omdbPosters.js'
import { posterStore } from './services/posterStore.js'
import { openApiDocument } from './openapi/spec.js'
import swaggerUi from 'swagger-ui-express'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// Sites allowed to call the API from a browser. The web version of the app runs on ariyoo.app (built from
// mobile/, see mobile/scripts/build-web.mjs); the phone apps don't send an Origin and aren't affected.
export const WEB_APP_ORIGINS = ['https://ariyoo.app', 'https://www.ariyoo.app']

export function apiDocsEnabled(configuration = env) {
  if (configuration.API_DOCS) return configuration.API_DOCS === 'on'
  return configuration.NODE_ENV !== 'production'
}

export function corsOrigin({ isProduction, clientUrl = env.CLIENT_URL } = {}) {
  if (!isProduction && !clientUrl) return '*'
  return [...WEB_APP_ORIGINS, ...(clientUrl ? [clientUrl.replace(/\/$/, '')] : [])]
}

export function createApp() {
  const app = express()
  const distPath = path.join(__dirname, '..', 'dist')
  const isProduction = env.NODE_ENV === 'production'

  // Behind a hosting proxy every request would otherwise share the proxy's IP and one rate-limit bucket.
  app.set('trust proxy', trustedProxies(env.TRUST_PROXY, { isProduction, gatewayInFront: onSupabase() }))
  if (onSupabase()) app.use(visitorFromGateway, answerAfterUpload)

  app.use(requestIdMiddleware)
  app.use((req, res, next) => {
    req.log = logger.child({ requestId: req.requestId })
    next()
  })

  applySecurityMiddleware(app)

  app.use(
    cors({
      origin: corsOrigin({ isProduction }),
      credentials: true,
      // A browser asks before nearly every call whether it may make it. It remembers the answer for two hours (Chrome's
      // limit) instead of five seconds: each question is a function call on Supabase.
      maxAge: 7200
    })
  )
  // Avatar uploads arrive base64-encoded (~4/3 of the 2.5MB image cap); everything else stays small.
  app.use(['/api/users/avatar', '/api/v1/users/avatar'], express.json({ limit: '4mb' }))
  // A Letterboxd import carries a whole film history (names, years, stars and dates only).
  app.use(['/api/movies/import/letterboxd', '/api/v1/movies/import/letterboxd'], express.json({ limit: '2mb' }))
  app.use(express.json({ limit: '200kb' }))
  app.use(express.urlencoded({ extended: false, limit: '200kb', parameterLimit: 100 }))
  app.use(storableBody)
  // User profiles, chat and session tokens must never be stored by shared caches.
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })

  const ready = createHealthHandler({ database: supabase, configuration: env, missingConfig: missingProductionConfig })
  // GitHub's keep-alive asks here every day, so the film list is looked after even when nobody opens the app.
  const alive = (_req, _res, next) => {
    touchFilmNews()
    touchPosters()
    touchListNews()
    next()
  }
  app.get('/api/health', alive, ready)
  app.get('/api/v1/health', alive, ready)
  app.get('/api/v1/health/live', (_req, res) => res.json({ ok: true }))

  app.get('/api/v1/health/db', asyncHandler(async (req, res) => {
    const { error } = await supabase.from('users').select('id').limit(1)
    res.status(error ? 503 : 200).json({ ok: !error, db: error ? 'down' : 'up' })
  }))

  app.get('/api/v1/health/storage', asyncHandler(async (req, res) => {
    const { data, error } = await supabase.storage.from('avatars').list('', { limit: 1 })
    res.status(error ? 503 : 200).json({ ok: !error, storage: error ? 'down' : 'up', sample: (data || []).length })
  }))

  // The API map is for development; in production it stays off unless API_DOCS=on.
  if (apiDocsEnabled(env)) {
    app.get('/api/v1/openapi.json', (req, res) => {
      res.json(openApiDocument)
    })

    app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument, { customSiteTitle: 'TwoTickets API' }))
    app.get('/api/openapi.json', (req, res) => res.json(openApiDocument))
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument, { customSiteTitle: 'TwoTickets API' }))
  }

  // Posters are served from this API's own address (the keys stay here); see lib/films/omdbPosters.js.
  configureOmdbPosters({
    apiKey: env.OMDB_API_KEY,
    tmdbKey: env.TMDB_API_KEY,
    baseUrl: env.API_PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || env.APP_PUBLIC_URL || `http://localhost:${env.PORT || 4000}`,
    secret: env.POSTER_SIGNING_SECRET || env.JWT_SECRET,
    previousSecret: env.POSTER_SIGNING_SECRET ? env.JWT_SECRET : null,
    enabled: env.OMDB_POSTERS !== 'off',
    tmdbEnabled: env.TMDB_POSTERS !== 'off',
    store: posterStore,
    logger
  })

  // What the owner set by hand goes with every film shown. Waits once after the server has started, then never.
  const withFilms = (_req, _res, next) => void filmEditsReady().then(() => next(), next)
  const mount = (prefix) => {
    app.use(['movies', 'matches', 'users', 'dating', 'friends', 'public', 'challenges', 'lists'].map((part) => `${prefix}/${part}`), withFilms)
    app.use(`${prefix}/auth`, authRoutes)
    app.use(`${prefix}/movies`, moviesRoutes)
    app.use(`${prefix}/matches`, matchesRoutes)
    app.use(`${prefix}/users`, usersRoutes)
    app.use(`${prefix}/messages`, messagesRoutes)
    app.use(`${prefix}/platform`, platformRoutes)
    app.use(`${prefix}/dating`, datingRoutes)
    app.use(`${prefix}/safety`, safetyRoutes)
    app.use(`${prefix}/notifications`, notificationsRoutes)
    app.use(`${prefix}/admin`, adminRoutes)
    app.use(`${prefix}/internal`, internalRoutes)
    app.use(`${prefix}/friends`, friendsRoutes)
    app.use(`${prefix}/feedback`, feedbackRoutes)
    app.use(`${prefix}/public`, publicRoutes)
    app.use(`${prefix}/challenges`, challengesRoutes)
    app.use(`${prefix}/lists`, listsRoutes)
    app.use(`${prefix}/billing`, billingRoutes)
    app.use(`${prefix}/posters`, postersRoutes)
  }

  mount('/api/v1')
  mount('/api')

  // The web build's pages (/admin, which is on ariyoo.app too, password reset, email verification, challenge previews) are served by the Render
  // site. A Supabase function has no files to serve them from, and Supabase sends web pages from functions as plain text.
  if (isProduction && !onSupabase() && fs.existsSync(distPath)) {
    // Challenge links get their own preview title and description in WhatsApp, Telegram, Instagram…
    const shell = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8')
    app.get('/c/:code', async (req, res) => {
      res.set('Content-Type', 'text/html; charset=utf-8')
      try {
        const challenge = await getPublicChallenge(req.params.code)
        return res.send(challengePreviewHtml(shell, challenge, `${req.protocol}://${req.get('host')}${req.originalUrl}`))
      } catch {
        return res.send(shell)
      }
    })
    app.use(express.static(distPath))
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next()
      return res.sendFile(path.join(distPath, 'index.html'))
    })
  }

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
