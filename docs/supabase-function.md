# The API on Supabase

The API in `server/` can run in two places, on the same database:

| | Address | |
|---|---|---|
| Render (today) | `https://reelmates-api-kshi.onrender.com/api/v1` | Free plan: sleeps after 15 idle minutes and takes up to a minute to wake. Every installed app uses it. |
| Supabase Edge Function `api` (test copy, live since 25 Dec 2026) | `https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1` | Free: sleeps after about a minute without calls and wakes in about half a second. Nothing uses it until an app build points at it. |

Both read and write the same database, so they can run side by side and either can be switched off without the other
noticing. The function is the same code, bundled into one file (`npm run build:function`, `scripts/build-function.mjs`)
and started by `server/edge.js`.

## What is different on Supabase

`server/lib/host.js` decides it; everything else is shared.

- **Sign-in limits are kept in the database** (`rate_limit_hits`, migration `20261225120000_rate_limits.sql`), because
  each Supabase worker lives a few minutes at most and a count in its memory would start again at zero. Only keyed
  hashes are stored, never an email or an address. The other limits stay in each worker's memory. Render keeps all its
  counts in memory, as before.
- **No web pages.** `/admin`, password reset, email verification, challenge previews, `/privacy` and `/terms` stay on
  Render: a function has no files to serve them from, and Supabase sends web pages from functions as plain text. Email
  links still open Render's pages (`APP_PUBLIC_URL`).
- **Work after the reply** (push notifications, chat signals, the last-seen time) is handed to `EdgeRuntime.waitUntil`, so
  a worker finishes it before it stops.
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

On 25 Dec 2026 steps 1, 3 and 4 were done, and of the secrets `JWT_SECRET` and `JWT_REFRESH_SECRET` were set. The rest of
step 2 is still to do before the app switches.

1. **Database.** Apply `supabase/migrations/20261225120000_rate_limits.sql` to the project (SQL editor, or ask Claude).
   It only adds a table and a function that nothing else reads; Render doesn't use it.
2. **Secrets.** Supabase dashboard → Edge Functions → Secrets → Add new secret. Copy each of these from Render
   (service reelmates-api-kshi → Environment) that is set there, with the same value:
   - `JWT_SECRET` and `JWT_REFRESH_SECRET`: needed to start. The same values keep everyone signed in when the app
     switches; other values would sign everyone out once.
   - `ADMIN_API_KEY` (the admin page) and `OMDB_API_KEY` (film posters): Render has both, so the app needs them here
     before it switches.
   - `CRON_SECRET` (daily reminders; they also need `TWOTICKETS_CRON_SECRET` on GitHub, which isn't set yet).
   - Only if Render has them: `RESEND_API_KEY` and `EMAIL_FROM` (emails), `POSTER_SIGNING_SECRET`,
     `WIKIDATA_USER_AGENT`, `CONTENT_BLOCKLIST`, `DATING_COUNTRIES`, `REVENUECAT_WEBHOOK_AUTH`, `SENTRY_DSN`, and
     anything else set there by hand. The deploy workflow says which of all these the function doesn't have yet (names
     only).
   - Not needed: `GOOGLE_CLIENT_IDS`. The app's Google client ID is public, so the function has it built in
     (`server/lib/host.js`). A secret of that name still wins.
   - Not these: Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to every function, and the function sets
     `NODE_ENV` and `TRUST_PROXY` itself.
3. **Deploy.** Add the repository secret `SUPABASE_ACCESS_TOKEN` (supabase.com → Account → Access Tokens; GitHub →
   Settings → Secrets and variables → Actions) and run the workflow **API on Supabase** (Actions tab). It checks
   that the two sign-in secrets are there, deploys, and waits until the function answers. After that it deploys by
   itself whenever `main` changes the server, as Render does. While the test copy is set up, it also deploys the
   branch `claude/charming-keller-fzvniv`; that line comes out of the workflow before the branch is merged. By hand:

   ```sh
   npm ci
   npm run build:function
   npx supabase@3.8.0 functions deploy api --remote=kounpkxjjkuoabbofgay --use-api --no-verify-jwt
   ```

   `--no-verify-jwt` matters: the API checks its own tokens, and Supabase's check would turn the app away
   (`supabase/config.toml` says the same for the CLI).
4. **Check.** Open `https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1/health`. It should say `"db":"up"`, and
   `setup` should list nothing you meant to set.

## Switching the app (when you decide)

0. Copy the remaining secrets (step 2 above) and look at `setup` in the health check again.
1. Send `x-region: ap-south-1` with every API call (`mobile/lib/api.ts`, where `Authorization` is set), so the function
   runs beside the database wherever the member is. Put `https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1` in place of the Render address in
   `mobile/eas.json` (three profiles), `mobile/scripts/build-web.mjs`, `mobile/scripts/web-smoke.mjs` and the two app
   build workflows (`twotickets-aab-play.yml`, `twotickets-apk-github.yml`). Build and release. Ship `expo-updates`
   (pull request #74) in the same build, so later fixes reach phones without a store release.
2. Point `TWOTICKETS_API_URL` (the scheduled jobs' secret) and `keep-alive.yml` at
   `https://kounpkxjjkuoabbofgay.supabase.co/functions/v1`. The jobs add `/api/v1/…` themselves. Give their `curl` the
   same `x-region: ap-south-1`: GitHub's machines are far from Mumbai, and the jobs ask the database a lot.
3. If RevenueCat sends webhooks, give it the new address too.
4. **Keep Render running** until nearly everyone has the new build: older builds keep using it, on the same database, and
   it serves the web pages above.
   Supabase's log shows whether anyone still uses it: Render's calls to the database come from the network "Render"
   (`request.cf.asOrganization` in `edge_logs`), the function's from Amazon.
5. Then move those pages (for example to ariyoo.app), set `APP_PUBLIC_URL` to their new home, and retire the Render
   service `reelmates-api-kshi`. The static site `ariyoo-website` is a separate service and stays: it is ariyoo.app, with
   the web version of TwoTickets in it. Static sites on Render are free and don't sleep, and Supabase can't host web
   pages. The privacy policy names Render as the host of the server, so change that line (and its copy in
   `ariyoo-clone`) then.

To go back at any point: release a build with the Render address again, or delete the function. Render is not changed by
any of this.

## Limits to watch (Supabase Free)

- **500,000 function calls a month for the whole organisation**, shared with Wayfare, and 5 GB of data out. Every request
  is a call, each poster image too, and an open app asks for the platform status once a minute.
- **2 seconds of processor time per worker**, 256 MB of memory, 150 seconds per request. Measured on the live function:
  a worker used 0.2 to 0.3 s of processor time in its whole life, including 46 refused sign-ins in a row, and 26 MB.
  The heavier work was only measured on a test machine: the daily ten about 40 ms, a password check about 80 ms, a
  6,800-row Letterboxd import under 0.1 s.
- The scheduled jobs are ordinary requests, so the same limits hold for them; with many more members they may need to
  work in smaller batches.
- A free project pauses after about a week without activity; the keep-alive workflow prevents that. Free projects have
  no backups.
