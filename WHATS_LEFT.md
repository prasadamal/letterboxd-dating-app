# What's left: TwoTickets

Where things stand on 25 December 2026, and what is still to do before the public launch.

## Where we stand

| Area | State |
|---|---|
| Code | `main` has the launch audit, friend requests, the Top 10 game, the new People tab, the server's move to Supabase and the corrections of 23 to 25 December (`CHANGELOG.md`). The server and the web version run it. All tests pass, and the screens are checked on Android 14 and 16 emulators (`twotickets-device-check.yml`). |
| Server (Supabase function `api`) | Updates itself from `main` after each merge (`docs/supabase-function.md`). The web version and the admin page use it since 25 December. Installed Android versions still use the copy on Render until they get build 16; then Render's `reelmates-api-kshi` can go. |
| Database (Supabase) | Every migration is applied. Free plan. |
| Android app | Closed test on Google Play with build 15 (1.6.8, 23 December). Build 16 (1.6.9) is finished and waits to be uploaded (step 1). There are no over-the-air updates yet: app fixes reach people only with a new Play build. |
| Web version | https://ariyoo.app/twotickets/, copied by hand into the `ariyoo-clone` repository. |
| iPhone | Prepared on the branch `claude/inspiring-turing-7l5vk1`, not merged and not in the App Store ("The iPhone app" below). iPhone users have the web version until then. |

## Before the public launch

These need the owner's accounts. Best done in this order.

1. **Upload Play build 16** (1.6.9, finished from `main` on 25 December). On expo.dev, open the project, Builds, and
   download the `.aab` (Expo keeps it until 24 January 2027). In Play Console: TwoTickets, Test and release, Testing, Closed testing, Create new release, Upload, then send it
   for review. (Expo can only do this itself once its account has a Google service account key for Play.)
   - **It takes the app off Render's free server.** Installed versions still call it, and it sleeps after 15 minutes
     without visitors: whoever opens the app next waits for it, or is turned away by Render meanwhile and reads
     "TwoTickets isn't answering right now". Until nearly everyone has build 16, Render has to keep running. (Render's
     paid plan, about $7 a month, would spare them the wait, but it isn't needed once the build is out.)
   - It brings everything finished since build 15: friend requests can be accepted in the app (until then the web version
     does it), the new People tab, signing in through the browser also when Android closed the app meanwhile, and the
     other fixes in the first entries of `CHANGELOG.md`.
   - It was the last of the 15 Android builds that Expo's free plan has each month for all apps together. They renew in
     January.
   - **The next build brings two more repairs,** in `main` since 25 December: a tapped message always opens its chat, where
     now and then Today opened instead, and the app no longer closes while it opens on some virtual phones. If Google's
     pre-launch report shows a crash in `android_unsafe_frame_pointer_chase`, it is this one. From the engine's code it
     can't happen on ARM phones, and nearly all phones are.
2. **Decide whether the server gets an address of ours**, before the next build. The app has the server's address inside it, and
   that is Supabase's now: `kounpkxjjkuoabbofgay.supabase.co`. If Supabase has to be left one day, or its address is
   blocked somewhere (Indian providers did that to `supabase.co` for about a week from 24 February 2026), every installed
   app stops until it is updated. With `api.ariyoo.app` in the app, the address can be pointed elsewhere the same day.
   Supabase sells this as a [custom domain](https://supabase.com/docs/guides/platform/custom-domains): $10 a month, on the
   paid plan only (step 10). With #74, the address can also be changed later without a new build.
3. **Google sign-in for everyone.** Google is the only way to join. Seen on the live site on 24 December: sign-up on
   https://ariyoo.app/twotickets/ reaches Google's own page on phones and computers, and Google accepts the address it
   comes back to (`https://ariyoo.app/twotickets/google-callback.html`), which the app uses too when it signs in through
   the phone's browser. Two settings can't be seen from outside. In Google Cloud, in the project TwoTickets signs in with
   (Wayfare has its own):
   - An Android client should have the SHA-1 of Play's **app signing** key (Play Console, App integrity). Without it the
     app goes through the phone's browser; with it, people pick their account from Google's own list, which is quicker.
   - Google Auth Platform, Audience, should say **In production**.
     [Google says](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview) that an app
     asking only for a name and an email address, like this one, also works for everyone while it says Testing, but
     In production leaves no doubt.

   To check: install from Play on a phone whose Google account isn't a listed tester, and sign in. Then do the same on
   https://ariyoo.app/twotickets/. Last, send yourself that link in an Instagram message and tap it there: Google signs
   nobody in inside Instagram, so sign-up offers the phone's own browser, and its button must open it. If it doesn't,
   the link can still be copied; tell us which phone it was.
4. **Google's two-week test.** For a personal Play account made after 13 November 2023, at least
   [12 testers must be opted in to the closed test for 14 days in a row](https://support.google.com/googleplay/android-developer/answer/14151465)
   before Play Console offers **Apply for production**; the review then usually takes up to a week. Invite a few more
   than 12, because the number must not drop below it. Play Console shows how many there are.
5. **Upload the new store pictures.** Play Console, Main store listing, Phone screenshots: replace what is there with the
   eight from `docs/store/google-play/screenshots/`. The ones made on 21 December show an older app: rating buttons
   without words, and the old People tab.
6. **Open dating when you are ready.** Since 25 December it stays closed until someone opens it by hand, however many people
   have turned dates on, because the Play listing says People is coming soon. Before opening it:
   - change the listing and its category (`docs/store/google-play/listing.md`) and complete Play's child safety
     declaration with https://ariyoo.app/legal/twotickets/child-safety/, then
   - open https://ariyoo.app/twotickets-admin/, and under Launch gate press **Open dating now**.

   Members without a photo count towards the opening, but nobody is shown without one. So ask people to add a photo
   before you open it, or the first ones find hardly anyone there.
7. **Try notifications on a real phone.** Install the newest build from Play, allow notifications, close the app, and
   send it a message or a friend request from a second account. If nothing arrives, do step 3 of
   `docs/production/PUSH_NOTIFICATIONS.md` (the FCM V1 key): on 25 December Expo's tools found no Google key in the account.
8. **Switch on the reminders.** Make up a long random value and put the same one in two places: Supabase, Edge Functions,
   Secrets, as `CRON_SECRET`; and GitHub, this repository, Settings, Secrets and variables, Actions, as
   `TWOTICKETS_CRON_SECRET`. Until then the daily reminder and the weekly pause of inactive accounts do nothing.
9. **Set up emails.** Without them nobody is told when a report comes in. In Supabase, Edge Functions, Secrets, add
   `RESEND_API_KEY` and `EMAIL_FROM` (`LAUNCH_GUIDE.md`). Each new report then emails support@ariyoo.app. Password resets
   use it too; new accounts use Google. `/api/v1/health` then says `"email":"configured"`. The pages that password-reset
   links open are still on Render: move them before it goes.
10. **Supabase Pro before many people come** ($25 a month, and about $10 for the second project). TwoTickets and Wayfare
   share one account, and the server runs there now, so the free plan's limits hold for everything together:
   - **500,000 calls of the server and 5 GB of traffic a month.** Every request and every film poster is a call, and a
     poster is about 60 KB. Posters alone can use 5 GB with roughly a thousand new people.
   - **1 GB of files.** Wayfare backs up photos, so it can use that up with a few thousand of them.

   After a warning Supabase can then [restrict both apps](https://supabase.com/docs/guides/platform/billing-faq#fair-use-policy).
   Pro has 2 million calls, 250 GB of traffic and 100 GB of files, never pauses a project, and makes
   [daily backups](https://supabase.com/docs/guides/platform/backups); the free plan makes none. ariyoo.app itself stays
   on Render, which has [5 GB of traffic](https://render.com/docs/outbound-bandwidth) free.
11. **Remove your own test accounts.** The demo accounts are already gone. `npm run db:prelaunch-cleanup -- --emails
   a@example.com,b@example.com` shows what would go; adding `--yes` deletes them for good. Keep the reviewers' account:
   Google signs in with it before it lets the app out to everyone. Nobody had used it by 24 December, so try it once:
   log-in screen, **Tester login**, with the email and password that are in Play Console under App access.
12. **Read reports and complaints, several times a day:** https://ariyoo.app/twotickets-admin/ (reports with the profile
    and chat, and people waiting to be verified; `LAUNCH_GUIDE.md` 2.3), and support@ariyoo.app, which every policy and
    the Play listing name. The policies promise a review of reports and an answer to complaints within 24 hours, and that
    intimate or impersonating content comes down within 2 hours. They name the Grievance Officer, as India's IT Rules ask
    of every app where people post or chat.
13. **Film posters.** Posters fetched through OMDb come from IMDb. Check that the licence covers a commercial app, or
    set `OMDB_POSTERS=off` in Supabase (and in Render while it runs): the app then draws its own posters. Review TMDB's
    terms before charging money.

## The iPhone app

Finished on the branch `claude/inspiring-turing-7l5vk1`, with tests: Sign in with Apple (app, server and deleting an
account), iPhone words, Apple's privacy file, and the App Store texts and review notes. Nothing of it is live. In order:

1. **Join the Apple Developer Program** ($99 a year, once for TwoTickets and Wayfare).
2. **A yes to the new column in the database** (`supabase/migrations/20261225140000_apple_sign_in.sql`), **then to the
   merge.** In this order: until the column exists, the server answers that Apple sign-in isn't set up yet.
3. **The owner's steps in `docs/store/app-store/IPHONE_LAUNCH.md`:** certificates, the App Store entry, Apple's key,
   pictures. A build for the iPhone costs credits at Expo, so it is made only after a yes.

Not seen yet:

- The app's screens on an iPhone. `twotickets-ios-check.yml` builds it for a simulator and goes through them. On
  25 December it built there for the first time, but the check wasn't finished. Start it again from the Actions page.
- Apple's own sign-in sheet to the end, which needs a real iPhone and the finished Apple account.

Good to know: Apple's button is only in the iPhone app. Whoever joins with it has to connect Google in Settings to get in
on another phone or the web. And "Meet people: coming soon" could make Apple's reviewer ask for a finished app.

## Waiting for a yes

Finished work in open pull requests, checked by their own tests. All three were tried together with the corrections that are
in `main` since 25 December and with the new server. Every server test passes, and every app test but one of #74's own
(below). The order matters:

- **#75, one command for every check:** changes nothing in the product. Any time.
- **#76, faster film search and 1,842 more Indian films.** It was written for a server that never stops. A search costs a
  Supabase worker about 0.1 s of processor time with it, which is fine. Before merging:
  - In `loadChart` (`server/services/filmService.js`) both sides changed: keep the one with `getFilmCatalogue`.
  - What goes on looking after the answer (`asked` in `searchFilmsNow`) has to go through `runInBackground`
    (`server/lib/host.js`), or a worker that stops takes it along.
  - The films get into the database when **Render's** server starts, and the search for their posters runs only there too,
    for about 200 films after each start. So merge it while Render still runs. Afterwards `npm run db:seed` can add the
    films, but the posters would need a scheduled job.

  The web version then has to be built and copied again; the app gets its part with a build.
- **#74, quick updates without a new Play build:** before the next build (January), so that later fixes don't need one. It has
  to be brought together with `main` first: on its own, the app would lose a notification that is tapped when Android has
  closed it in the meantime, and still lose Google's answer then (`mobile/plugins/fresh-start.cjs` keeps both). Before merging:
  - The phone check, its workflow, `fake-api.mjs`, `errorReports.ts`, the privacy policy and the two lists changed on both
    sides; they add different things, and both can stay.
  - Its check that an update still has live chat in it looks for the database's address. The server's address begins with
    the same words now, so the check always says yes (and its test in `quickUpdates.test.cjs` fails). It has to look for
    the address on its own (`mobile/scripts/update-rules.cjs`).

  Together with it, merge #106 in `ariyoo-clone` (the privacy policy) and change the Device IDs answer in Play's Data
  safety form (`docs/store/google-play/data-safety.md`).

## Later, when there are more members

- **Links that open the app.** A shared link to ariyoo.app/twotickets/ opens the web version, also on a phone that has
  the app. To open the app instead, a new build needs an intent filter for that address, and the website needs
  `/.well-known/assetlinks.json` with the SHA-256 of Play's app signing key (Play Console, App integrity).
- **Deck shortlist above 300 people.** The deck scores at most 300 eligible people per request: those who share your
  picks first, then the most recently active. Above 300 in an area, alike people with no shared pick can be skipped. In
  a 360-fan simulation with a 100-person cutoff, about half of each fan's five most alike people were never scored. Fix
  this before an area passes 300 eligible people.
- **Early exposure.** In a 360-fan simulation, 40 fans weren't in anyone's first ten cards on day one. The fairness
  factor only starts once likes pile up. Watch this with real members.
- **Tune matching on real outcomes.** The match score is saved when two people match, and admin insights compares it
  with who starts chatting. After a few hundred matches, fit the hand-set weights to what leads to chats.
- **Pick rarity from members.** Shared picks are weighted by how well known a film is. With enough members, weight them
  by how many members picked it.

## Housekeeping

- Old branches from October and November hold early versions that later work replaced. Look through them before
  deleting any.
