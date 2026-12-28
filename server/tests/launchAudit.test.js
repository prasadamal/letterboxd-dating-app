import test from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-only-secret-for-isolated-tests'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key-not-real'

const posters = await import('../lib/films/omdbPosters.js')
const { apiDocsEnabled } = await import('../createApp.js')
const { missingProductionConfig } = await import('../config/env.js')
const { createHealthHandler } = await import('../health.js')

test('poster links signed with the old secret keep working after POSTER_SIGNING_SECRET is set', () => {
  const oldSecret = 'jwt-secret-used-before-0000000000000'
  const newSecret = 'poster-signing-secret-000000000000000'
  posters.configureOmdbPosters({ apiKey: 'k', baseUrl: 'https://api.example.com', secret: newSecret, previousSecret: oldSecret })
  const id = 'tt0111161'
  assert.ok(posters.omdbPosterUrl(id).endsWith(`?s=${posters.posterSignature(id, newSecret)}`), 'new links use the new secret')
  assert.equal(posters.validPosterSignature(id, posters.posterSignature(id, newSecret)), true)
  assert.equal(posters.validPosterSignature(id, posters.posterSignature(id, oldSecret)), true, 'cached old links')
  assert.equal(posters.validPosterSignature(id, posters.posterSignature(id, 'some-other-secret-00000000000000000')), false)

  posters.configureOmdbPosters({ apiKey: 'k', baseUrl: 'https://api.example.com', secret: newSecret })
  assert.equal(posters.validPosterSignature(id, posters.posterSignature(id, oldSecret)), false, 'no previous secret, no fallback')
  posters.configureOmdbPosters({})
})

test('API docs are off in production unless API_DOCS=on', () => {
  assert.equal(apiDocsEnabled({ NODE_ENV: 'production' }), false)
  assert.equal(apiDocsEnabled({ NODE_ENV: 'production', API_DOCS: 'on' }), true)
  assert.equal(apiDocsEnabled({ NODE_ENV: 'development' }), true)
  assert.equal(apiDocsEnabled({ NODE_ENV: 'development', API_DOCS: 'off' }), false)
})

test('a missing GOOGLE_CLIENT_IDS shows in the setup warnings', () => {
  const full = { RESEND_API_KEY: 'x', EMAIL_FROM: 'x', APP_PUBLIC_URL: 'x', ADMIN_API_KEY: 'x', CRON_SECRET: 'x' }
  assert.ok(missingProductionConfig(full).some((line) => line.startsWith('GOOGLE_CLIENT_IDS')))
  assert.deepEqual(missingProductionConfig({ ...full, GOOGLE_CLIENT_IDS: 'id.apps.googleusercontent.com' }), [])
})

test('report alerts count as set up with a Telegram bot alone, and need both of its settings', () => {
  const rest = { APP_PUBLIC_URL: 'x', ADMIN_API_KEY: 'x', CRON_SECRET: 'x', GOOGLE_CLIENT_IDS: 'x' }
  const alerts = (more) => missingProductionConfig({ ...rest, ...more }).some((line) => line.startsWith('report alerts'))
  assert.equal(alerts({}), true)
  assert.equal(alerts({ TELEGRAM_BOT_TOKEN: 'x' }), true)
  assert.equal(alerts({ TELEGRAM_BOT_TOKEN: 'x', TELEGRAM_CHAT_ID: 'x' }), false)
})

test('health is not ready while the three-film challenge migration is missing', async () => {
  const database = {
    from(table) {
      const query = {
        select: () => query,
        limit: () => query,
        abortSignal: async () => ({ error: table === 'challenges' ? { message: 'column challenges.kind does not exist' } : null })
      }
      return query
    }
  }
  const handler = createHealthHandler({ database, configuration: { NODE_ENV: 'test' }, missingConfig: () => [] })
  let status
  let body
  await handler({}, { status(code) { status = code; return this }, json(value) { body = value } })
  assert.equal(status, 503)
  assert.equal(body.db, 'migration_pending')
})
