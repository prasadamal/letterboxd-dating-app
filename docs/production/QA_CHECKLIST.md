# Final QA checklist — TwoTickets launch

Run in **staging** before merging to production and before EAS store builds.

## Automated (CI)

- [ ] `npm test` (unit + validation)
- [ ] `npm run build` (web)
- [ ] `cd mobile && npm run typecheck`
- [ ] Optional: `INTEGRATION_TEST=1 INTEGRATION_API_URL=http://127.0.0.1:4000 npm test` with API running

## API smoke

- [ ] `GET /api/v1/health` → `ok: true`
- [ ] `GET /api/v1/docs` loads Swagger UI
- [ ] `GET /api/v1/platform/status` says whether meeting people is open (the numbers are only in `/admin`)
- [ ] Signup → login → refresh token → logout

## Product flows (manual)

- [ ] Sign-up: name and age (17 is refused), Continue with Google with the Terms box, top four; dating isn't asked about
- [ ] Settings, *+ Someone special*: identity and Show me are asked there
- [ ] Someone new, with no country and no bio: People asks for a photo, and shows people once it is added
- [ ] Today: swipe right / left / up saves ratings; crowd reveal after each swipe; Daily results + share text
- [ ] Film personality appears after 8 ratings (You, friend cards, taste card)
- [ ] Launch gate (use `LAUNCH_*=2` or `country_target` in staging); films-only members don't count
- [ ] Match deck respects Show me, age range and min match (Plus); undo works
- [ ] Mutual match → match overlay → intro chat unlock; conversation starters
- [ ] Read receipts + Supabase Realtime “Live chat connected” banner
- [ ] Chats: likes-you card, new matches row, unread badges
- [ ] Settings: *Films + friends* hides you from People, *+ Someone special* brings you back
- [ ] Taste card link opens on the web (`/taste/<code>`)
- [ ] Block / report → `/admin` queue resolve
- [ ] Verification request → admin PATCH verification
- [ ] Push token register (physical device); tapping a push opens the right screen
- [ ] Cron: daily reminders (streak copy) + inactivity cleanup (staging)

## Store readiness

- [ ] `docs/store/SUBMISSION_CHECKLIST.md` completed
- [ ] `node scripts/generate-brand-assets.mjs` run; export PNGs for listings
- [ ] EAS production builds succeed (Android + iOS)
- [ ] Privacy policy URL live

Sign-off: _______________  Date: _______________
