import 'dotenv/config'
import { z } from 'zod'
import { hostSettings } from '../lib/host.js'

// `KEY=` in a .env file arrives as an empty string; treat it as "not set" so copying .env.example works.
const optional = (schema) => z.preprocess((value) => (value === '' ? undefined : value), schema.optional())

// Accepts "noreply@example.com" or "TwoTickets <noreply@example.com>" (the format Resend expects).
const emailSender = z
  .string()
  .regex(/^(?:[^<>@]+<\s*[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+\s*>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/, 'Use "Name <email>" or an email')

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  // 0: nothing stands in front of the API. Any other number: it runs behind the host's proxies (Render and
  // Cloudflare), however many there are; see lib/visitorAddress.js. Needed for per-visitor rate limits.
  TRUST_PROXY: optional(z.coerce.number().int().min(0).max(5)),
  JWT_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: optional(z.string().min(16)),
  CLIENT_URL: optional(z.string().url()),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: optional(z.string().min(20)),
  SUPABASE_ANON_KEY: optional(z.string().min(20)),
  // Only used to create the platform_settings row on an empty database. Change targets in /admin afterwards.
  LAUNCH_MALE_TARGET: optional(z.coerce.number().int().positive()).default(500),
  LAUNCH_FEMALE_TARGET: optional(z.coerce.number().int().positive()).default(500),
  // Local testing only: report dating as open from this API instance without touching the shared database.
  FORCE_DATING_OPEN: optional(z.enum(['true', 'false'])).transform((value) => value === 'true'),
  // Countries where People (meeting new people, dates) can open, comma-separated; "*" for anywhere.
  // Everyone else keeps films and film friends and sees "coming soon".
  DATING_COUNTRIES: optional(z.string().max(500)).default('*'),
  DAILY_MOVIE_COUNT: optional(z.coerce.number().int().min(5).max(20)).default(10),
  RATE_LIMIT_WINDOW_MS: optional(z.coerce.number().int().positive()).default(900000),
  // Per address, for everyone on it who isn't signed in: a college's Wi-Fi or a mobile carrier's shared address
  // can have hundreds of people behind it, and the welcome screen alone asks once a minute.
  RATE_LIMIT_MAX: optional(z.coerce.number().int().positive()).default(3000),
  AUTH_RATE_LIMIT_MAX: optional(z.coerce.number().int().positive()).default(40),
  // Per signed-in account (not per address) and per address for sign-in attempts; see middleware/security.js.
  // An account has more than anyone can tap by hand: going through imported films sends two requests for each film,
  // and a lively chat about four for each message and its answer.
  RATE_LIMIT_USER_MAX: optional(z.coerce.number().int().positive()).default(2000),
  AUTH_IP_RATE_LIMIT_MAX: optional(z.coerce.number().int().positive()).default(400),
  RESEND_API_KEY: optional(z.string()),
  EMAIL_FROM: optional(emailSender),
  // Where a new report is announced (needs the two above). The admin page shows the report itself.
  REPORTS_EMAIL: optional(z.string().email()).default('support@ariyoo.app'),
  APP_PUBLIC_URL: optional(z.string().url()),
  // Where this API itself is reached, for links in its replies (posters). Unset: Render's address, then APP_PUBLIC_URL.
  // The Supabase function sets it to <project>/functions/v1 (lib/host.js).
  API_PUBLIC_URL: optional(z.string().url()),
  // Where shared links open (challenges, taste cards): the web version on ariyoo.app, which loads at once.
  // APP_PUBLIC_URL stays for email links (reset password, verify email), which only the API's own site serves.
  SHARE_PUBLIC_URL: optional(z.string().url()).default('https://ariyoo.app/twotickets'),
  // The admin page, for the link in the email about a new report. It lies on the website, whichever host runs this server.
  ADMIN_PAGE_URL: optional(z.string().url()).default('https://ariyoo.app/twotickets-admin/'),
  ADMIN_API_KEY: optional(z.string().min(16)),
  // The admin app's sign-in (ariyoo.app/control; services/ownerSignIn.js): Wayfare's database, where the admins are listed,
  // and its public key, which every visitor of ariyoo.app gets too. "off": only ADMIN_API_KEY opens the admin routes.
  OWNER_SIGN_IN: optional(z.enum(['on', 'off'])).default('on'),
  OWNER_SIGN_IN_URL: optional(z.string().url()).default('https://ujtylwimukufmbungnju.supabase.co'),
  OWNER_SIGN_IN_KEY: optional(z.string().min(20)).default(
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVqdHlsd2ltdWt1Zm1idW5nbmp1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3MTczMjQsImV4cCI6MjEwNjI5MzMyNH0.CJPE_jPoEHbu0UC9GxYyAlk0IkxPZCSBjem26X3mj1w'
  ),
  CRON_SECRET: optional(z.string().min(16)),
  SENTRY_DSN: optional(z.string().url()),
  POSTHOG_API_KEY: optional(z.string()),
  POSTHOG_HOST: optional(z.string().url()),
  // RevenueCat → Project settings → Integrations → Webhooks → Authorization header value (sent verbatim).
  REVENUECAT_WEBHOOK_AUTH: optional(z.string().min(16)),
  INACTIVE_USER_DAYS: optional(z.coerce.number().int().min(30).max(730)).default(180),
  // Search falls back to Wikidata (CC0) for films not stored yet; "off" keeps search to stored films only.
  WIKIDATA_LOOKUP: optional(z.enum(['on', 'off'])).default('on'),
  // Wikimedia asks automated clients to identify themselves; put a contact URL or address here if you like.
  WIKIDATA_USER_AGENT: optional(z.string().min(10).max(200)),
  // Google sign-in: the OAuth client IDs whose ID tokens are accepted (comma-separated). The app's
  // EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID must be one of them. Unset: Google sign-in answers "not set up".
  GOOGLE_CLIENT_IDS: optional(z.string().min(10).max(2000)),
  // Sign in with Apple (the iPhone app): whose ID tokens are accepted, the app's own bundle ID. Public, as Google's is.
  APPLE_CLIENT_IDS: optional(z.string().min(3).max(500)).default('app.ariyoo.twotickets'),
  // Apple's key for ending Sign in with Apple when an account is deleted (docs/store/app-store/IPHONE_LAUNCH.md).
  // Unset: the account is still deleted, and the member can remove TwoTickets in their iPhone's Settings themselves.
  // A mistyped one must not stop the server, so nothing about them is checked here.
  APPLE_TEAM_ID: optional(z.string().trim()),
  APPLE_KEY_ID: optional(z.string().trim()),
  APPLE_PRIVATE_KEY: optional(z.string()),
  // OMDb API key (omdbapi.com; a free key works). Unset: films show public-domain or typographic posters.
  OMDB_API_KEY: optional(z.string().min(6).max(100)),
  // Kill switch: "off" stops serving OMDb posters at once (the apps fall back to typographic posters).
  OMDB_POSTERS: optional(z.enum(['on', 'off'])).default('on'),
  // TMDB key (themoviedb.org → Settings → API; the "API Key" or the longer "API Read Access Token"). Asked for posters before
  // OMDb, and the only one that finds films without an IMDb id. Free for an app that earns nothing. A mistyped one must not stop
  // the server, so nothing about it is checked here.
  TMDB_API_KEY: optional(z.string().trim()),
  TMDB_POSTERS: optional(z.enum(['on', 'off'])).default('on'),
  // Lists of films that members make and share (services/filmListsService.js). Off until the owner switches them on, after
  // supabase/migrations/20270104090000_film_lists.sql has run.
  FILM_LISTS: optional(z.enum(['on', 'off'])).default('off'),
  // Signs poster links (/api/v1/posters/…?s=…). Unset: JWT_SECRET signs them, as before. Once set, links
  // signed with JWT_SECRET keep working too, so phones' cached poster links never break.
  POSTER_SIGNING_SECRET: optional(z.string().min(32)),
  // Swagger pages (/api/docs, /api/v1/docs) and openapi.json. Unset: on in development and tests, off in production.
  API_DOCS: optional(z.enum(['on', 'off'])),
  // Email + password sign-up. Off in production: new accounts are made with Google, whose email is verified,
  // so nobody can register someone else's address. Log-in with an existing password keeps working.
  // Unset: on in development and tests, off in production.
  PASSWORD_SIGNUP: optional(z.enum(['on', 'off']))
})

function looksLikePlaceholder(secret) {
  return /change-this|change-me|dev-only|placeholder/i.test(secret)
}

export function loadEnv() {
  // The host's own defaults (lib/host.js) go under the environment: a variable or secret that is set always wins.
  const parsed = envSchema.safeParse({ ...hostSettings(), ...process.env })
  if (!parsed.success) {
    const details = parsed.error.flatten().fieldErrors
    console.error('Invalid environment configuration:', JSON.stringify(details, null, 2))
    process.exit(1)
  }

  const env = parsed.data

  env.PASSWORD_SIGNUP ??= env.NODE_ENV === 'production' ? 'off' : 'on'

  // Render injects its public URL; use it for email links when APP_PUBLIC_URL isn't set.
  env.APP_PUBLIC_URL ??= process.env.RENDER_EXTERNAL_URL || undefined

  if (env.NODE_ENV === 'production') {
    if (looksLikePlaceholder(env.JWT_SECRET) || env.JWT_SECRET.length < 32) {
      console.error('Production requires a strong JWT_SECRET (32+ random chars, not the example value).')
      process.exit(1)
    }
    if (!env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('Production requires SUPABASE_SERVICE_ROLE_KEY.')
      process.exit(1)
    }
    if (!env.JWT_REFRESH_SECRET || env.JWT_REFRESH_SECRET.length < 32 || looksLikePlaceholder(env.JWT_REFRESH_SECRET)) {
      console.error('Production requires JWT_REFRESH_SECRET (32+ random chars, not the example value).')
      process.exit(1)
    }
    if (env.FORCE_DATING_OPEN) {
      console.error('FORCE_DATING_OPEN is for local testing only. Open dating from /admin instead.')
      process.exit(1)
    }
  } else if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error(
      'SUPABASE_SERVICE_ROLE_KEY is required. Direct anon access is revoked by RLS; the API must use the service role.'
    )
    process.exit(1)
  }

  return env
}

// Features that silently do nothing without configuration; surfaced in /health and startup logs.
export function missingProductionConfig(env) {
  const missing = []
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) missing.push('email (RESEND_API_KEY, EMAIL_FROM): password reset and verification emails are not sent, and nobody is told about new reports')
  if (!env.APP_PUBLIC_URL) missing.push('APP_PUBLIC_URL: email links point to localhost')
  if (!env.ADMIN_API_KEY) missing.push('ADMIN_API_KEY: moderation and launch controls are disabled')
  if (!env.CRON_SECRET) missing.push('CRON_SECRET: daily reminders and inactivity cleanup cannot run')
  if (!env.GOOGLE_CLIENT_IDS) missing.push('GOOGLE_CLIENT_IDS: Sign in with Google is refused, so nobody new can join')
  return missing
}

export const env = loadEnv()
