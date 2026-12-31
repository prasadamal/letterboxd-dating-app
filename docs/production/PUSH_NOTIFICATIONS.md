# Android push notifications: one-time setup

(The web version's notifications need no setup: `server/services/webPushService.js`.)

Build 10 on Google Play has no Firebase file (`google-services.json`). Without it an Android phone can't get a push
token, so match, message and daily-reminder notifications never arrive. Nothing in the app or the server logs said so.

The code now handles this:

- `mobile/app.config.js` (through `mobile/scripts/push-config.cjs`) adds the file when one is provided.
- A Play build without the file stops with a message pointing here.
- Builds without the file don't ask for notification permission at all.

The steps below are owner-only because they need the Firebase, Expo and Google Cloud accounts. They follow Expo's
guide, [Obtain Google Service Account Keys using FCM V1](https://docs.expo.dev/push-notifications/fcm-credentials/).

## 1. Firebase: register the Android app

1. In the [Firebase console](https://console.firebase.google.com), add a project. You can pick the existing Google
   Cloud project that holds the Google sign-in clients, so everything stays in one place.
2. Add an **Android app** with package name **`app.ariyoo.twotickets`**. The SHA-1 is optional here.
3. Download **`google-services.json`**. Don't commit it: this repository is public, and `mobile/.gitignore` already
   leaves it out.

## 2. Give the file to the builds

**Expo Services (`eas build`).** On expo.dev, open the project and go to Environment variables. Add a variable with:

- name: `GOOGLE_SERVICES_JSON`
- type: **File**
- value: the downloaded file
- visibility: **Sensitive**
- environments: **production** and **preview**

Or from `mobile/`:

```sh
eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json \
  --visibility sensitive --environment production --environment preview
```

On the build server the variable holds the file's path, and `app.config.js` uses it.

**The GitHub Play build** ("TwoTickets Play build" workflow) runs Expo's build steps outside Expo's servers, so it can
read this variable only if its visibility is Sensitive, not Secret. Or add the repository secret
**`TWOTICKETS_GOOGLE_SERVICES_JSON`** (below), which it uses first. The run stops if the app would have no Firebase settings.

**The GitHub APK build** ("TwoTickets APK" workflow). Under the repository's
Settings, open Secrets and variables, then Actions. Add a secret **`TWOTICKETS_GOOGLE_SERVICES_JSON`** and paste the
whole file into it.

**A build on your own computer.** Put the file at `mobile/google-services.json`.

## 3. Let Expo send through Firebase (FCM V1 key)

The phone needs the file to get a token; Expo's push service needs this key to deliver to it.

1. In Firebase, go to Project settings, then **Service accounts**, and click **Generate new private key**. Keep the
   JSON safe; it is a real secret.
2. Upload it with `eas credentials`: choose Android, then production, then Google Service Account, then **Manage your
   Google Service Account Key for Push Notifications (FCM V1)**, then Upload a new service account key. Or upload it
   on expo.dev under Credentials, then Android, `app.ariyoo.twotickets`, **FCM V1 service account key**.

Without this step, every send fails. The server now logs that as
`Expo push rejected … { InvalidCredentials: n }` (in the Render logs).

## 4. If the Firebase API key is restricted

New Firebase keys usually aren't restricted, so this step is usually not needed.

If you restrict the key in Google Cloud (APIs and Services, then Credentials), allow the **FCM Registration API** and
the **Firebase Installations API**. Under the app restriction, use the **app signing key** SHA-1 from Play Console
(Test and release, then App integrity), not the upload key. A wrong SHA-1 blocks every token with
`403 PERMISSION_DENIED`.

## 5. Build 11 and check it

1. Make the next Play build. With EAS: `eas build --platform android --profile production`. With GitHub: run the AAB
   workflow; the run summary says "Notifications: on". Both stop with a clear error if the file is missing. To ship
   without notifications on purpose, set `TWOTICKETS_ALLOW_NO_PUSH=1` (EAS), or tick "Build without notifications"
   (GitHub).
2. Install it from the testing track, sign in and allow notifications.
3. In Supabase, the `push_tokens` table gets a row for your account with an `ExponentPushToken[…]` token. Then open
   https://ariyoo.app/twotickets-admin/, **Send a notification**, choose yourself and tap **Send to me**. It says within
   seconds whether Google accepted it, or that the key of part 3 is missing.
4. If no row appears, connect the phone and run `adb logcat | grep "\[push\]"`. The app now logs why registration
   failed, such as a missing Firebase setup or a blocked API key.

Not yet checked on a real phone: this setup can only be tested once steps 1 to 3 are done and build 11 is installed.
