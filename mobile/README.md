# TwoTickets Mobile (iOS & Android)

Expo app sharing the same TwoTickets API as the web client.

## Setup

```bash
npm install
cp .env.example .env
```

Set `EXPO_PUBLIC_API_URL` to your backend (include `/api`).

## Run

```bash
npm run server   # from repo root, in another terminal
npm start        # scan QR with Expo Go
```

## Production builds (EAS)

See **`docs/store/SUBMISSION_CHECKLIST.md`** in the repo root.

```bash
npx eas login
npx eas init
npx eas build -p android --profile production
npx eas build -p ios --profile production
```

Android package: **`app.ariyoo.twotickets`** · iOS bundle ID: **`app.ariyoo.twotickets`** (same as Android; set before the first App Store upload)

A change in screens, wording or logic doesn't need a build: **`docs/production/QUICK_UPDATES.md`**.

## Web version (ariyoo.app/twotickets)

The same screens in the browser, for iPhone (Safari, Add to Home Screen), Android and computers.

```bash
npm run build:web                   # → dist-web/, for https://ariyoo.app/twotickets/
node scripts/serve-web.mjs &        # http://localhost:4173/twotickets/
node scripts/web-smoke.mjs          # browser test (needs Playwright); WEB_SMOKE_BROWSERS=chromium for Chrome's engine only
```

Copy `dist-web/` whole into `apps/corporate-web/twotickets` in the ariyoo.app site repo. The "TwoTickets web version"
workflow builds and tests it on every change under `mobile/`.

As a Home Screen app:
- `public/sw.js` keeps the app's own files after the first visit (never API answers), so it opens at once and
  offline; `build-web.mjs` fills in its file list and version. It also keeps the version before, for a page still open on
  it, so always look in the current version's store first. `public/register-sw.js` registers it, offers a reload after an
  update, opens the page again when the app's code didn't arrive, and keeps Chrome's install prompt for the "Add to Home
  Screen" card (`components/InstallAppCard.tsx`).
- `public/index.html` shows the launch screen (`#tt-splash`) until the first screen is drawn
  (`lib/webSplash.web.ts`). iPhone launch screens live in `public/splash/`; redraw them with
  `node scripts/make-web-images.mjs` if the logo changes.
- Google sign-in uses a pop-up in a browser tab and goes to Google's page and back from the Home Screen
  (`lib/googleAuth.web.ts`, `public/google-callback.js`). Google signs nobody in inside other apps' own browsers (a link
  tapped in Instagram): log-in and sign-up lead out to the phone's browser there (`lib/inAppBrowser.ts`,
  `components/OpenInBrowser.tsx`).
- Notifications (`lib/webPush.web.ts`, `components/NotificationsCard.tsx`): a browser may ask only at a tap, so there is a
  button on Today and in Settings. `public/sw.js` shows them and opens what they are about; its list of screens and the one in
  `lib/notificationTarget.ts` are the same (`tests/webNotifications.test.cjs`). iPhones: on the Home Screen only.
- React Native's `Alert` and pull-to-refresh do nothing in browsers: `lib/webDialog.ts` and
  `components/ui/PullToRefresh.web.tsx` take their place.
- Fonts are trimmed to Latin letters, punctuation and symbols and stored as WOFF2 at build time (`subset-font`).

