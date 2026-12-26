# Android and iOS release status

Updated 24 December 2026. The mobile source targets both platforms. A JavaScript bundle export is not a signed
Android AAB/APK or iOS IPA and does not prove native runtime behaviour.

## Where it stands
- **Android:** in Closed testing on Google Play, package `app.ariyoo.twotickets`. The newest build is 15 (1.6.8,
  23 December). Build 16 (1.6.9) brings friend requests that can be accepted in the app and the fixes since (`WHATS_LEFT.md`).
- **iOS:** no build yet. The bundle ID is `app.ariyoo.twotickets`, the same as Android (set before the first App
  Store upload, after which it can't change).
- **Sign-in:** one Continue with Google for new and returning people; new ones are asked their name and age (18+). The
  small "Tester login" link behind "Trouble signing in?" (builds up to 16: on the log-in screen) lets Play reviewers and testers log in with an email and password made by
  `npm run db:reviewer-account`; password sign-up is closed in production.
- **iOS later:** App Store rules need Sign in with Apple next to Google before the first iOS release.

## Required owner configuration
1. Expo project linked (`EXPO_PUBLIC_EAS_PROJECT_ID`). In Expo's preview and production environments:
   `EXPO_PUBLIC_API_URL` (HTTPS, ending /api/v1), `EXPO_PUBLIC_WEB_URL` (`https://ariyoo.app/twotickets`, where
   shared links open) and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. Keep service-role and signing secrets out of
   `EXPO_PUBLIC_` variables.
2. Google sign-in: an Android OAuth client for `app.ariyoo.twotickets` with the **Play app-signing SHA-1** and
   the EAS upload SHA-1, and the OAuth consent screen **In production**. Without these Google answers
   DEVELOPER_ERROR and the app (from 1.6.8) signs in through the phone's browser instead of Google's own window.
3. Push: Firebase `google-services.json` and the FCM V1 key (`docs/production/PUSH_NOTIFICATIONS.md`).
4. Apple signing and APNs, and the App Store Connect app ID, before the first iOS build.

## Checks
Run `npm ci`, `npm test`, `npm run typecheck`, `npm run lint` and `npx expo export --platform android --platform ios`
from mobile. `npm run check:release` requires the values above and rejects missing or placeholder configuration.
CI runs tests, type check, lint and both bundles; the web workflow runs the browser smoke test
(`scripts/web-smoke.mjs`) on the engines of Safari, Chrome and Firefox.

## Device acceptance gate
- Fresh install, Google sign-up (Google, name and age, top four), log-in, restart with a saved session and token renewal.
- Airplane mode during expiry, recovery, log-out and account switching.
- Today's swipes in all four directions (love, nah, haven't seen, seen it so-so), matching, chat, blocking and
  reporting, and permanent deletion from Settings.
- Push permission denial, a notification opening the app from cold, and delivery to the right account.
- Shared taste-card and challenge links opening on ariyoo.app/twotickets.
- Legal and support links, keyboard and screen-reader flows.
- No paid upgrade promises until store purchases and restore are built and tested.

No physical-device test is claimed by this file.
