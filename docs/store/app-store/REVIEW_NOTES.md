# App Review notes: TwoTickets, first iPhone release

Paste "Notes" into App Store Connect → TwoTickets → the version → App Review Information → Notes. Tick **Sign-in
required** and type the reviewer's email and password there (made with `npm run db:reviewer-account`; they are written
nowhere in this repository).

## Notes (paste this)

TwoTickets is a film-taste app for adults (18+). People rate ten films a day, build a taste profile, keep a film diary and compare their taste with friends.

SIGNING IN
• Please use the email and password in "Sign-in information": on the first screen tap "Trouble signing in?" at the bottom, then "Tester login". That account is an ordinary member.
• Everyone else signs in with Apple (Hide My Email works) or Google. New members give a first name and their age; under 18 is refused.

WHAT TO TRY
1. Today: rate the ten films of the day by swiping or tapping, then see how everyone voted.
2. You: the taste profile, film diary and watchlist.
3. Explore: search any film, director or actor.
4. Film friends: add a friend by code and compare taste. Friends can chat.
5. Account deletion: You → Settings → Delete account. It deletes the account and its data at once. Accounts made with Sign in with Apple also have that ended.

ABOUT "MEET PEOPLE"
The People tab says that meeting new people is coming soon. It is a finished part of the app that our server opens country by country once enough members have joined, so that nobody opens an empty page. Until then nobody is shown to strangers. After it opens, members who choose to can meet people with a similar taste, and turn on dates in Settings. No update is needed for that, so we tell you about it here.

SAFETY (user-generated content)
• Members can report and block anyone from a profile card, a match or a chat. Blocking works at once.
• Names, bios and messages are filtered for objectionable words before anyone sees them.
• We read every report within 24 hours and remove people who break the rules. The Terms, accepted at sign-up, allow no abuse.
• Contact: support@ariyoo.app

There are no purchases, subscriptions or ads in this version.

## Before pasting: check that it is still true

- The reviewer's log-in works on the live server, and "Tester login" is still under "Trouble signing in?".
- Someone looks at the reports every day (admin page → Reports).
- **The "coming soon" card.** Apple sometimes refuses apps that advertise unfinished parts (guideline 2.1). If it does,
  the quick answers are to open Meet people where the reviewer is (admin page), or to hide the People card on the iPhone
  until it opens.
- Nothing about buying "Plus" is visible anywhere in the app.
