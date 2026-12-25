# Store submission checklist — TwoTickets

Use this when you wake up to ship **Android (Google Play)** and **iOS (App Store)**.

## Before you build

1. Deploy the **API** publicly over HTTPS (Render, Railway, Fly.io, etc.).
2. Set `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL` and `EXPO_PUBLIC_EAS_PROJECT_ID` as EAS environment variables
   for `preview` and `production` (`LAUNCH_GUIDE.md`, Stage 3.2).
3. Create an [Expo](https://expo.dev) account and run `cd mobile && npx eas-cli login`.
4. Link project: `npx eas init`. Its project ID is the `EXPO_PUBLIC_EAS_PROJECT_ID` value from step 2.
5. Add Supabase **service role** + `JWT_SECRET` on the server host.

## Build commands

```bash
cd mobile
npm install
npx eas build -p android --profile production
npx eas build -p ios --profile production
```

Preview APK (internal testers):

```bash
npx eas build -p android --profile preview
```

## Google Play Console

| Item | Location in repo |
|------|------------------|
| App name, short & full description | `docs/store/google-play/listing.md` |
| Privacy policy URL | https://ariyoo.app/legal/twotickets/privacy/ (terms at https://ariyoo.app/legal/twotickets/terms/, deletion at https://ariyoo.app/legal/twotickets/delete-account/) |
| Data safety form answers | `docs/store/google-play/data-safety.md` |
| Content rating | Users interact; target audience 18+ only |
| Category | Entertainment while People is closed (see `google-play/listing.md`) |
| Contact email | support@ariyoo.app |
| Icon 512 | Export from `mobile/assets/icon.png` |
| Feature graphic 1024×500 | Create from brand (see `docs/store/assets/README.md`) |
| Phone screenshots | 2–8 PNGs (1080×1920 min) — capture from device or emulator |

**Signing:** EAS manages keystore on first Android production build. Download credentials from Expo dashboard.

**Service account (optional auto-submit):** Place JSON at `mobile/store/google-play-service-account.json` (gitignored) and run `npx eas submit -p android`.

## App Store Connect

| Item | Location in repo |
|------|------------------|
| What the owner does, step by step | `docs/store/app-store/IPHONE_LAUNCH.md` |
| Listing copy, privacy answers | `docs/store/app-store/listing.md` |
| Notes for Apple's reviewers | `docs/store/app-store/REVIEW_NOTES.md` |
| Privacy policy URL | Same as Play |
| Age rating | 18+ (answers in `app-store/listing.md`) |
| Category | Entertainment while People is closed (as on Play) |
| Bundle ID | `app.ariyoo.twotickets` |
| Encryption | Uses standard HTTPS only → **ITSAppUsesNonExemptEncryption: false** (already in app.json) |
| Screenshots | iPhone only; App Store Connect shows which sizes it wants (see `app-store/listing.md`) |

**Certificates:** EAS creates distribution cert + provisioning on first iOS build (Apple Developer account required, $99/yr).

Submit:

```bash
npx eas submit -p ios --latest
```

## Store assets still needed from you

- Final **production API URL**
- **Apple Developer** + **Google Play Developer** accounts ($99 + $25 one-time)
- **Support email**: support@ariyoo.app (on the ariyoo.app domain)
- **Marketing screenshots** (templates in `docs/store/assets/README.md`)

## Quick test locally

```bash
# Terminal 1 — API
npm run server

# Terminal 2 — Expo
cd mobile && cp .env.example .env
npx expo start
```

## Final QA

Complete `docs/production/QA_CHECKLIST.md` before submitting builds.

Generate Play feature graphic template:

```bash
node scripts/generate-brand-assets.mjs
```

Use Expo Go on your phone; set `EXPO_PUBLIC_API_URL` to your LAN IP.
