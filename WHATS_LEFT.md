# What's left: TwoTickets

Where things stand on 2 January 2027, and what is still to do before the public launch.

**Finished and waiting for the owner's yes:** version 1.7.0 and the film lists (switched off), on the branch `claude/sweet-thompson-9h9enz`. Where everything is and how it goes
live, for both apps: `docs/handoffs/next-builds.md` in `prasadamal/ariyoo-clone`, same branch.

## Where we stand

| Area | State |
|---|---|
| Code | `main` has the launch audit, friend requests, the Top 10 game, the new People tab, the server's move to Supabase, the corrections of 23 to 25 December, those of the final audit of 26 December and of the full test of 29 December, and, since 30 December truer film personalities, film levels and a clear "ten a day", and since 31 December film stamps, the check of everything, and pictures to share (film personality, two Top 10 looks, "My month in films") (`CHANGELOG.md`). Android phones got the new names with the server; levels, stamps, the pictures to share, the bigger poster, smaller profile photos and the clearer first day reach them with Play build 19. The server and the web version run it. All tests pass, and the screens are checked on Android 9, 10, 14 and 16 emulators (`twotickets-device-check.yml`). |
| Server (Supabase function `api`) | Updates itself from `main` after each merge (`docs/supabase-function.md`). The web version and the admin page use it since 25 December. Installed Android versions still use the copy on Render until they get build 16 or newer; then Render's `reelmates-api-kshi` can go. |
| Database (Supabase) | Every migration is applied (the newest on 2 January 2027: `20270103090000_admin_app.sql`) but one: `20261225140000_apple_sign_in.sql`, on hold with the iPhone app. Pro plan since 28 December: a copy every day, kept for seven days, and no more pauses. |
| Android app | Closed test on Google Play; the last build known to be there is 15 (1.6.8, 23 December). Build 19 (1.6.10, made from `main` on 1 January 2027) waits to be uploaded (step 1). It takes the place of 16 (25 December) and 18 (made on GitHub on 28 December); 17 was stopped halfway. Play Console shows which one testers have. Builds up to 16 change only with a new Play build. 18 and 19 can get quick updates, but 18 has older phone code, so those made from `main` now reach 19 only (`docs/production/QUICK_UPDATES.md`). |
| Web version | https://ariyoo.app/twotickets/, copied by hand into the `ariyoo-clone` repository. New on 29 December: notifications in browsers and on an iPhone's Home Screen, pull to refresh, questions in the app's own look. Since 31 December it fills the whole screen when it is opened from an iPhone's Home Screen. Still to do, on a real iPhone: look whether the menu bar stands at the bottom, and try a notification. |
| Admin page | https://ariyoo.app/control/, one page for TwoTickets and Wayfare, live since 2 January 2027: only the owner's Google account opens it. Tried with made-up accounts and stand-in servers; the owner's own sign-in is still to be tried. The old page, https://ariyoo.app/twotickets-admin/, with the admin key, still works. |
| iPhone | Written and tried on a simulated iPhone, not in the App Store ("The iPhone app" below). iPhone users have the web version until then. |

## Before the public launch

These need the owner's accounts. Best done in this order.

1. **Upload Play build 19** (1.6.10, made from `main` on 1 January 2027), in place of builds 16 and 18. Or skip it and upload 1.7.0 once that is built ("The next store build" below). **Test two things first,** because this build
   uses only the server on Supabase: sign out and in again with Google on https://ariyoo.app/twotickets/, and open
   https://ariyoo.app/twotickets-admin/ with the admin key. If one of them fails, don't upload yet. Then, on expo.dev, open the project, Builds, and
   download the `.aab` (Expo keeps it until 31 January 2027). In Play Console: TwoTickets, Test and release, Testing, Closed testing, Create new release, Upload, then send it
   for review. (Expo can only do this itself once its account has a Google service account key for Play.)
   - **Change the Data safety form in the same visit:** Play Console, Policy and programs, App content, Data safety. "Device or other IDs" becomes
     required, for App functionality and Analytics (`docs/store/google-play/data-safety.md`). The privacy policy on ariyoo.app says it since 1 January.
   - **It takes the app off Render's free server.** Installed versions still call it, and it sleeps after 15 minutes
     without visitors: whoever opens the app next waits for it, or is turned away by Render meanwhile and reads
     "TwoTickets isn't answering right now". Until nearly everyone has build 16 or newer, Render has to keep running. (Render's
     paid plan, about $7 a month, would spare them the wait, but it isn't needed once the build is out.)
   - It brings everything finished since build 15: friend requests can be accepted in the app (until then the web version
     does it), the new People tab, signing in through the browser also when Android closed the app meanwhile, and the
     other fixes in the first entries of `CHANGELOG.md`.
   - **It brings quick updates,** and all the film personalities, levels, stamps, pictures to share and the bigger poster that the web version has.
   - Expo's free plan has 15 Android builds each month for all apps together.
   - **It also brings two repairs,** in `main` since 25 December: a tapped message always opens its chat, where
     now and then Today opened instead, and the app no longer closes while it opens on some virtual phones. If Google's
     pre-launch report shows a crash in `android_unsafe_frame_pointer_chase`, it is this one. From the engine's code it
     can't happen on ARM phones, and nearly all phones are.
   - **And the app gets through again when its connection has died without a word,** as after a tunnel or in a lift
     (`CHANGELOG.md`, final audit). Builds up to 16 may then need to be closed and opened again.
   - **On Android 10 and older, the film search makes room for the keyboard** (`CHANGELOG.md`, final audit). Until then: the
     phone's Back button closes the keyboard, and "Cancel" and the rest of the films are there.
   - **Nobody has to close the app for a quick update:** "A new version is ready. Restart" on Today and on the welcome page,
     and one tap (`docs/production/QUICK_UPDATES.md`). The build itself has everything that was in `main` when it was made:
     merge first, build last.
   - **The app no longer comes back as an empty page** after text and display size were changed almost at the same moment
     (`CHANGELOG.md`, 28 December). Until then: close it and open it again.
   - **Google wants it by 15 February 2027:** from then on, apps with much code have to be
     [shrunk](https://support.google.com/googleplay/android-developer/answer/18852573), or Play may show them less or hold back
     updates. Builds up to 16 aren't (45 MB of code); 19 is (17 MB).
2. **Decide whether the server gets an address of ours.** The app has the server's address inside it, and
   that is Supabase's now: `kounpkxjjkuoabbofgay.supabase.co`. If Supabase has to be left one day, or its address is
   blocked somewhere (Indian providers did that to `supabase.co` for about a week from 24 February 2026), every installed
   app stops until it is updated. With `api.ariyoo.app` in the app, the address can be pointed elsewhere the same day.
   Supabase sells this as a [custom domain](https://supabase.com/docs/guides/platform/custom-domains): $10 a month, on the
   paid plan only, which we have since 28 December. From build 19 on, a quick update can change the address too, as long as people still open the app.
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
   nobody in inside Instagram, so sign-up leads to the phone's own browser. On Android a button must open it. On an iPhone
   Instagram allows no such button: there the panel shows the two taps in Instagram's own ⋯ menu. If the words in that
   menu are different on your phone, tell us what they say.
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
   The quickest way: https://ariyoo.app/twotickets-admin/, **Send a notification**, **Send to me** (once the table of
   `20261231140000_announcements.sql` is on the live database). It says whether Google accepted it.
8. **Switch on the reminders.** Make up a long random value and put the same one in two places: Supabase, Edge Functions,
   Secrets, as `CRON_SECRET`; and GitHub, this repository, Settings, Secrets and variables, Actions, as
   `TWOTICKETS_CRON_SECRET`. Until then the daily reminder and the weekly pause of inactive accounts do nothing.
9. **Set up emails.** Without them nobody is told when a report comes in. In Supabase, Edge Functions, Secrets, add
   `RESEND_API_KEY` and `EMAIL_FROM` (`LAUNCH_GUIDE.md`). Each new report then emails support@ariyoo.app. Password resets
   use it too; new accounts use Google. `/api/v1/health` then says `"email":"configured"`. The pages that password-reset
   links open are still on Render: move them before it goes.
10. **Supabase Pro: done on 28 December** ($25 a month, and about $10 for the second project). TwoTickets and Wayfare share it:
   2 million calls of the server, 250 GB of traffic and 100 GB of files a month. Supabase now makes a
   [copy of the database every day](https://supabase.com/docs/guides/platform/backups) and keeps seven of them; files, such as
   profile photos, aren't in it. Look once at Supabase, project moviematch, Database, Backups, whether the first copy is there.
   ariyoo.app itself stays on Render, which has [5 GB of traffic](https://render.com/docs/outbound-bandwidth) free.
11. **Remove your own test accounts.** The first demo accounts, whose password was once public, are gone. Four more test
   accounts, with addresses at example.com, are still there (26 December). `npm run db:prelaunch-cleanup -- --emails
   a@example.com,b@example.com` shows what would go; adding `--yes` deletes them for good. Keep the reviewers' account:
   Google signs in with it before it lets the app out to everyone. Nobody had used it by 24 December, so try it once:
   log-in screen, **Tester login**, with the email and password that are in Play Console under App access. From the build
   after 16 the way there is **Trouble signing in?** → **Tester login**: change the App access instructions with that build.
12. **Read reports and complaints, several times a day:** https://ariyoo.app/twotickets-admin/ (reports with the profile
    and chat, and people waiting to be verified; `LAUNCH_GUIDE.md` 2.3), and support@ariyoo.app, which every policy and
    the Play listing name. The policies promise a review of reports and an answer to complaints within 24 hours, and that
    intimate or impersonating content comes down within 2 hours. They name the Grievance Officer, as India's IT Rules ask
    of every app where people post or chat.
13. **Film posters.** They come from TMDB first, then from OMDb (whose come from IMDb). TMDB is free only while TwoTickets
    earns nothing: **before ads or anything paid, get TMDB's written agreement**, and check OMDb's licence. Until then, or
    without them, `TMDB_POSTERS=off` and `OMDB_POSTERS=off` in Supabase (and in Render while it runs) make the app draw its
    own posters.

14. **Change the Data safety form in Play Console** (Policy and programs, App content, Data safety): tick **Sexual
    orientation** (optional, app functionality) and **In-app search history**, as in
    `docs/store/google-play/data-safety.md`. The app asks who you'd like to meet, and Play has a type of its own for that.
15. **Declare your trader status in Play Console, by 1 February 2027.** Once for the whole account, so it counts for Wayfare
    too: Manage account, Account details, About you. A trader then confirms it for each app, under App content. Without it
    Google can block updates and take the apps off Play, and a wrong answer can do that too. Whoever offers apps as part of
    a business is a trader, and plans to earn money with them point that way:
    [Google's page about it](https://support.google.com/googleplay/android-developer/answer/17594752).
    From 1 March 2027, store pages in the EU and the UK then show the name, address and phone number; without a business,
    only the email address and the country.

## The iPhone app

Written, with tests: Sign in with Apple (app, server and deleting an account), iPhone words, Apple's privacy file, and the
App Store texts and review notes. Nothing of it is in the App Store. In order:

1. **Join the Apple Developer Program** ($99 a year, once for TwoTickets and Wayfare).
2. **A yes to the new column in the database** (`supabase/migrations/20261225140000_apple_sign_in.sql`). Until it exists, the
   server answers that Apple sign-in isn't set up yet; everything else works.
3. **The owner's steps in `docs/store/app-store/IPHONE_LAUNCH.md`:** certificates, the App Store entry, Apple's key,
   pictures. A build for the iPhone costs credits at Expo, so it is made only after a yes.

What was seen, and where: `twotickets-ios-check.yml` builds the app for a simulated iPhone and goes through its screens; start
it from the Actions page. Not seen yet: Apple's own sign-in sheet to the end, notifications, and speed. They need a real
iPhone and the finished Apple account.

Good to know: Apple's button is only in the iPhone app. Whoever joins with it has to connect Google in Settings to get in
on another phone or the web. And "Meet people: coming soon" could make Apple's reviewer ask for a finished app.

## The next store build (1.7.0, after 19)

Written and tested on the branch `claude/sweet-thompson-9h9enz` (`CHANGELOG.md`, first entry). Merge it only right before the build: it changes the
phone code, and quick updates from then on reach 1.7.0 only. If build 19 isn't on Google Play yet, this one can take its place; everything under step 1 above goes for it too.

- **Google's optimising step (R8),** decided by the owner on 2 January 2027 for both apps.
- **Shared links that open the app.** Android 12 and newer ask the website first. So the website needs `/.well-known/assetlinks.json` with the SHA-256 of Play's app
  signing key: Play Console, TwoTickets, Test and release, App integrity, App signing, "SHA-256 certificate fingerprint". It isn't secret. It can be added after the
  build; until then links open the web version, as now. Look afterwards, on a phone with the app from Play, that signing in with Google through the browser still works.
- **Checked on 2 January 2027:** all 90 steps of the phone test on Android 9, on Android 14 and on Android 16, with the film lists switched on in the test's own server
  ([run](https://github.com/prasadamal/letterboxd-dating-app/actions/runs/53283873393)), and the web version in the engines of Safari, Chrome and Firefox
  ([run](https://github.com/prasadamal/letterboxd-dating-app/actions/runs/53281059783)).
  After that only the browser's half of the four favourites changed (`mobile/lib/dragClosesKeyboard.ts`).
- **The live web version still has two faults that are repaired here:** letters of a search get lost at sign-up on small phones, and after reloading a page Save seems to do
  nothing. They go live with the next copy of the web version.
- **Expo 58** is not in it. It repairs a very rare standstill on Android 16 after quick changes of text or display size (`react-native-reanimated`), but it is a bigger
  step, with a full test of its own.

## Film lists: written, switched off, on hold

People make and share lists of films (`CHANGELOG.md`, second entry), in the design the owner chose on 1 January 2027. Same branch as the build above. The phone part comes
with build 1.7.0 and shows nothing until the server is switched on. To switch it on, after a yes and in this order:

1. Supabase, project moviematch, SQL Editor: run `supabase/migrations/20270104090000_film_lists.sql`. It only adds two tables and two functions.
2. Merge the branch, so that the server has the code, and put the new web version on ariyoo.app.
3. The privacy policy (`ariyoo-clone`, `apps/corporate-web/legal/twotickets/privacy/`): one sentence that film lists are seen by film friends and by anyone with the link.
4. Supabase, Edge Functions, Secrets: `FILM_LISTS` = `on`. Apps that are open show the row once they ask for the launch status again. `off` hides everything again and keeps the lists.

Not in it: taking down one single list from the admin page. Until then, suspending a member hides all their lists.

## Later, when there are more members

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
