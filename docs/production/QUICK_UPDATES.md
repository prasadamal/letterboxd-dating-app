# Quick updates: changing the app without a new Play build

Builds made since this was added (18, made on GitHub on 28 December 2026, and 19 from 1 January 2027) check Expo at every start for a newer copy of the app's
own code. A change in screens, wording or logic then reaches phones without a new build or a Play review: the app
downloads it in the background and uses it from the start after. Opening the app never waits for it. Builds 16 and
older can't receive any.

**Nobody has to close the app for it.** Once an update has arrived, Today and the welcome page show one line, "A new
version is ready. Restart", and one tap restarts into it (`components/NewVersionLine.tsx`, `lib/newVersion.ts`).

- The app never restarts by itself, and the line is only on pages where no text can be half-written. A rating that is
  still being saved goes first.
- An app that stays open for days looks for an update when it comes back to the front, at most once an hour.
- An update that crashed at its start on a phone is not offered there again, although the phone goes on reporting it as
  downloaded.
- The link that first opened the app is not opened a second time by the restart (`lib/oldLink.ts`).

**A new Play build has everything that was in `main` when it was built,** and its own code is newer than every update sent
before. So merge first and build last: whoever installs that build has the newest code from the first opening.

**The web version does the same** (30 December 2026): once a new copy is on ariyoo.app, open pages show the same line. They look for
one when they open, after ten minutes away and every hour (`public/register-sw.js`, `lib/newVersion.web.ts`).

## What still needs a new build

An update carries only JavaScript and pictures. These change the phone side of the app and need a build:

- adding or upgrading a library with phone code, or Expo itself
- permissions, the icon, the launch screen, the app's name, a plugin or anything else in `app.json` and `app.config.js`
- a new `google-services.json`

The version number alone is not one of them.

**An update can't reach a build it doesn't fit.** Every build carries a fingerprint of its phone code
(`runtimeVersion: fingerprint`, `mobile/fingerprint.config.js`), and Expo and the app both take only updates with the
same one. If the fingerprint has changed since the last build, `scripts/publish-update.cjs` stops and says so.

**The iPhone's own settings are not in `app.json`.** They are in `mobile/scripts/iphone-config.cjs`, and join only builds with
`TWOTICKETS_IPHONE=1` (the `ios` parts of `mobile/eas.json`). Android's fingerprint covers all of `app.json`, so one iPhone line
there would cut every Android phone off from quick updates. The script below sends to Android only; quick updates for iPhones
come after the first iPhone build, and have to be made with the same switch.

## Sending one

1. Merge the change into `main`.
2. On expo.dev, open the project, Workflows, **TwoTickets quick update**, and run it on `main`. Or:

   ```bash
   cd mobile
   npx eas-cli workflow:run .eas/workflows/twotickets-update.yml --ref main -F action="check only" -F message="Clearer rating buttons"
   ```

3. **check only** makes and checks everything and sends nothing. Then run it again with **send**. `rollout` 20 sends it to a
   fifth of the phones first; raise it on expo.dev under Updates.
4. On a phone, open the app, wait for the line "A new version is ready" and tap it. Settings then shows `TwoTickets 1.6.9+1a2b3c4d`:
   the letters after the plus are the start of the update's ID. Feedback and error reports carry the same.

It refuses to send when no finished build on that channel has the same phone code, when tests fail, when the code
doesn't contain the server's address, the key for live chat or the Google sign-in ID, or when `google-services.json` is missing (notifications
would switch off).

**Taking one back.** For the last one only, revert its change on `main` and send again. **undo** returns every phone to the
code inside its build, without any update since. An update that crashes at start is dropped by the app itself:
the person sees the launch screen that once, and the next start runs the copy from before. Still use **check only** and a
small `rollout` first.

## Limits and rules

- **Expo's free plan** gives the whole account, so TwoTickets and Wayfare together,
  [1,000 people a month who download an update, 100 GiB of traffic and 60 minutes of workflows](https://expo.dev/pricing).
  Someone with both apps counts twice; several updates to one phone in a month count once. Quick updates don't use up
  the 15 Android builds.
- **Google Play** forbids an app to update itself outside Play, but
  [not for code that runs in an interpreter](https://support.google.com/googleplay/android-developer/answer/16559646), like
  this app's JavaScript. Play's policies hold for what an update adds, and it must not change what the app is for.
- **Privacy.** Each check sends Expo a random ID for the installation. The privacy policy and Play's Data safety form
  must say so before the first build with quick updates goes out (`docs/store/google-play/data-safety.md`).

## Builds made on GitHub

The Play workflow (`twotickets-aab-play.yml`) runs Expo's own build steps on GitHub (`eas build --local`) with the
production profile, so its builds are on the production channel and get quick updates like an Expo build. The APK
workflow (`twotickets-apk-github.yml`) sets no channel, so apps built there get no quick updates.

## Shrunk code

Release builds are shrunk with R8 (`expo-build-properties` in `app.json`), and the mapping file for reading crashes goes
into the Play bundle by itself. Play's notice about a missing deobfuscation file stops with the first such build. If a
library ever breaks only in release builds, add a rule for it with `extraProguardRules` in the same place.

## How it is checked

`twotickets-device-check.yml` builds the shrunk app and offers it three updates from a stand-in for Expo's server: a good
one, one for another build, and one that crashes at start. Then it goes through the line "A new version is ready" (alone:
`only` = `new-version`): signed in and before signing in, opened by a link, left open for two hours, and with an update
that crashes after the tap. It also checks that a build and an update work out the same
fingerprint, that the bundle has the mapping file, and that a push message shows up and opens its chat.
