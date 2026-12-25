// Which host runs this server.
//
// Render runs server/index.js under Node: one process that stays up. The Supabase Edge Function
// (supabase/functions/api) runs the same app under Deno, in short-lived workers that start when requests come in,
// and calls useSupabaseHost() before the rest of the server loads. What differs between the two is decided here.

const host = { supabase: false, settings: {} }

/** The app's Google OAuth "Web" client, as in mobile/eas.json. Public: every copy of the app carries it. */
export const GOOGLE_CLIENT_ID = '637012456949-o0g6gcgmjh03aom7bjau323ob1e4omg9.apps.googleusercontent.com'

/**
 * Settings the Supabase function needs that are not secrets. Secrets (JWT_SECRET and the rest) are the function's
 * secrets; Supabase itself provides SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. A secret of the same name wins.
 */
export function useSupabaseHost(environment = process.env) {
  const projectUrl = String(environment.SUPABASE_URL || '').replace(/\/+$/, '')
  host.supabase = true
  host.settings = {
    NODE_ENV: 'production',
    // Supabase's gateway, behind Cloudflare, stands in front of every request; see lib/visitorAddress.js.
    TRUST_PROXY: '1',
    // Links in the API's replies (posters) point at the function: <project>/functions/v1/api/v1/posters/…
    ...(projectUrl ? { API_PUBLIC_URL: `${projectUrl}/functions/v1` } : {}),
    // Password-reset and email-verification links open pages of the web build, which only the Render site serves.
    APP_PUBLIC_URL: 'https://reelmates-api-kshi.onrender.com',
    // Whose Google sign-ins are accepted.
    GOOGLE_CLIENT_IDS: GOOGLE_CLIENT_ID
  }
}

export function onSupabase() {
  return host.supabase
}

export function hostSettings() {
  return host.settings
}

/**
 * Work that may finish after the reply has gone (a push, a chat signal, a last-seen time). Render's process keeps
 * running; a Supabase worker may stop once it has answered, so it is told to wait for this first. Never rejects.
 */
export function runInBackground(work) {
  const settled = Promise.resolve(work).then(() => undefined, () => undefined)
  globalThis.EdgeRuntime?.waitUntil?.(settled)
  return settled
}
