import { createClient } from '@supabase/supabase-js'
import { env } from './config/env.js'

const key = env.SUPABASE_SERVICE_ROLE_KEY

if (!key) {
  throw new Error('SUPABASE_SERVICE_ROLE_KEY is required.')
}

if (env.NODE_ENV === 'production' && !env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('SUPABASE_SERVICE_ROLE_KEY is required in production.')
}

// The database gives a question up after 8 seconds and keeps nobody waiting for a free line longer than 10. When it doesn't
// answer at all, a request ends here instead of holding on until the host stops it, minutes later: the app then says so and
// the member can try again. Pictures take longer than questions.
export const DATABASE_WAIT_MS = 20_000
export const STORAGE_WAIT_MS = 60_000

export function fetchInTime(input, init = {}, fetchImpl = globalThis.fetch) {
  const wait = AbortSignal.timeout(String(input?.url || input).includes('/storage/v1/') ? STORAGE_WAIT_MS : DATABASE_WAIT_MS)
  return fetchImpl(input, { ...init, signal: init.signal ? AbortSignal.any([init.signal, wait]) : wait })
}

export const supabase = createClient(env.SUPABASE_URL, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (input, init) => fetchInTime(input, init) }
})
