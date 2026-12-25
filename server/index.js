import { createApp } from './createApp.js'
import { env, missingProductionConfig } from './config/env.js'
import { logger } from './lib/logger.js'
import { seedMoviesIfEmpty } from './db.js'
import { ensurePlatformSettings } from './platformService.js'
import { filmIndex, linkFilm } from './services/filmService.js'
import { linkFilms } from './jobs/linkFilmsJob.js'

const app = createApp()

const server = app.listen(env.PORT, async () => {
  try {
    await ensurePlatformSettings()
    const result = await seedMoviesIfEmpty()
    if (result.seeded) {
      logger.info('Seeded movies', { count: result.seeded })
    }
  } catch (error) {
    logger.error('Startup seed failed', { error: error.message })
  }

  // The film list is read before anyone searches, then the films without a poster are looked up, slowly.
  filmIndex
    .refresh()
    .then((entries) => {
      setTimeout(() => {
        linkFilms({ films: entries.map(({ film }) => film), link: linkFilm, log: (message, details) => logger.info(message, details) }).catch((error) =>
          logger.warn('Linking films stopped', { error: error.message })
        )
      }, 60_000).unref()
    })
    .catch((error) => logger.warn('Reading the film list failed', { error: error.message }))

  logger.info('TwoTickets API listening', { port: env.PORT, env: env.NODE_ENV })
  if (env.FORCE_DATING_OPEN) logger.warn('FORCE_DATING_OPEN is on: this instance reports dating as open (local testing only)')
  if (env.NODE_ENV === 'production') {
    for (const item of missingProductionConfig(env)) logger.warn(`Not configured: ${item}`)
  }
})

// Hosts send SIGTERM on every deploy: stop accepting connections and let in-flight requests finish.
function shutdown(signal) {
  logger.info('Shutting down', { signal })
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { error: reason instanceof Error ? reason.message : String(reason) })
})
