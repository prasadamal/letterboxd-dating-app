# The API on Supabase

The API in `server/` can run in two places, on the same database:

| | Address | |
|---|---|---|
| Render (older Android versions) | `https://reelmates-api-kshi.onrender.com/api/v1` | Free plan: sleeps after 15 idle minutes and takes up to a minute to wake. |
| Supabase Edge Function `api` (the web version, and Android builds from now on) | `https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1` | Free: sleeps after about a minute without calls and wakes in about half a second. |

Both read and write the same database, so they can run side by side and either can be switched off without the other
noticing. The function is the same code, bundled into one file (`npm run build:function`, `scripts/build-function.mjs`)
and started by `server/edge.js`.

## What is different on Supabase

`server/lib/host.js` decides it; everything else is shared.

- **Sign-in limits are kept in the database** (`rate_limit_hits`, migration `20261225120000_rate_limits.sql`), because
  each Supabase worker lives a few minutes at most and a count in its memory would start again at zero. Only keyed
  hashes are stored, never an email or an address. The other limits stay in each worker's memory. Render keeps all its
  counts in memory, as before.
- **No web pages.** The admin page is on ariyoo.app; password reset, email verification, `/privacy` and `/terms` stay on
  Render: a function has no files to serve them from, and Supabase sends web pages from functions as plain text. Email
  links still open Render's pages (`APP_PUBLIC_URL`).
- **Work after the reply** (push notifications, chat signals, the last-seen time, the email about a report) is handed to
  `EdgeRuntime.waitUntil`, so a worker finishes it before it stops. New work of that kind goes through `runInBackground`
  (`server/lib/host.js`), or it may be lost without a trace.
- **Poster links** point at the function (`API_PUBLIC_URL`).
- **Visitor addresses** come from `cf-connecting-ip`, which Cloudflare writes in front of every Supabase project and a
  visitor can't fake (`lib/visitorAddress.js`). `X-Forwarded-For` ends with one of Supabase's own machines there.
- **It runs near the caller, not near the database**, unless the call says `x-region: ap-south-1` (Mumbai). From India
  that is Mumbai anyway. From elsewhere every database query crosses the world: a sign-in took 1.6 s from the
  eastern US, and 0.33 s from the same place when it asked for Mumbai.
- **The runtime is not Node** but Supabase's own, which follows Deno 2.1.4. It gives a bundle no `Buffer` or
  `setImmediate`, so `lib/nodeGlobals.js` brings them, and it wants Node's modules by their `node:` names, which the
  build takes care of. The deploy workflow runs the function on Deno 2.1.4 before it deploys.
- **An answer goes out only when the upload has been read to its end** (`middleware/answerAfterUpload.js`). Supabase
  never delivers one while more than about 64 KB is unread, so a photo over the size limit left the app waiting instead
  of being refused. Only the live function shows this, so the deploy workflow checks it there.

On both hosts, chat signals now go to Realtime over HTTP instead of a new connection for each one.

## Setting it up (once)

Done on 25 Dec 2026, with the secrets `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ADMIN_API_KEY` and `OMDB_API_KEY`.

1. **Database.** Apply `supabase/migrations/20261225120000_rate_limits.sql` to the project (SQL editor, or ask Claude).
   It only adds a table and a function that nothing else reads; Render doesn't use it.
2. **Secrets.** Supabase dashboard → Edge Functions → Secrets → Add new secret. Copy each of these from Render
   (service reelmates-api-kshi → Environment) that is set there, with the same value:
   - `JWT_SECRET` and `JWT_REFRESH_SECRET`: needed to start. The same values keep everyone signed in when the app
     switches; other values would sign everyone out once.
   - `ADMIN_API_KEY` (the admin page) and `OMDB_API_KEY` (film posters): Render has both, so the app needs them here
     before it switches.
   - `TMDB_API_KEY` (posters, asked before OMDb; also for films without an IMDb id): only here, Render never had it. From
     themoviedb.org → Settings → API, either the short "API Key" or the long "API Read Access Token". Free as long as
     TwoTickets earns nothing. `TMDB_POSTERS` = `off` stops it at once.
   - `FILM_LISTS` = `on` shows the film lists (`WHATS_LEFT.md`). Leave it out until the owner wants them.
   - `CRON_SECRET` (daily reminders; they also need `TWOTICKETS_CRON_SECRET` on GitHub, which isn't set yet).
   - Only if Render has them: `RESEND_API_KEY` and `EMAIL_FROM` (emails), `POSTER_SIGNING_SECRET`,
     `WIKIDATA_USER_AGENT`, `CONTENT_BLOCKLIST`, `DATING_COUNTRIES`, `REVENUECAT_WEBHOOK_AUTH`, `SENTRY_DSN`, and
     anything else set there by hand. The deploy workflow says which of all these the function doesn't have yet (names
     only).
   - For the iPhone app: `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` (Render never had them), so that deleting an
     account also ends its Sign in with Apple. `docs/store/app-store/IPHONE_LAUNCH.md`, Part 4, says where they come from.
   - Not needed: `GOOGLE_CLIENT_IDS`. The app's Google client ID is public, so the function has it built in
     (`server/lib/host.js`). A secret of that name still wins.
   - Not these: Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to every function, and the function sets
     `NODE_ENV` and `TRUST_PROXY` itself.
3. **Deploy.** Add the repository secret `SUPABASE_ACCESS_TOKEN` (supabase.com → Account → Access Tokens; GitHub →
   Settings → Secrets and variables → Actions) and run the workflow **API on Supabase** (Actions tab). It checks
   that the two sign-in secrets are there, deploys, and waits until the function answers. After that it deploys by
   itself whenever `main` changes the server, as Render does. By hand:

   ```sh
   npm ci
   npm run build:function
   npx supabase@3.8.0 functions deploy api --remote=kounpkxjjkuoabbofgay --use-api --no-verify-jwt
   ```

   `--no-verify-jwt` matters: the API checks its own tokens, and Supabase's check would turn the app away
   (`supabase/config.toml` says the same for the CLI).
4. **Check.** Open `https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1/health`. It should say `"db":"up"`, and
   `setup` should list nothing you meant to set.

## Who uses which

Since 25 Dec 2026 the web version (ariyoo.app/twotickets), the admin page (ariyoo.app/twotickets-admin), the scheduled jobs
and the keep-alive check use the function. The next Android build will too (`mobile/eas.json`). Installed Android versions
have the Render address inside them, so **Render keeps running** until nearly everyone has the new build.

Every call says `x-region: ap-south-1` (`mobile/lib/api.ts`, `AdminPage.jsx`), so the function runs beside the database.

**Retiring Render:**

1. Supabase's log shows whether anyone still uses it: Render's calls to the database come from the network "Render"
   (`request.cf.asOrganization` in `edge_logs`), the function's from Amazon.
2. Password-reset and email-verification links open pages that only Render serves (`APP_PUBLIC_URL` in
   `server/lib/host.js`). No emails are sent today. Before they are set up, give those two pages a new home, as the admin
   page has one (`vite.admin.config.js`).
3. Suspend the service `reelmates-api-kshi`, and delete it after a quiet week. The static site `ariyoo-website` is a
   separate service and stays: it is ariyoo.app. Static sites on Render are free and don't sleep, and Supabase can't host
   web pages. Then take Render out of the "our server" line of the privacy policy, here and in `ariyoo-clone`.

**Going back:** put the Render address back in `mobile/eas.json`, `mobile/scripts/build-web.mjs`, `web-smoke.mjs` and the two
app build workflows, or revert the web version's commit in `ariyoo-clone`. No data is involved: both use one database.

## Limits to watch (Supabase Free)

- **500,000 function calls a month for the whole organisation**, shared with Wayfare, and 5 GB of data out. Every request
  is a call, each poster image too, and an open app asks for the platform status every five minutes. A browser's own
  question before a call (OPTIONS) [isn't counted](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations).
  Above the limit Supabase first writes to the billing address and gives a grace period; Pro has 2 million.
- **2 seconds of processor time per worker**, 256 MB of memory, 150 seconds per request. A worker that comes near takes no
  new requests; one that reaches the 2 seconds stops, and what it was still doing fails (status 546). Measured on the live
  function: 0.1 to 0.4 s in a worker's whole life, and 27 MB. Measured on a test machine with 1,000 members and Supabase's
  version of Deno:

  | | Processor time |
  |---|---|
  | Starting a worker | 0.2 s |
  | Most requests | 0.02 to 0.1 s the first time, about 0.01 s after that |
  | 300 requests at once from 60 members | 1.1 s, none failed |
  | One Meet people card, chosen from 300 people | 0.24 s the first time, 0.12 s after that |
  | A 6,800-row Letterboxd import | 0.16 s |
  | The daily reminder for 1,000 members | 0.07 s, without sending |

- **Many people at once.** Measured on a test machine (31 Dec 2026) with 20,000 made-up members, 800,000 answers, four workers, and a
  database held to one or two processors. "At once" means all of them opening the app within five seconds and then using it without a break:

  | | 200 at once, before | 200 at once, now | 600 at once, now |
  |---|---|---|---|
  | Requests that failed | 0 | 0 | 0 |
  | Requests a second | 113 | 200 | 199 |
  | Saving a swipe, half the time within | 1.0 s | 0.04 s | 2.0 s |
  | Opening Today, half the time within | 4.1 s | 1.3 s | 7.1 s |
  | Database questions for one request | 8.4 | 4.2 | 4.4 |

  Each copy of the server remembers what is the same for everybody: the day's ten films (10 minutes), everyone's answers about them once
  more than 1,000 are in (30 seconds, `communityCounts`), the launch status (1 minute). A member's own row is read once per
  request, with the sign-in check, and handed on (`req.account`); that check itself is never remembered. A question to the database that
  gets no answer ends after 20 seconds (`fetchInTime`). The daily reminder for 20,000 members takes 27 s and 0.8 s of processor time.
- **What the function reads from the database** goes over the internet as well and may count towards the 5 GB. So films are
  read once per worker (`server/services/filmCatalogueService.js`), and people's answers without their films.
- **Logs are kept [for a day](https://supabase.com/docs/guides/observability/logs)** (seven on Pro). The app's own crash
  reports are only there: lines that say `client_error`.
- A free project pauses after about a week without activity; the keep-alive workflow prevents that. Free projects have
  no backups.
