# What's left: TwoTickets

Status on 20 December 2026.

## Where we stand

| Area | State |
|---|---|
| Code | `main` at #60 (app 1.6.5). Root tests (61 modules), mobile tests (70), typecheck, web build and state index pass; lint has 5 warnings, no errors. |
| Server (Render) | #60 is live. Its first deploy timed out on Render's side (the build took 30 s; the server didn't start within 15 min) and the same commit redeployed cleanly. |
| Database (Supabase) | Every migration applied, including `dating_closed_by_admin`. |
| Web | Web app at ariyoo.app/twotickets; privacy, terms and delete-account pages on ariyoo.app/legal/twotickets/. |
| Play | App ID `app.ariyoo.twotickets`. Listing, data safety and graphics ready in `docs/store/`. Four phone screenshots taken (Welcome, Today, Explore, People). |

## Before releasing on Play (owner)

1. Set the AAB workflow secrets: the four `ANDROID_UPLOAD_*` secrets and `TWOTICKETS_GOOGLE_SERVICES_JSON`.
2. Run "TwoTickets AAB for Google Play" with a version code above the last one used (12 or higher).
3. After the first upload, add the App signing SHA-1 and the upload SHA-1 to the Android OAuth client in Google
   Cloud. Without them, Google sign-in (the only sign-in on the phone) fails on Play installs.
4. Closed test with at least 12 testers for 14 days, then apply for production (rule for new personal accounts).
5. Play Console forms: App access ("sign in with any Google account, 18+"), content rating (users interact: yes),
   target audience 18+, ads: no, data safety from `docs/store/google-play/data-safety.md`.
6. Optional: a You-tab screenshot from a real account with ratings.

## Should fix soon

- Email isn't configured on the server (`RESEND_API_KEY`, `EMAIL_FROM`), so reset and verification emails aren't sent.
- Render free plan: cold starts and the slow deploy above. Consider a paid instance before launch.
- Review TMDB's terms before charging money.

## Upcoming features

- **People** (meeting film fans and, by choice, dating): built and closed by admin. Open it when there are enough
  members, and move the Play category to Social or Dating then (Child Safety Standards apply).
- Matching at scale: shortlist above 300 eligible people, fair exposure on day one, weights tuned on real matches,
  pick rarity from member picks (details in `docs/ALGORITHMS.md`).
- iOS App Store release (bundle ID `app.ariyoo.twotickets` is set).
- Possible rename to Kando: check Play, trademarks and domains first. Keep the package ID.

## Housekeeping

- `probe@example.com` is a test account in production (kept on purpose).
- Old branches from October and November: look through before deleting.
