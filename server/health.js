/** Readiness is deliberately distinct from process liveness. Never return 200 for a failed database. */
export function createHealthHandler({ database, configuration, missingConfig, timeoutMs = 3000 }) {
  // Render asks every few seconds for as long as the server is awake. A migration doesn't go away again under a
  // running server, so once the newest ones were seen, a check is one small read instead of three.
  let schemaSeen = false
  return async (_req, res) => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)
    let healthy = false
    let schemaCurrent = true
    try {
      const { error } = await database.from('platform_settings').select('id').limit(1).abortSignal(controller.signal)
      healthy = !error
      if (healthy && !schemaSeen) {
        // Sign-in needs the newest auth migration, and challenge links the newest challenge one. Until it is applied the service reports not ready,
        // so the host keeps the previous version live instead of one where nobody can log in.
        const schema = await database.from('users').select('auth_version').limit(1).abortSignal(controller.signal)
        // The newest migration (three-film challenges) too: challenge links fail without it.
        const challenges = schema.error ? schema : await database.from('challenges').select('kind,expires_at').limit(1).abortSignal(controller.signal)
        schemaSeen = !schema.error && !challenges.error
        // Out of time says nothing about the migrations: such a database is slow, not behind.
        schemaCurrent = schemaSeen || controller.signal.aborted
        healthy = schemaSeen
      }
    } catch {
      healthy = false
    } finally {
      clearTimeout(timeout)
    }
    res.status(healthy ? 200 : 503).json({
      ok: healthy,
      status: healthy ? 'healthy' : 'degraded',
      env: configuration.NODE_ENV,
      version: 'v1',
      db: healthy ? 'up' : schemaCurrent ? 'down' : 'migration_pending',
      email: configuration.RESEND_API_KEY && configuration.EMAIL_FROM ? 'configured' : 'not_configured',
      setup: missingConfig(configuration).map(item => item.split(':')[0]),
      time: new Date().toISOString()
    })
  }
}
