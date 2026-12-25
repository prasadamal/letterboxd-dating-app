// The API as a Supabase Edge Function (supabase/functions/api, bundled by scripts/build-function.mjs). It is the
// same app that Render runs from server/index.js; lib/host.js decides what differs between the two.
import './lib/nodeGlobals.js'
import { useSupabaseHost } from './lib/host.js'

// Before anything reads the settings: config/env.js reads them once, when it loads.
useSupabaseHost()
const { createApp } = await import('./createApp.js')
const { logger } = await import('./lib/logger.js')

// As on Render (server/index.js): a promise nobody waited for is logged, and doesn't stop the worker while it serves.
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { error: reason instanceof Error ? reason.message : String(reason) })
})

// Supabase hands the worker's requests to the server it starts, whatever the port. Nothing else runs at start:
// workers come and go, and the database was set up long ago (Render's start does that for a new database).
createApp().listen(Number(process.env.PORT) || 8000)
