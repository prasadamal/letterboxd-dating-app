# TwoTickets on iPhone: what you need to do

Plain steps, in order. You do not need a Mac. Never paste passwords, keys or codes into a chat: the steps say exactly
where each one goes. Things that cost money are marked 💳.

Wayfare's guide starts with the same two steps. **Do those once; they count for both apps:**

- [ ] **Join the Apple Developer Program** 💳 ($99 a year, for all your apps): https://developer.apple.com/programs/enroll/
      → **Individual / Sole Proprietor**. Apple usually answers within 48 hours. Your own name is then shown as the seller.
- [ ] **Find your Team ID**: https://developer.apple.com/account → Membership details → ten letters and numbers. It is not
      a secret. Tell me, once, for both apps.

After that, about 40 minutes of your time for TwoTickets.

---

## Part 1. Two "go aheads" for the live server (1 minute)

The code for **Continue with Apple** is ready and tested, but nothing on the live server has changed yet. It needs:

1. **One new column in TwoTickets' database** (`supabase/migrations/20261225140000_apple_sign_in.sql`): it remembers which
   Apple account belongs to which member. It only adds something empty; no member and no older app notices it.
2. **The new server code**, which goes live by itself when this work is merged into `main`.

**Tell me:** "go ahead with the Apple column" and "merge the iPhone work". Without the column, the button says that
signing in with Apple isn't set up yet, and everything else works as before. There is no iPhone app out there yet, so
neither step can disturb anybody.

---

## Part 2. Let EAS make TwoTickets' Apple certificates (once, about 15 minutes, free)

This is the only step that needs a computer (Windows or Mac), and it comes after Part 1's merge. If you still have the
window from Wayfare's guide open, Node.js is there already.

1. Install **Node.js** (https://nodejs.org, the **LTS** version, all default options).
2. Download the code: https://github.com/prasadamal/letterboxd-dating-app/archive/refs/heads/main.zip, then unzip it.
3. Open a terminal **in the app folder**:
   - Windows: open the unzipped folder, then `mobile`. Click the address bar, type `powershell`, press Enter.
   - Mac: open Terminal, type `cd ` (with a space), drag the `mobile` folder onto the window, press Enter.
4. Type each line and press Enter. Wait for each to finish:
   ```
   npm install
   npx eas-cli@latest login
   npx eas-cli@latest credentials --platform ios
   ```
   - `login`: your **Expo** account (the one that owns the Android builds).
   - `credentials`: choose **production**, then **Yes** to "Log in to your Apple account", and use your **Apple** ID.
     Approve the code on your iPhone.
   - Answer **Yes** to everything it offers to generate or set up: distribution certificate, provisioning profile, push
     notifications. If Wayfare's certificate or push key is offered, reuse it: Apple allows only a few per person.
   - If it offers an **App Store Connect API Key for EAS Submit**, say **Yes** (reuse Wayfare's if you made one). With it
     I can send builds to TestFlight without your password.

**Tell me:** "TwoTickets certificates done".

---

## Part 3. Create the app in App Store Connect (5 minutes)

1. Open https://appstoreconnect.apple.com → **Apps** → the blue **+** → **New App**.
2. Fill in:
   - Platforms: **iOS**
   - Name: `TwoTickets: Film Taste Match`
   - Primary language: **English (U.S.)**
   - Bundle ID: **app.ariyoo.twotickets** (it appears after Part 2)
   - SKU: `twotickets-ios`
   - User access: **Full Access**
3. Tap **Create**, open **App Information** and copy the **Apple ID** number (10 digits).

**Tell me that number.** It is not a secret.

---

## Part 4. The Apple key for account deletion (10 minutes)

Apple wants a deleted account to end its "Sign in with Apple" too. That needs one key from Apple, saved **only in
Supabase** (never in a chat, an email or the code).

1. Open https://developer.apple.com/account/resources/authkeys/list → the blue **+**.
2. Key name: `TwoTickets Sign in with Apple`. Tick **Sign in with Apple** → **Configure** → choose
   **app.ariyoo.twotickets** → **Save** → **Continue** → **Register**.
3. Note the **Key ID** (10 characters) and tap **Download**. **Apple lets you download the file only once.** Keep it safe.
4. Open https://supabase.com/dashboard/project/kounpkxjjkuoabbofgay/functions/secrets (TwoTickets' project, not
   Wayfare's) and add three secrets (**Add new secret** for each):

   | Name | Value |
   | --- | --- |
   | `APPLE_TEAM_ID` | your Team ID |
   | `APPLE_KEY_ID` | the Key ID from step 3 |
   | `APPLE_PRIVATE_KEY` | open the `.p8` file in Notepad or TextEdit, copy **all** of it with the `-----BEGIN` and `-----END` lines, paste |

5. Tap **Save**.

**Tell me:** "TwoTickets Apple key saved". Without this key deleting an account still works; only Apple's list of apps on
that person's iPhone would keep showing TwoTickets. Apple's reviewers do look for it.

---

## Part 5. First test on your iPhone 💳 (uses EAS build credits; I ask first)

1. I start an iPhone build from here and send it to **TestFlight**.
2. Install **TestFlight** from the App Store. An email "TwoTickets is ready to test" arrives: open it on the iPhone →
   **View in TestFlight** → **Install**.
3. Try these. A machine can't, because they need a real iPhone or a real Apple account:
   - [ ] **Continue with Apple** as someone new: once with your email shown, once with **Hide My Email**.
   - [ ] Close Apple's window halfway: you should be back on the same screen, nothing lost.
   - [ ] **Continue with Google**, then Settings → Apple → **Connect**.
   - [ ] A notification, and tapping it (allow them when the app asks).
   - [ ] A profile photo from your library.
   - [ ] Share a picture (the Top 10 of 2026, or "Share my results" after the ten films) and choose **Save Image**.
   - [ ] **Delete account** on a test account made with Apple: Apple asks you to confirm. Afterwards TwoTickets is gone
         from the iPhone's Settings → your name → **Sign in with Apple**.

Tell me what you see, especially anything that looks wrong. Screenshots help.

---

## Part 6. Submission (I prepare, you approve)

- The store text and privacy answers are in `listing.md`, the notes for Apple's reviewers in `REVIEW_NOTES.md`.
- The reviewer's log-in is the same kind as Google Play's ("Tester login"). You type its password into App Store Connect.
- Submitting is public, so I only do it when you say so.

---

## Good to know

- **Someone who joined with Apple can't log in on Android or the web with Apple.** Those have no Apple button. In
  Settings on the iPhone they can connect Google, and then log in everywhere.
- **You do not need** a Mac, Xcode, an iPad version, or a separate Google set-up for the iPhone: Google opens in Apple's
  own secure sign-in window, through the same page on ariyoo.app that the Android app uses.
- **What is checked by machine:** `.github/workflows/twotickets-ios-check.yml` builds the app on one of GitHub's Macs and
  goes through it on a simulated iPhone, with a stand-in for the server.
