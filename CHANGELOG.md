# Changelog

## Waits for the next Play build — 1.7.0 (2 Jan 2027)

Changes the phone code: merge it only right before that build. Quick updates made afterwards reach 1.7.0 and newer, not build 19.

- **A shared link opens the app** in place of the web version: a Top 10, a taste card, a friend's three films, and the plain ariyoo.app/twotickets, which
  leaves an app that is open already where it is (`mobile/app.json` intentFilters, `withoutWebsite` in `mobile/lib/safeLink.ts`). The page where Google's answer
  arrives stays with the browser. Android 12 and newer do this only once the website names the app's key (`WHATS_LEFT.md`); until then links open the web version, as now.
- **Android may make the code faster** (R8, `mobile/plugins/faster-code.cjs`), as Google Play asks for. Tried on a phone it took something too many: "Restart" into
  a new version did nothing, because R8 threw away a mark that Expo's code is read by. `extraProguardRules` in `mobile/app.json` keeps it; Expo 58 has the same rule itself.
- **The newest parts of Expo 57** (57.0.34), and the tools that build the app without the security holes that small updates can close. What is left of them needs Expo 58.
- **Save leads on, also on a page that the browser loaded again.** Editing the profile, logging a film and a few others only knew the way back. A page that
  Safari reloads, or that a link opens, has nothing behind it: it saved, stayed where it was, and looked as if it hadn't (`mobile/lib/leave.ts`).
- **The film searches of the Top 10 and of the four favourites** say "Looking…" until the answer is there, and no longer "No films found" in between.
- **In a browser every letter of a search arrives** while choosing the four films at sign-up. On small phones the list got shorter with the first letters, the browser
  moved it, and the app took that for a drag and closed the keyboard: "Tokyo" became "To" (`mobile/lib/dragClosesKeyboard.ts`). The phone app never had this.

## Written, switched off — Film lists (2 Jan 2027)

People make lists of their own, such as "Most awaited of 2027". **On hold:** the owner chose the design and wants it kept back. Nothing of it shows, and its
addresses answer "not found", until the server has `FILM_LISTS=on` (how: `WHATS_LEFT.md`).

- **A row on the People page,** above Meet people: "New list", your own, then your film friends' newest. Each card shows the first three posters.
- **Making one:** a title in your own words (60 letters, checked like a bio), up to 20 films from the search, films that aren't out yet too. Tap a film to move it
  or take it out. A new list is kept on the phone until it is saved; a page that reloads loses nothing.
- **The list** is a wall of posters with their numbers. Film friends and whoever has the link (`ariyoo.app/twotickets/list/?code=…`, no account needed) can look at it and
  nothing else; a member can report it. The owner shares it as a picture or sends the link, changes it, or deletes it for everyone.
- **When a film on the list comes out,** its owner gets one message, by day in India, and the list says so for two weeks. Nobody else hears of it.
- Blocked, deleted and suspended members' lists are gone for everyone. Two rows of one film made one (admin page) keep their place in every list.
- Needs `20270104090000_film_lists.sql` **before** the switch. Tests: `server/tests/filmLists.test.js`, `supabase/tests/film_lists.sql`, `mobile/tests/filmLists.test.cjs`, and
  `runLists` in `mobile/scripts/web-smoke.mjs`; on the phone `only: film-lists` in `mobile/e2e/device-checks.sh`.

## Live since 2 January 2027 — The server side of one admin app for both apps

The page itself is in the other repository (`ariyoo-clone`, `apps/corporate-web/control`, later at ariyoo.app/control).

- **One sign-in.** The admin routes now also let in who is signed in there with a Google account that Wayfare's database lists as an admin.
  This server asks that database, with the token itself, and keeps the answer for a minute (`server/services/ownerSignIn.js`). An account there with a password instead of Google never gets in. The admin key
  of the older page goes on working. `OWNER_SIGN_IN=off` switches the new way off.
- **Members:** found by name, email address or invite code; the account, numbers and reports of one; correct a profile, sign out everywhere,
  delete (the name has to be typed). Never shown: diary notes, birth dates, who somebody is interested in, chats without a report.
- **Films:** title, year, language, genres, other names, makers, cast, music and release date can be set by hand, and **stay**, whatever
  Wikidata, TMDB or the catalog files say later (`film_edits`, put back by triggers). "Back to automatic" undoes each one. Add a film from TMDB
  or by hand, hide one, make two rows of one film one: nobody's ratings, diary or lists are lost, and it doesn't come back.
- **Posters:** every poster TMDB, OMDb and Wikimedia have of a film, to choose from; or none, or the automatic one again. A chosen one has an
  address of its own, so phones don't go on showing the one before.
- **The day's ten:** today and the next six days, each film to be swapped. Whoever has answered the old film keeps their ten.
- **A log** of everything done there, and of each look at a member (which fields changed, never to what).
- Today's challenge to a friend now takes the person's own ten, which can differ from the day's after a swap.
- Needs the migration `20270103090000_admin_app.sql` **before** the server. Tests: `server/tests/adminApp.test.js`, on a real Postgres in memory
  (`server/tests/pgliteDatabase.js`).

## In the browser since 2 January 2027 — Things to search for, one tap away

- **A tap into Explore's search box now brings one line of suggestions**, in pills like the tabs of a Wayfare trip: what comes out next, a
  language, a star or director, a genre. One tap searches, another tap on the same one clears it; typing your own words hides the line.
  "Log a film" has the same line, without what isn't out yet (`mobile/components/SearchIdeas.tsx`, `mobile/lib/searchIdeas.ts`).
- The languages and genres of your favourite films come first. Otherwise another cinema leads each day; outside India the rest of the world.
- `tests/searchIdeas.test.cjs` asks the server's own search about every word that can show: each one finds films.

## In the browser since 2 January 2027 — Sharp posters, there at once

- **Posters were blurred** because OMDb's addresses lead to pictures only 380 points wide, cut to one shape, and the server asked for no
  better. It now takes the whole picture, and each place gets the width it needs (`&w=185`, `342`, `500` or `780`): the card of the day 780,
  a row in a list 185, which also loads faster (`server/lib/films/omdbPosters.js`, `mobile/lib/posterSize.ts`).
- **Every poster from before TMDB is looked up at TMDB once more.** Nobody waits for it: the old one shows, now sharp, and the next time it is
  TMDB's.
- **The first person no longer waits two seconds.** Posters are looked up ahead of time, the best known films first: some 200 each time,
  every two minutes while people use the app, until every film has an answer; then twice a day (`server/services/posterAheadService.js`, with
  the turn-taking of the film list, `claim_film_news`: nothing changes in the database's structure). OMDb isn't asked while TMDB is away.
- **On Today the next three posters load while you look at the first** (`components/FilmSwipeDeck.tsx`).
- **"Lokah Chapter 2"** is "Lokah Chapter 2: Michael" at TMDB. A name that goes on with a subtitle there now counts as the same film, when
  language and year fit and our name has more than one word.
- Android phones get the sharp pictures on Today from the server at once; smaller pictures in lists and loading ahead come with their next
  quick update.

## In the browser since 2 January 2027 — Out of Instagram on an iPhone

- **"Open in Safari" did nothing inside Instagram.** Since March 2026 Instagram and Facebook on iPhones ignore every link that leads out of
  their own browser ([reported by others too](https://github.com/shalanah/inapp-debugger/issues/16)), and Google signs nobody in there. So on
  an iPhone in Instagram, Facebook or Threads there is no such button any more: the panel shows the two taps in the app's own menu, with an
  arrow to where its three dots are, and the link to copy (`components/OpenInBrowser.tsx`, `keepsPeopleInside` in `lib/inAppBrowser.ts`).
- **Any other app that ignores the button** is found out by itself: still here a moment after the tap, and the two taps are shown instead.
- Web version only. Covered by `tests/inAppBrowser.test.cjs` and `runInsideApp` in `scripts/web-smoke.mjs` (Instagram on iPhone and Android,
  Telegram on iPhone).

## Live since 2 January 2027 — Posters from TMDB (1 Jan 2027)

- **Posters come from TMDB first**, the film list Letterboxd uses too; OMDb is asked for what TMDB doesn't have. Without a key for TMDB
  everything stays as it was.
- **Films without an IMDb number get a poster too:** some 410 of them, many Hindi films and most of the announced Malayalam ones. They are
  looked up by name, and a poster is taken only when name, language and year fit one film alone. The wrong poster is worse than none.
- **Where nobody has a poster yet, we ask again after three days**, not after thirty: an announced film gets its poster any day.
- **A film typed into "My top 10 of 2026"** is looked up in TMDB too; OMDb is asked only when TMDB finds nothing or can't be reached
  (`server/lib/films/tmdbFilms.js`).
- **TMDB's logo and its sentence** stand at the end of Settings, as its rules ask. Its free key is for an app that earns nothing: before ads
  or anything paid, TwoTickets needs TMDB's written agreement (`WHATS_LEFT.md`, 13).
- **To go live, in this order:** `TMDB_API_KEY` among the secrets in Supabase (`docs/supabase-function.md`),
  `supabase/migrations/20270102100000_posters_by_name.sql` in the database, the merge (server), the web version and the privacy page on
  ariyoo.app. Android phones show the credit with their next quick update. `TMDB_POSTERS=off` takes it all back.

## Live since 1 January 2027 — One film, one entry

- **A film that Wikidata has twice is added once.** "Gatto" (2027) stands there under two numbers, so it came into the list twice. The daily
  check now leaves out a new entry with the name, language, year (or the one beside it) and a director of a film we have. Two films that only
  share a name stay two films. Server only (`server/services/filmNewsService.js`); nothing changes in the database's structure.
- **Done when it went live:** the second "Gatto" is out of the live database; nobody had used it.

## Live since 1 January 2027 — Films that aren't out yet, found by themselves

- **Announced films are added by themselves.** Twice a day the server looks at Wikidata and at English Wikipedia's list of upcoming films and
  adds the new ones (`server/services/filmNewsService.js`). Nobody has to add a film by hand. In a trial with the real lists on
  1 January 2027 nearly 800 announced films were found, among them those Wikidata still calls a "film project".
- **Date, name, cast and crew stay up to date.** A film that isn't out yet, or has just come out, is read again every two days: put off,
  renamed (a working title gets its real one), new people. Every other film we can look up is read again every three months.
- **Cast, director and music** show under a film in the search and on the watchlist, and searching for a person finds what they made and
  what they are making now.
- **59 films of 2027 and later** are there from the first minute: 11 Malayalam, 6 Tamil, 8 Telugu, 9 Hindi, 1 Kannada, 18 in English and 6
  from Korea and Japan; one of them (Mysaa) came out today (`server/data/upcomingFilms.js`). Until now the newest film was from 2026.
- **Find and save them:** the search shows when each one is out, with the bookmark to save it. The watchlist shows the date too.
  Searching "upcoming", "upcoming malayalam" or "2028" lists them, the next one first.
- **Nobody is asked about a film nobody has seen:** no rating buttons, no diary, no favourite, no charts or suggestions before its day.
  The server refuses it as well, so older versions of the app say so instead of saving it. From its day on it is a film like any other.
- A film found on Wikidata before it is out keeps its date as well, and follows it when the film is put off.
- **How it went live:** `supabase/migrations/20270101180000_upcoming_films.sql` and our 59 films in the database, then the API function, then the
  merge, then the web version. Our own films have to be there before the check first runs, or it adds them a second time.
- **On Android phones** it comes with the first quick update after Play build 19, or with the next build.

## In the browser since 1 January 2027 — A bigger poster on Today in a browser tab

- **In a browser tab** (Safari, Chrome) Today no longer shows the stamp line above the film: the browser's own bars already take
  their share of the screen, and the poster gets that room (on an iPhone in Safari 294 x 367 points instead of 254 x 317).
- **The line stays** in the Android app and in the web app opened from the Home Screen. In a tab the stamps are on You, as before.
- With the next web version. Nothing changes on the server or in the Android app.

## In the browser since 1 January 2027 — Change a film you added

- **"Added by you" in "My top 10 of 2026":** the films someone added by hand, each with Edit and a way to take it out, on the choosing
  page and on the finished list. Only their own: nobody can change what others added.
- **Edit** uses the same box and the same check. The corrected film keeps its place in the list and every answer given about it.
  Saving a film that was typed without a connection looks it up again. Taken out of a finished list, the others close up.
- **Undo** stands at the bottom for 8 seconds after a film is taken out, and puts it back in its old place with every answer.
- Under each of these films stands who can find it: "Everyone can find it" or "Only on your list".
- A film already shared stays there for others when the person who added it changes their own list: it is a real film of 2026.
- **Found with real films after the release, and repaired:** a film that only IMDb's data knows ("With Love") was stored but missing in
  that same answer; Wikidata and IMDb's data are now asked at the same time (one film took 13.5 seconds, longer than the app
  waits); a film of another year is named from IMDb's data too; a film made in 2025 and in cinemas in 2026 counts.
- A limit of 250 titles a day for IMDb's data now holds for all copies of the server together.
- Nothing to run in the database. With the next merge (server), the next web version, and the next quick update or Android build.

## Live in the browser since 1 January 2027 — A film you add is there for the next person

- **"My top 10 of 2026": a film somebody adds by hand is there for everybody else,** under "Added by others", among "Show me 20 more",
  in the search, and among the new films on Explore.
- **It is checked first:** is there such a film, is it from 2026, and how is it spelled? Our own films are found in any spelling
  ("Moderaatri" finds Modha Rathiri); others are looked up on Wikidata and in IMDb's data. Close to a film we know: "Is it one of these?"
  From another year: it says which. Others see the proper title, never what was typed.
- **Whoever typed it can have it at once either way,** also when nobody knows the film or there is no connection; it then stays on their own list.
- A friend's link carries the added films too. The box moves to the top of the page when something shows under it.
- **Modha Rathiri** is on the list and on Explore.
- The migration `20270101120000_year_list_films.sql` ran on 1 January, before the server. The privacy policy names OMDb for this.
- On Android with the next quick update or build.

## Unreleased — The menu buttons lead to the top of a page (1 Jan 2027)

- **Today, Explore, People, Chats and You** show their page from the top when their button is tapped, whether the page was open already or not
  (`lib/useTopOnTab.ts`). Coming back from a film, a list or a chat leaves the page where it was.
- With the next web version and the next quick update or Android build.

## Unreleased — The Top 10 for film fans outside India (1 Jan 2027)

- **Outside India, 16 of the first 20 films come from the rest of the world** (12 before), and 4 from four Indian cinemas.
  "Show me 20 more" stays international until somebody chooses an Indian film; then it leans that way at once.
- **In India nothing changes,** nor for anyone whose phone shows a sign of India: its time zone, India as the region, or an Indian
  language (`lib/topTen/abroad.ts`). Only the phone's own settings are read; nothing is asked and nothing is sent.
- A friend's ten are always among the first twenty, wherever they come from. Games already begun stay as they are.
- With the next web version and the next quick update or Android build.

## Unreleased — Irandu Vaanam where people find it (31 Dec 2026)

- **Explore opens with Irandu Vaanam** until someone has answered it (`leadFilm` in `server/data/catalog2026.js`). It was there before, but in
  only about one mix of four. Each shuffle now brings the next three films of 2026, so five mixes show all 13; they used to be drawn anew.
- **The Top 10 list has it among the first twenty films.** It was listed as little known and came after four taps on "Show me 20 more".
- Explore everywhere once the server is updated; the Top 10 list with the next web version and the next Android build.

## Unreleased — The owner's own notification to everyone (31 Dec 2026)

- **"Send a notification" on the admin page:** a title and a message of the owner's, on the phones and browsers of members
  who allowed notifications. It shows how many people that is and who they are, goes to the owner's own phone first, and asks
  once more before it goes to everyone. Then it says whether Google accepted it, or why not.
- **The server insists on it:** only words that were tried within a day, only to the number of people that was confirmed, and
  never the same words twice. What was sent is kept with its counts, never with who got it. It has nothing to do with the
  daily reminder, which stays off until its own switch is set.
- **No new app needed:** every version that gets notifications shows it, and a tap opens TwoTickets.
- **Database:** `supabase/migrations/20261231140000_announcements.sql`, before or after the merge. Until it is applied, the
  page says that it isn't switched on yet.
- **Before the first one to everyone:** the privacy policy on ariyoo.app with its new line, and the purpose "Developer
  communications" in Play's Data safety form (`docs/store/google-play/data-safety.md`).

## Unreleased — Ready for many people at once, and a third look for the Top 10 picture (31 Dec 2026)

- **The server asks the database half as many questions** and gives the same answers (checked against the version before: 3,375 answers from
  135 made-up members, no difference). With 200 members using the app without a break, saving a swipe takes 0.04 s instead of 1 s;
  with 600, nothing failed. Numbers and how it works: `docs/supabase-function.md`, "Limits to watch". Tests: `server/tests/manyPeople.test.js`.
- **Nothing waits for ever:** a question the database doesn't answer ends after 20 seconds, and the app offers to try again.
- **Today's films before signing in** can be opened 600 times in 15 minutes from one address (120 before): mobile carriers put many people behind one.
- **Opening the app takes a third fewer calls to the server** (six instead of nine), so more people fit into the free plan's monthly calls: the
  launch status comes with the member and isn't asked for twice more, and there is no separate wake-up ping.
- **"Minimal", a third look for the Top 10 picture** (`components/topTen/TopTenMinimal.tsx`): cream paper, number 1 as big as it fits, the others
  small below it, and "Yes, in that order." In the web version at once, in the Android app with the next build.
- **The web version's first page says "Coming soon to Google Play and the App Store"** (`components/ComingToStores.web.tsx`; the phone apps never name a store).
- **On the smallest phones** (iPhone SE) that page no longer draws the posters as dots on top of the name, and nothing is cut off.
- **Trying today's films without an account:** a poster that flew out made the web page up to 562 points wider for a moment, so it could slip
  sideways. Found by tapping at random (1,800 taps by made-up members against a copy of the server; nothing else came up).
- **iPhone, opened from the Home Screen: the menu bar could stand 62 points too low, half off the screen.** iOS often leaves the clock's strip
  out of the page's height, so the app added it; but iOS can correct itself later without a word (while someone types), and the strip was then
  there twice. The app now takes the screen's own height (`lib/wholeScreen.web.ts`), which can't be added to anything.
- **The mark at the foot of every shared picture is sharp in the web version.** The picture library shrank it to 24 x 22 dots and enlarged it
  again (`lib/shareImage.web.ts`). The browser test compares its sharpness with the screen's, and no longer minds a picture that Safari draws
  a point higher; a squeezed one or a missing line fails as before.
- **"A new version is ready" takes the place of the heading on Today** while there are films to swipe, so the poster keeps its size.
- **A refused field is explained without the server's name for it:** "Invalid email address", not "email: Invalid email address".

## Unreleased — Films of 2026 on Explore, and two more in the Top 10 list (31 Dec 2026)

- **13 films of 2026 can be searched, rated and logged:** Baththa, Bethlehem Kudumba Unit, Irandu Vaanam, Dorothy, Makkal Kaavalan, DC,
  Mollywood Times, Many Many Happy Returns, Aakasamlo Oka Tara, Ramayana: Part 1, Dhurandhar: The Revenge, Bharathanatyam 2 Mohiniyattam
  and Main Vaapas Aaunga (`server/data/catalog2026.js`). The daily ten stays as it is.
- **Explore's picks keep three of their 15 places for them,** the first one and two further down, others on each shuffle
  (`NEW_PLACES` in `server/lib/films/starterPicks.js`), until someone has answered them all.
- **One film, one row:** a film Wikidata knows by another name is recognised by its IMDb number (`asStored`).
- **The Top 10 list** has Irandu Vaanam and Many Many Happy Returns; the other eleven were there.
- Explore and search everywhere once the server is updated; the two in the Top 10 list with the next web version and the next Android build.

## Unreleased — Two looks for the Top 10 picture, and "My month in films" (31 Dec 2026)

- **The Top 10 picture has two looks:** "Letter board", as before, and "Tickets", a stack of torn tickets with a big number 1 (`components/topTen/TopTenTickets.tsx`).
  Two buttons over the picture change it; the choice is kept with the list on the device. "Share the picture" now stays in sight at
  the bottom of the page, on small phones too.
- **"My month in films"** (`components/MonthInFilms.tsx`, `lib/monthFilms.ts`): one tall picture with the month's name, the days that had a film, how many films, and a
  film of the month. On You for this month (the last one, in a month's first week), and as "Share" beside every month of the diary. The film
  of the month is the one with the most stars, then an all-time favourite, then the newest liked one; "Another film of the month" changes
  it. A month with four films or fewer names them instead; a month without films has no picture. It counts what the diary
  shows, carries no name, photo or link to the member, and asks nothing new of the server.
- **A picture changed between two taps is never the old one.** Where a browser wants a second tap to share, a new name or look in between
  now makes a new picture (`about` in `lib/shareImage.web.ts`).
- **Shared pictures are straight in Safari.** The library draws from a hidden copy of the page, where the sheet slid in once more while
  Safari was measuring it: the daily ten, the film personality and the month came out squeezed. The sheet now stands still
  while its picture is made, and the browser test compares every shared picture with the screen.
- In the web version at once, in the Android app with the next build.

## Unreleased — The whole screen, and a bigger poster (31 Dec 2026)

- **iPhone, opened from the Home Screen:** the web version ended a clock's height above the bottom of the screen, because iOS
  tells it a height that is too small. The menu bar stood too high, posters were smaller and the last button of the finished Top 10 was
  cut off. The app now takes the whole screen, on every page. Settings shows what the phone reports under the version.
- **A bigger poster on Today:** "Undo", the swipe hint and "Finish later" share one line, and the poster gets the room of the other. "Finish
  later" no longer repeats how many films are left; the dots above say it. On iPhones the menu bar stands a little lower.
- In the web version at once, the bigger poster in the Android app with the next build.

## Unreleased — Your film personality as a picture (31 Dec 2026)

- **"Share as a picture" on You,** under the film personality: a tall picture for a status or a story, in the personality's own colours
  and with the edge of the film level, up to three traits and three favourites, and "What's yours?". It carries no name, no photo and no link to the
  member, and the taste card stays as public or private as it is. Where a picture can't be shared, the text goes out.
- In the web version at once, in the Android app with the next build.

## Unreleased — A check of everything: chats, photos, names, limits, and "new version" in the browser (30 Dec 2026)

- **The web version says when there is a new one,** like the app: "A new version is ready. Restart" on Today and on the
  welcome page, one tap. It looks at opening, after ten minutes away and once an hour. After half an
  hour away it still changes to the new version by itself on the way back, but no longer while something is half-written.
- **A long chat opens at its newest message.** In browsers it opened above it, and the last message stood half behind the
  box. Whoever has scrolled up to read stays there when a message arrives. The send button shows that it is sending.
- **The stamp line on Today** comes with the films or not at all, so the poster never jumps down under a finger. The film that
  earns a stamp says so at once, Undo takes it back, and the line is short enough to be read whole. A film without a year or
  popularity no longer counts as "before 1970" or as a hidden gem.
- **Profile photos** are made smaller on the phone (1,080 pixels a side) before they are sent: quicker, and a photo from a
  50-megapixel camera is no longer refused as too big. While it goes up, the photo says so. Initials show while someone's
  photo loads. The smaller photo needs the next Play build; the web version does the same without one.
- **Friend codes:** pasting the whole invitation into the box leaves only its code. Search, email and password boxes have a limit.
- **Small phones (320 wide) and long names:** a name in a chat no longer runs under the menu, names are not broken in the
  middle of a word, the stamp book has three in a row, "Today" keeps its distance from the buttons.
- **Buttons in browsers** can be hit a little beside them, as in the app: small ones were hard to hit with a thumb.
- **Quicker first opening of the web version:** 821 KB of code instead of 955. The icons of other makers, never shown, were in
  it, and their fonts were in the Android app as well.
- **A quicker server, for every version of the app:** saving an answer waits about 40% less for the database, the launch status at every start about
  45% less, and the profile less as well, because questions that don't need each other are asked side by side.
- **Server:** `/users/next-stamp` also names the stamps within two films. Older apps are unaffected.

## Unreleased — Film stamps, a level-up ticket and stamps others see (30 Dec 2026)

- **Film stamps:** bronze, silver and gold for what members have seen: each cinema (10, 25, 50 films, any language, English
  left out), Subtitles On (languages), directors (3, 5, 10), Time Traveller (decades), Pre-1970 Club, Genre Hopper, each genre,
  Hidden Gem Hunter and the daily streak (7, 30, 100). "Not seen" never counts, and each film counts once. You shows the three
  others see and the stamp closest to its next tier; the new stamp book lists them all, with how close each one is.
- **Pinned stamps:** members pin up to three for others; until they do, their best three show. They appear on the taste card,
  its preview and the compare page (with the ones you share), as name and tier only, never counts.
- **On Today:** a line above the films names the stamp a film or two away, where there is room, and a ticket marks a new
  level once per level on the phone. The quiet level line under the day's results stays.
- **Database:** pinning needs `supabase/migrations/20261231120000_pinned_stamps.sql` (on the live database since 31 December
  2026). Without it, everything else works, everyone's best three show, and pinning says it isn't ready yet. Stamps need the new app; the server part works with old ones.

## Unreleased — Truer film personalities, film levels, and a clear "ten a day" (30 Dec 2026)

- **Film personalities:** far more of them (pairs of genres, eras, kinds of film, more ways of watching), and a name is given
  only when the answers show it clearly. Tried on 1,500 made-up fans whose taste was known: a special name was true for about
  60% after ten films (8% before) and 74% after sixty (21% before). **Some members' personality will change its name.**
- **Film levels:** Regular (25 films seen and rated), Front Row (50), Film Buff (100), Cinephile (250), Living Archive (500).
  Each one adds something to the profile: favourite decade, rarest favourite, actor, director, and a silver, gold, platinum or
  rainbow card. You shows the way to the next one, and so does Today once the day is done. Others see the level, never how many films.
- **"I did four, then four again":** the four sign-up picks were lost when the app closed before the last button, or with "Start
  again", and nothing said that ten films follow. The picks now stay on the phone until they are saved, a tap changes just one of them, the
  button says "Save my four", and the first day says "10 films a day. Tomorrow brings 10 new ones."
  It stands above the very first film, where the later ones have their label ("Hidden gem"), so it takes no room from the poster.
- **A bigger poster on Today,** also when trying it without an account: the empty space around it is smaller. An iPhone in
  Safari (390 x 664) shows it 214 x 268 instead of 192 x 240, a tall phone over its full width. It keeps its size when an
  answer is given or taken back.
- No database change. The new names come from the server, so they reach every version of the app; levels need the new app.

## Unreleased — TwoTickets on the iPhone: Sign in with Apple, and a check on a simulated iPhone (25 and 29 Dec 2026)

- **Continue with Apple** on the welcome screen, above Google (the App Store requires it), and Connect in Settings. New
  members are asked by Apple only once, and their name is filled in. Deleting the account ends the sign-in with Apple too.
- **Needs, before the first iPhone build:** `supabase/migrations/20261225140000_apple_sign_in.sql` on the live database, and
  `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` as Supabase secrets. What the owner does, step by step:
  `docs/store/app-store/IPHONE_LAUNCH.md`. Android and the web are unchanged, and the server works without them.
- Google on the iPhone opens in Apple's secure sign-in sheet; Google's library is no longer in that app.
- **Typing on the iPhone:** the box being typed in comes into sight above the keyboard, and stays there while a text grows
  (`RoomScroll` in `mobile/components/ui/Keyboard.tsx`): under Report, half of it lay behind the keyboard. Also in Feedback,
  the profile and sign-up; a longer note in the diary ran behind it too. Android always did this by itself.
- **"Log a film" on the iPhone has a Close button.** Only a swipe down closed it, and nothing said so.
- **The iPhone's own settings** are in `mobile/scripts/iphone-config.cjs` and join only iPhone builds. In `app.json` they
  would have changed Android's fingerprint, and quick updates would have stopped reaching the Android versions people have.
- The App Store text and the notes for Apple's reviewers tell today's film-first story (`docs/store/app-store/`).
- **`TwoTickets iPhone check (simulator)`** builds the app on a Mac at GitHub and goes through it: both ways in, sign-up,
  today's films, every tab, chat, the diary, Settings, deleting the account, a small iPhone and large text. A second run makes the App Store pictures.

## Unreleased — Corrections to the ticket stub, vanish mode and the diary (29 Dec 2026)

- **Vanish mode in Explore** (`lib/vanish.ts`, `components/FilmExplorer.tsx`):
  - Undo stands where the film was. It stood above the whole list, out of sight for anyone further down.
  - Undo puts the film back in its place, not at the top, and back on the watchlist if the answer had taken it off.
  - Undo within the third of a second a film takes to fade lost the film; so did an answer the server refused that fast.
  - On a slow connection a film just answered could come back with the new ones, as if it had never been.
  - "Make it 5/5" tapped twice logged the film twice.
  - No fading for people who ask their phone for less motion.
- **A long diary** (a Letterboxd import can bring thousands of films): the server read at most 1,000 entries and said
  nothing about the rest; now it reads all of them. The screen draws only the rows near it. The Perfect 5/5 shelf asks for
  its own films instead of the whole diary each time You opens (`GET /movies/diary?only=perfect`).
- **Suggestions for your top four** start with the films you gave the most stars in your diary (they were left out), and
  never offer a film that is already in the other list.
- **The ticket stub on small phones:** "done" and "Didn't like" are no longer cut off, and its notches sit on the tear line.
- The browser test has a new flow for all of this (`runExplore` in `mobile/scripts/web-smoke.mjs`).

## Unreleased — A ticket stub for Today, vanish mode in Explore, and a diary that shows your ratings (29 Dec 2026)

- **Today is calmer** (`components/DailyResultsCard.tsx`): the day is a ticket stub with three numbers (Liked, Didn’t
  like, Not seen; So-so only when given), posters of up to three films you liked, and when the next films come.
  "Today's verdicts are in" and the list of ten fold away under "See how everyone voted". Share stays below.
- **Vanish mode in Explore** (`components/FilmExplorer.tsx`, `lib/vanish.ts`), on by default with a switch next to
  Shuffle: a pick you rate slides away, the films below move up and a new one joins at the bottom. A line above the
  list offers Undo, and "Make it 5/5" after Liked it. Search results stay put. (Corrected the same day, see above.)
- **The film diary shows films you rated** in Today or Explore (liked, so-so, didn't like) on the day you rated them,
  with "Add stars or a note" (`GET /movies/diary` now also sends `rated`; no database change). A film with a diary
  entry shows once, as the entry.
- **Perfect 5/5 on You** (`components/PerfectShelf.tsx`): every film you gave five stars in your diary, under your top
  four. "Make it 5/5" logs the film today with five stars.
- **Review in Explore**: a button next to each film's bookmark opens Log a film for it (stars, day, note).
- **Choosing your top four shows films before you type** (`components/FilmPicksPicker.tsx`, `lib/pickSuggestions.ts`):
  first the films you rated that way, then well-known ones. It used to show an empty page until you searched.
- Phones get these with the next build or quick update; the website with its next update.

## Unreleased — Web version on a par with Android (29 Dec 2026)

- **Notifications in the web version,** also when it is closed: new matches, messages, friend requests and today's films.
  In Android's and computers' browsers, and on an iPhone once TwoTickets is on the Home Screen (iOS 16.4 or later). Today
  offers them after the films, Settings switches them on and off. They never show what a message says. Nothing to set up:
  the signing key comes from `JWT_SECRET` (`server/services/webPushService.js`, `mobile/lib/webPush.web.ts`,
  `mobile/public/sw.js`).
- **The Home Screen icon shows how many new things wait,** where the phone can (iPhone, Android, computers).
- **Pull a list down to refresh it,** as in the Android app. Home Screen apps have no reload button
  (`mobile/components/ui/PullToRefresh.web.tsx`).
- **Questions look like the app.** Browsers' grey boxes said only OK and Cancel and asked about one thing at a time, so a
  chat's Report and Block came one after the other (`mobile/lib/webDialog.ts`).
- A short buzz on likes and matches in Android's browsers. An iPhone's browser has none.
- Server: `GET /notifications/web-key`, `POST /notifications/unregister`, and `POST /notifications/register` takes a
  browser's address too. Only addresses of the browsers' own push services are taken.

## Unreleased — "A new version is ready. Restart" (28 Dec 2026)

In the next Play build (17):

- **Nobody has to close the app for a quick update any more.** Once one has arrived, Today and the welcome page say so, and
  one tap restarts into it, signed in and on Today (`mobile/components/NewVersionLine.tsx`). The app never restarts by
  itself, and a rating that is still being saved goes first.
- An app left open for days looks for an update when it comes back to the front, at most once an hour
  (`mobile/lib/newVersion.ts`).
- **The app can no longer come back as an empty page** after text and display size were changed almost at the same moment.
  Android then closed a window that had not started yet; it was started all the same, unseen, and took every page change from
  the one on the screen. Now only the newest window runs the app (`mobile/lib/newestWindow.tsx`, `mobile/entry.js`).
- App version 1.6.10, so that feedback and error reports from Play build 17 can be told from build 16.

## Unreleased — Final audit (26 Dec 2026)

Server (reaches every version of the app as soon as it is deployed):

- **The same person's friend request rings a phone once a day again.** On Supabase each short-lived worker had its own
  memory of it, so asking, taking back and asking again could ring every time (`server/services/friendsService.js`).
- **A refused sign-in takes as long for an email nobody uses as for a wrong password** (`server/routes/auth.js`), so the
  time doesn't tell who has an account.
- **Admin page:** an id that doesn't exist answers "not found" instead of a server error (`server/routes/admin.js`).
- **An answer to a shared challenge no longer keeps the id of an account that was deleted, suspended or signed out**
  everywhere in the last hour (`server/routes/public.js`).
- **A like only counts for someone your deck could show you** (dating, 18 or over with a known age, each open to the
  other, same area, not blocked), and "likes you" shows the same people (`server/datingService.js`).
- **An account has one Google account.** Connecting a second one is refused; it used to replace the first, so whoever
  held an open session could take the account over (`server/routes/auth.js`).
- **The Verified badge belongs to the photo it was given for.** A new photo goes back to "pending"; a photo taken down
  by a moderator ends it (`server/services/profileService.js`).
- **A chat can't stay locked after both said hello,** also when the step that notes it was lost.
- **Reports about somebody under 18 come first,** however many are waiting (`server/services/moderationService.js`).
- **A taste card made private is gone at once.** Browsers used to keep it for five minutes.
- **Someone you blocked, or who blocked you, no longer shows among the answers to your challenges,** and a busy link no
  longer pushes the answers to an older link off the list (`server/services/challengeService.js`).
- **A Letterboxd file can't add films you haven't watched yet:** diary days in the future are left out, as when you log a
  film by hand (`server/services/letterboxdImportService.js`).
- An invite code counts once and from active members only; ending a friendship is one step; a deleted account keeps no
  badge or inviter; suspended members no longer count towards opening dating (with
  `supabase/migrations/20261226190000_launch_counts_active_members.sql`, applied on 27 December); a password reset also
  ends notifications on the phones it signs out.

App (needs a new Play build, or an update over the air) and web version:

- **The app gets through again when its connection has died without a word,** as after a tunnel or in a lift. Android kept
  sending into the dead connection, for a quarter of an hour and longer (`mobile/lib/secondLine.ts`). An answer
  that stops halfway is given up after 70 seconds; it used to be waited for without end (`mobile/lib/api.ts`).
- **Signing out waits 8 seconds at most for the server.** On a weak connection the button could stay busy for minutes.
- **The film search opens with its keyboard, and above it.** On Android 10 and older, "Cancel" and the lower half of the
  films stayed behind a keyboard that was already up, because those versions don't tell a new window about it. The page's
  keyboard now closes first (`onceKeyboardIsGone` in `mobile/components/ui/Keyboard.tsx`). And on every Android the cursor
  stood in the box without a keyboard until you tapped it; only Android 8 still wants that tap.
- **A sign-out can't be undone by an answer that comes late.** A token renewal under way when you signed out, or signed
  in with another account, used to write the old session back, or end the new one (`mobile/lib/api.ts`).
- **A saved sign-in the phone can't read shows the welcome screen**, not "Can't reach TwoTickets" at every start
  (`mobile/lib/session.ts`).
- **A broken link opens the first screen instead of an error** (`mobile/lib/safeLink.ts`).
- **Two quick answers to the same film in Explore are saved in the order you gave them** (`mobile/lib/inOrder.ts`).
- **The new day's films come after a missed connection.** When the phone had no connection at 00:00 UTC (5:30 a.m. in
  India), the day before stayed until the app was closed. Now it looks again every half minute and says so, with Retry
  (`mobile/lib/todayRollover.ts`).
- **Signing out without a connection also ends notifications.** The server is told when the app opens next
  (`mobile/lib/leftSession.ts`); a phone signed out while it was being registered is taken off again.
- **When the server ends a sign-in, everything of the account leaves the phone,** as it does on sign-out
  (`mobile/lib/accountOnPhone.ts`). The copy of a Letterboxd export goes once it has been read.
- **The name under the logo is whole while the app starts.** Android 12 and newer shows the start picture through a round
  window, and the first and last letter of "twotickets" were cut in half (`mobile/app.json`, needs a new build).
- A match with too little to go on is "A film match" on the shared card, not 0%; a file that unpacks to more than 50 MB
  is refused.

Documents:

- **The privacy policy names four things we keep that it didn't:** who you'd like to meet and the ages you look for, your
  film diary and watchlist, film friends and invites, and feedback. The Play answers list "Sexual orientation" and
  "In-app search history" (`docs/store/google-play/data-safety.md`).

## Unreleased — One Google button to sign in (26 Dec 2026)

Server (reaches every version of the app as soon as it is deployed):

- **Google opens an older account with the same email.** It answered "An account with this email already exists. Log in
  with its password", and the app opened a password form, which nobody who had always used Google could get past. When
  the email was never confirmed and Google runs the mailbox (Gmail, or a company's Google Workspace), the account now
  goes to whoever owns that email. Someone else may have made it with their address, so its old password, open sessions
  and phones stop working first.
- An account whose email is confirmed keeps its password; the reviewers' account is now made with a confirmed email.

App (needs a new Play build) and web version:

- **One "Continue with Google" on the welcome screen, for new and returning people alike.** "Let's go!", "Log in", the
  page with the film back-and-forth and "I already have an account" are gone.
- **New people choose their Google account once.** Then one screen asks their name (filled in), age and the Terms.
- **The welcome screen is the only sign-in page.** "Trouble signing in?" opens a small panel on it, with our address and
  "Tester login" for Play's reviewers; nothing else opens the password form. `/login` leads to the welcome screen.
- **"What do you watch?"** New people choose languages and genres (or All, which is on from the start) and pick their top
  four from a top 10 of those, ten more at a time (`mobile/lib/filmTaste.ts`, `tastePicks` in
  `server/lib/films/starterPicks.js`). Chosen languages take turns in the list, so each one is in it.

## Unreleased — A chat opened twice stays live (25 Dec 2026)

- **Tapping a message notification while that chat was open put a second copy of the chat on top.** Closing one copy
  switched off live messages in the other, where new ones then took up to 20 seconds. The tap now stays on the open chat
  (`app/_layout.tsx`), and copies of a chat share one live connection until the last of them closes (`lib/realtime.ts`).
- **Coming back to the app loads new messages in the open chat at once** (`app/chat/[userId].tsx`), not at the next check.
  In builds up to 16; the next build has both.

## Unreleased — Two website repairs found by Amal (26 Dec 2026)

- **"Who you'd like to meet" no longer starts with choices already made.** Someone who signed up with Google has no
  gender yet, and the server filled "Show me" with all three groups as a stand-in, which the screen showed as chosen.
  Until a member has said who they are, the screen now starts with nothing chosen (`components/MeetPreferences.tsx`),
  and new accounts store only what the member picked (`server/routes/auth.js`); the deck still uses the default for
  their gender when nothing was picked.
- **No more "Tap to reload" button on the website** (`public/register-sw.js`). It popped up over Explore while people
  were rating films, as soon as a new version took over. The new version is still used the next time the app opens,
  and an app left open reloads by itself when someone comes back after half an hour away.

## Unreleased — Finding films (25 Dec 2026)

Server (Supabase and Render; reaches every version of the app and the web version as soon as it is deployed):

- **Stored films show at once.** A search with fewer than three stored matches waited for Wikidata, up to six seconds,
  even when the film was there. Now it answers from memory and looks further in the background.
- **Other spellings find the film:** "thugs of hindustan", "munnabhai", "munna bhai mbbs", "sholey", "bahubali", "kgf 2".
- **1,842 popular Indian films added** (Hindi, Malayalam, Tamil, Telugu, Kannada), among them Thugs of Hindostan. The
  server on Render adds them to the database the first time it starts with this version; no migration. Posters follow
  over the next days, while Render is awake, as Wikidata gives each film's IMDb id. They never join the daily ten.
- **Half-typed words are no longer sent to Wikidata.** Five of them used up a member's lookups for the minute, so the
  finished title was never looked up; and one slow answer stopped every lookup for a minute, now five seconds.
- Adding films to the catalog no longer writes over stored ones (IMDb ids filled in by hand would have been lost).

App (needs a new Play build) and web version:

- **Explore never shows its own picks under "Results"** while a search is on its way, and all film search boxes say
  "Looking for more films…" and show what was found without typing again (`mobile/lib/filmSearch.ts`).

## Unreleased — Quick updates and shrunk code (25 Dec 2026)

In the next Play build (17):

- **Most changes no longer need a Play build.** From that build on, the app picks up new screens, wording and fixes from
  Expo by itself (EAS Update). An update only reaches builds with the same phone code, and one that crashes at start is
  dropped at the next. How, and what still needs a build: `docs/production/QUICK_UPDATES.md`. Settings, feedback and error reports say
  which update a phone runs.
- **Play builds are shrunk (R8)** and carry the mapping file, so Play Console can read their crashes and its notice about a
  missing deobfuscation file stops.
- The privacy policy and the Data safety answers cover Expo's update checks.

## Unreleased — A tapped message opens its chat every time (25 Dec 2026)

- **Tapping a notification could open Today instead of the chat** when the app wasn't running: the start page sends the
  member on to Today, and replaced a chat that was opened within the same few hundredths of a second. Now the chat waits
  until the start page is done (`app/_layout.tsx`). In a browser with both at once: 33 of 41 before, 82 of 82 after.
  In builds up to 16; the next build has it.

## Unreleased — The app no longer closes while it opens on virtual phones (25 Dec 2026)

- **Android's memory checker is off** (`mobile/plugins/memory-checker.cjs`). Since Android 14 it runs in about 1 of 100
  starts of every app. On Intel processors (virtual phones, some Chromebooks) it could read past the end of the
  JavaScript engine's stack and close the app. ARM phones don't have this fault, so build 16, made before this change, is fine for them.
- **The phone check says why an app closed**, also when the crash is below the app's own code, and `only: reopens` opens
  the app again and again after Android closed it.

## Unreleased — The web version runs on Supabase (25 Dec 2026)

- **ariyoo.app/twotickets uses the Supabase function** instead of Render's free server, so nobody waits up to a minute for
  it to wake. The next Android build does too; installed ones keep using Render, on the same database.
- **The admin page is at https://ariyoo.app/twotickets-admin/** (`npm run build:admin`, copied into `ariyoo-clone`). It
  no longer stores the admin key in the browser: type it, or let the phone's password manager fill it in.
- **Every call asks for Mumbai** (`x-region`, `mobile/lib/api.ts`), where the database is, wherever the member is.
- Browsers remember for two hours that ariyoo.app may call the server, instead of asking before nearly every call.
- The keep-alive check and the scheduled jobs call Supabase. The jobs need `CRON_SECRET` there and the same value as
  `TWOTICKETS_CRON_SECRET` on GitHub; `TWOTICKETS_API_URL` is no longer used.
- Privacy policy: Supabase runs the server too, Render only for older versions of the app.

## Unreleased — The API can also run on Supabase (25 Dec 2026)

- **The same API can run as a Supabase Edge Function** (`api`), in Mumbai beside the database, and wake in about half a
  second instead of up to a minute on Render's free server. A test copy is live. Nothing changes for anyone until an
  app build points at it: Render keeps running on the same database. Setting it up, switching the app and going back:
  `docs/supabase-function.md`.
  The function is the same code, bundled into one file (`npm run build:function`) and deployed by the workflow
  **API on Supabase** once the repository has a `SUPABASE_ACCESS_TOKEN`.
- **Sign-in limits that every copy of the API shares.** On Supabase, where workers are short-lived, the sign-in,
  friend-code and referral limits are counted in the database (migration `20261225120000_rate_limits.sql`; only keyed
  hashes, never an email or an address). On Render they stay in memory, as before.
- **Chat signals go to Realtime over HTTP**, one request each, instead of a connection opened, joined and closed for every
  message (Render too). Push notifications, chat signals and the last-seen time are finished before a Supabase worker stops.
- **Film data is imported instead of read from disk**, so the function, which has no files, has it too.
- **Found by trying it on Supabase, and fixed:** requests hung because its runtime has no `Buffer` or `setImmediate`
  (`server/lib/nodeGlobals.js`), people who came through the same Supabase machine shared one sign-in limit
  (`visitorFromGateway` in `server/lib/visitorAddress.js`), and a photo over the size limit got no answer at all
  (`server/middleware/answerAfterUpload.js`).
- **Google sign-in needs no key on Supabase:** the app's Google client ID is public, so the function has it built in.
- Server only, no app change. Tested with `npm test`, all of it bundled like the function on Supabase's version of Deno
  (2.1.4), and on the live copy: health, sign-in limits (blocked after 40 tries, faked addresses don't help), and speed.

## Unreleased — People opens with Meet people (24 Dec 2026)

- **Meet people is the first card on the People tab**, and the only coral one. It was the last card, a small "coming soon".
  Before it opens: what it is, **Count me in** and **See how it works** (with an example card). Once it opens, the same card
  shows the next person and why you match. The page is the same before and after (`components/MeetPeopleCard.tsx`,
  `lib/meetState.ts`).
- **Count me in** is the switch that was only in Settings. Whoever hasn't said who they are is asked first
  (`app/meet-setup.tsx`; Settings uses the same form, `components/MeetPreferences.tsx`). Meet people opens by itself once
  enough men and women are counted in.
- **The deck has a screen of its own** (`app/meet.tsx`), so it no longer takes the place of film friends and challenges once
  Meet people opens. Undo, preferences, report and the match screen moved with it.
- **My top 10 of 2026 opens from People**, second on the tab. Once a list is finished, the card shows its number 1. In the
  phone app the game now lasts while the app is open (`lib/topTen/keep.ts`).
- Screens only: no server or database change. Tested on both browser engines (`runMeet` in `scripts/web-smoke.mjs`).

## Unreleased — Meet people, checked line by line (24 Dec 2026)

- **Joining goes on when the server is away for a moment.** The app gave up at once: "TwoTickets isn't answering right
  now". Render's free server sleeps when nobody uses it, and Render turns some visitors away meanwhile, so people met this
  when they joined. The move to Supabase ends the sleeping; for every other pause the app now says "This is taking longer
  than usual", asks after the server for up to a minute, and goes on with what was tapped. A message is only sent again
  if it can't have arrived the first time (`mobile/lib/api.ts`). The web version gets this with the merge, the Android app
  with a new Play build.
- **What Supabase says in the server's place stays out of the app.** Its own failures come as JSON, like our server's
  answers, so the phone app would have shown "Function failed to start (please check logs)" to members, and a 401 of
  Supabase's own would have signed everyone out. The app knows them now by their header, their status and, where a browser
  hides the header, by what they say (`ourAnswer` in `mobile/lib/api.ts`).
- **The health check no longer reports a missing database step when the database is only slow.** Right after a deployment it
  said `migration_pending`: the deploy workflow asked from the United States, where three reads took longer than the three
  seconds they get. It says `down` then, and the workflow asks from Mumbai, as the app does (`server/health.js`).
- **The email about a new report leaves for certain, and opens the right page.** On Supabase a worker may stop once it has
  answered, and this email was not among the work it waits for. Its link still led to the admin page on Render, which
  sleeps; it opens https://ariyoo.app/twotickets-admin/ now (`server/safetyService.js`, `ADMIN_PAGE_URL`).
- **The start page no longer blames a quiet server.** After 15 seconds it said that opening can take a minute "when TwoTickets
  has been quiet for a while". Nothing sleeps any more: only a slow connection can take that long (`mobile/public/index.html`).
- **An open app asks for the launch status every five minutes**, not every minute: every question counts towards Supabase's
  monthly allowance. Coming back to the app asks at once, as before (`mobile/lib/platform.tsx`).
- **A Meet people card needs a quarter of the data and half the work.** To choose one card the server read about 3 MB from the
  database, because each of 12,000 answers brought its whole film along, and took 0.23 s of processor time, of which a
  Supabase worker has 2 s in all. Films are read once now and shared (`server/services/filmCatalogueService.js`), also by
  charts, collections, film friends and comparisons. The same people come up in the same order: compared for ten members
  with 300 cards each.
- **Every fifth card really is a surprise.** The rule was there, but it counted from the first card of each answer, and the
  apps ask for one card at a time, so the fifth never came. It counts over all the cards someone has answered now, and an
  undone answer brings the same card back (`server/lib/deckRanking.js`).
- **"Nobody sees you until Meet people opens" is only said when it is true.** The People tab waited for a second request to
  learn whether it is open, and said "coming soon" and "nobody sees you" until then, or for up to a minute when that
  request failed. The answer already comes with the member at every start and sign-in, and that one is used now
  (`mobile/lib/platform.tsx`). A deck opened by a link no longer waits for it either.
- **Someone who has just left makes way for the next person.** Liking or passing on somebody who paused, left or changed
  who they'd like to meet while their card was up said so in red and kept the card, so the deck stood still
  (`mobile/app/meet.tsx`).
- **Once it is open, "Count me in" says that people can see you from then on**, next to the button and where you say who you
  are.
- **Film friends' apps no longer receive each other's age and gender.** No screen ever showed them; they are given for Meet
  people, where the app says "nothing here is shown to anyone until it opens" (`server/services/friendsService.js`).
- **Logging out takes the Top 10 list off the device**, like the imported film list, so the next person there doesn't see
  whose number 1 it was (`mobile/lib/auth.tsx`).
- The launch status sent to the app and to visitors says whether Meet people is open, and nothing else. How many men and
  women want to meet people is on `/admin` (`publicStatus` in `server/platformService.js`, `server/tests/launchNumbers.test.js`).
- App version 1.6.9, so that feedback and error reports from Play build 16 can be told from build 15.
- **Screen readers and small text**, found with an accessibility checker on 36 screens, the open Meet people ones included:
  the tabs are announced as a group ("Today, tab, 1 of 4"), the sign-up's progress bar has a name, and three small texts
  that were a little too faint are clear enough now (film chips, the Top 10 board's numbers, the tickets' small print).
- **Large text.** Android lets people make all text up to twice as large. The tickets, film posters and pictures to share
  don't grow with it, but their words did: from 1.3 times on, the "My top 10" picture lost the ends of titles, its "10" and
  the address at the bottom. They keep their size now (`mobile/components/ui/DrawnText.tsx`). A button's words get a second
  line instead of being cut off ("Continue with Go…"). Tab names, dates in the diary and numbers in narrow columns stop
  growing before they break ("22" stood there as "2" over "2"), and hints in one-line boxes can be read to their end.
- **The clock stays readable.** On phones, pages without a title bar (People, You, Explore, Chats, the Top 10 game, shared
  links) scrolled up behind the clock and battery, and the words ran into each other. That strip keeps the page's own colour
  now (`mobile/components/ui/ClockStrip.tsx`).
- **A Top 10 list survives Android closing the app.** In the phone app it lasted only while the app was open, so a finished
  list, or one with a few taps to go, was gone a while later. It is kept in a small file of the app's own now, until
  logging out (`mobile/lib/topTen/box.ts`).
- **Lines keep their last word on Android 15 and newer.** React Native makes a line's box as wide as its letters' official
  widths; since Android 15 a text view also counts ink that leans over the edge, as handwriting does. "the year in films,
  yours" on the People tab needed 9 pixels more than it got, and "yours" moved to a second line that nobody sees. The app
  keeps the way of Android 14 now, for all its text, as React Native's coming versions do (`mobile/plugins/text-widths.cjs`).
  It is part of the Android app itself, so it needs a new Play build.
- **What you tap opens, also when Android had closed the app.** Android closes apps in the background to free memory; a phone
  with little of it does so even while Google's page is in front. Opened again, the app only heard of what had opened it the
  last time. So an old link's page came up once more, and Google's answer from the browser was lost, and with it the
  sign-in (with quick updates, #74, a tapped notification too). The old one is dropped now and the new one arrives
  (`mobile/plugins/fresh-start.cjs`). Part of the Android app itself, so it needs a new Play build.
- **A quick swipe counts, also on a busy phone.** Such a phone tells the app of a short flick in one piece, and a card counted
  the finger's way only from the moment it took over: the flick came to nothing and the card jumped back. Today's films and
  Meet people count from where the finger came down now (`mobile/lib/cardDrag.ts`). Found by the phone check on Android 14,
  with a swipe right after Undo.
- **The poster keeps its size when Undo comes and goes.** On a short screen it takes the room that is left, and Undo was
  taller than the hint in its place: the poster shrank with an answer and grew again twelve seconds later. Found by the
  browser check with Safari's engine.
- **The terms say that India's law applies**, in the same words as Wayfare's (`docs/legal/TERMS_OF_SERVICE.md`, and its copy
  on ariyoo.app).
- **A shared link shows TwoTickets' banner in chats**, large, not the small icon (`mobile/public/icons/link.png`, drawn by
  `scripts/generate-brand-assets.mjs` from the Google Play banner). The Top 10 game keeps its own picture.
- Comparing with a friend: "2 picks in common" stands in the middle like the rest around it, and one film on both watchlists
  reads "Turn it into a movie night" (`mobile/app/compare/[userId].tsx`).
- Tested in the browser with stand-in answers (`runMeet` in `mobile/scripts/web-smoke.mjs`) and against the real server code
  with made-up members: pausing, changing one's mind and deleting the account while the card is up, a match, undo and a
  report.

## Unreleased — The review page, and small faults found by using everything once (24 Dec 2026)

The whole app was used once from sign-up to account deletion, the real web version against the real server code and
database scripts on a test machine, with made-up members.

- **A photo is enough to meet people, as the app says.** Dates also needed a country (or a bio with it), and sign-up stopped
  asking for a country in December: someone new would have added their photo, been told to add a photo again, and stayed
  out of everyone's deck. Fixed on the server, so it holds for every version of the app
  (`server/services/auditService.js`).
- **A message with half an emoji in it can be sent.** Some keyboards' delete key leaves half an emoji behind. The database
  refuses such a text, so the message could never go out ("Could not send message"), and the same held for a bio, a diary
  note, a report or feedback. The half that says nothing is now taken out on the way in, on the server
  (`server/lib/storableText.js`). Found by sending every address nonsense, some 4,600 calls: none ends in a server error now.
- **`/admin` shows what is needed to answer a report.** Who it is about (photo, name, age, country, bio, prompts), the
  report's whole text, how many people reported them before, and the chat between the two when you press "Show their
  chat" (each look is logged). Child safety comes first, then the longest waiting. A report marked as being looked at
  stays on the page until it is closed. A suspension can be lifted and a photo deleted there, file included
  (`src/components/ReviewPanel.jsx`, `server/services/moderationService.js`, tested in `server/tests/moderation.test.js`).
- **Requests for the "Verified" badge are on `/admin` too**, with Verify and Not now.
- The page fits a phone, and what a button did is said where you are on the page.
- **The privacy policy says it:** when someone reports a member, we look at that member's profile and at the chat
  between the two of them.
- **"Watch next" and "loved these" know your picks and diary.** They could suggest a film you had picked as a favourite,
  found so-so, or given stars in your diary. "Hasn't seen it" is said only of someone who said so
  (`server/lib/compareHighlights.js`).
- **"Not your thing" in your taste numbers** is only what you disliked more often than you liked, at least twice, and
  never a genre that also stands under "Genres you love" (`server/lib/tasteNumbers.js`).
- **Screens:** four picks stay inside their card on phones; switches are in our colours in the web version; the "Also
  block" box shows a tick; "Thanks for reporting" is no longer red and stands where it is seen; nothing says "0 films
  rated alike"; search hints fit their box; screen readers hear which film a "Log" button is for.

## Unreleased — Around the new sign-in (24 Dec 2026)

- **Google sign-in in the Android app works the first time on every phone.** The app opens Google in the phone's browser,
  and the page Google returns to hands the answer back to the app. A browser that had opened the web version before 1.6.8
  still had that page's old script saved, which doesn't know the app: it said "Done. You can close this window" and the
  sign-in was lost (the second try worked). The script's address now changes with its content, so an older copy is never
  used (`public/google-callback.html`, `scripts/build-web.mjs`; seen with the two web builds before, and tested in
  `tests/offlineHelper.test.cjs` and `runUpdate` in `scripts/web-smoke.mjs`). **Only the web version has to go live for
  this**, not a new app.
- **Back on Google's page keeps the sign-up answers** in the web version, also when the browser had let go of the page.
- **Screen readers hear what is ticked, chosen and open** in the web version (the "I'm 18+" box, the answers, the tabs).
  `accessibilityState` says nothing there; `aria-checked` and the like work in the phone app too
  (`tests/screenReader.test.cjs`).
- **A shared challenge result carries the challenge's link** ("Take the challenge" had none).
- **The health check reads the database once instead of three times.** The host asks every few seconds while the server is
  awake; the newest migrations are looked for until they are there and then not again (`server/health.js`).
- **A friend request rings the same phone once a day.** Turned down or taken back, it could be sent again at once and rang
  every time (`server/services/friendsService.js`).
- **Top 10 game on a computer: the films lie two in a row**, as on a phone (`components/topTen/ChooseFilms.tsx`).

## Unreleased — My top 10 of 2026

- **A year-end game at ariyoo.app/twotickets/top10**, for anyone, with no account and no server. First, twenty films in no
  order: tap the ones that could make your ten, see twenty more, or add one we missed. Then two at a time, tap the one you
  liked more, and films come back until the ten are in order: about 22 taps for ten films. An answer that earlier ones
  settle is never asked for (`lib/topTen/game.ts`).
- **152 films released in 2026**, from Hollywood to Malayalam to festival films, in `lib/topTen/films2026.ts`. The app's own
  catalogue ends in 2025. Films are drawn as paper tickets, without posters, so nothing on the shared card belongs to a studio.
- **A letter-board card to share**, and a link that asks a friend to make theirs before both lists are compared. The link
  carries the ten films and a first name; nothing is stored.
- Needs no database change and no server deploy.

## Unreleased — Sign-in and rating, from testers (23 Dec 2026)

App 1.6.8 (needs a new Play build) and web version:

- **Google sign-in can't lock anyone out.** Testers from Play got "Google sign-in isn't set up for this version of the
  app yet": Google answers that (code 10) when the key Play signs the app with isn't registered in Google Cloud. Now the
  app goes on to Google in the phone's browser by itself and comes back signed in, whatever Google's own window says
  (`lib/googleBrowser.ts`, `app/+native-intent.tsx`). The link that brings the answer back is useless to any other app:
  our server also wants a secret that never leaves this one (`nonceMatches` in `services/googleAuthService.js`).
  Registering the right key still matters: it gives the quicker way, Google's own list of accounts.
- **"Open the web version" is gone** from log-in and sign-up; nobody needs it to get in any more.
- **Web version on phones: Google's page fills the screen.** It opened in a pop-up, and on a tester's phone
  Chrome showed that at computer size, the accounts a tiny box in the middle (not seen in Chrome on our Android 14 and
  16 test phones, where the pop-up and the page look alike). The page itself now goes to Google and back,
  with the sign-up's answers, as it already did from the Home Screen (`lib/googleAuth.web.ts`).
- **Rating a film is explained once.** The four answers were on the poster, on four buttons and in a line of arrows, in
  different words. Now each button carries its word (Didn’t like, Not seen, So-so, Liked it), the same words are used
  in lists, results and challenges, nothing covers the poster, and the film's name is on the ticket under it. Swiping
  works as before. "Finish later" no longer hides behind the tab bar on phones with a bar at the bottom.
- **A friend code asks instead of adding.** Whoever had your code became your film friend at once and could see your
  profile and match, and the address of a public taste card carries that code. Now they send a request: Today, People and
  Film friends show it, and you accept, say not now, report or block. Two people who enter each other's code are friends
  without another step. Friends made before stay friends; no database change (`server/services/friendsService.js`).
- **Your age** in sign-up is the same line as your name. In the browser its box was far too wide, so the number sat well
  to the right.

## Unreleased — Launch audit (23 Dec 2026)

App 1.6.7 (needs a new Play build; build 13 is 1.6.6 and doesn't have these):

- **The keyboard no longer covers what you're typing or the button below it.** Android draws apps edge to edge now
  and no longer makes the screen shorter for the keyboard, so sign-up's Continue, the chat box, Edit profile's Save
  and the report, feedback and film search pop-ups sat behind it. `components/ui/Keyboard.tsx` handles it in one
  place, `tests/keyboard.test.cjs` checks that every screen with a text box uses it, and a new workflow types on
  each of them on Android emulators (`twotickets-device-check.yml`, `mobile/e2e/`).
- **The chat menu has a Cancel again.** Android shows three choices at most, so the fourth pushed Cancel off and left
  only Report and Block. The taste match opens from the name at the top.
- **Film friends can be reported and blocked** from the taste comparison, not only matches from the chat.
- **Shared links** say when they couldn't load (with Try again) instead of blaming the link.
- **Double taps** no longer send a report, feedback, a like back or a friend code twice, or delete an account twice.
- **Ages in Settings** stay between 18 and 100. Taking the country off a profile works.
- **On computers and tablets** the web version stays a phone-sized column with nothing cut off or oversized.
- **A wrong link** (mistyped, or cut short in a message) says "We couldn’t find that page" and opens the app from
  there. On the web it used to stay on the launch picture for good; on phones it showed Expo's page for developers.
- **A Home button on the web** when a screen is reloaded or opened from a link: there was no way back from it.
- **When Google's window closes without signing you in**, log-in and sign-up say so and link to the web version, where
  Google signs in through its own page. Some phones close it even after an account was picked, and the app stayed
  silent, although Google is the only way to join. Every other Google failure offers the web version too, except a
  missing connection, which now says so (`lib/googleAuth.ts`, `tests/googleAuth.test.cjs`).
- **When the server is asleep or restarting** the app says it isn't answering, instead of "Request failed".
- **A notification opens its page once.** Android hands the notification that opened the app over again when it reopens
  the app after closing it to free memory, so an old chat could open by itself; now the app starts on Today.
- **Small phones and large text:** "Today" no longer breaks in two, Explore's search hint stays inside its box, and the
  tiles, buttons and chat menu keep off the edges.

Web version (on ariyoo.app, no Play build needed):

- **Sharing your daily ten (or a match) sends the picture.** Browsers got the picture's raw address, a long line of
  letters, and closing the share sheet opened a second one with the text. The card now goes out as a picture, and
  closing the sheet is the end of it (`lib/shareImage.web.ts`, `tests/shareImage.test.cjs`, `runShare` in
  `scripts/web-smoke.mjs`).
- **A profile photo chosen in the browser is accepted.** The browser handed over the photo as the phone took it
  (several megabytes, with the place it was taken written inside), and the server refused anything over 2.5 MB. It is
  now drawn again as a small upright square, without the place (`lib/profilePhoto.web.ts`). The photo and Letterboxd
  file buttons also work again after their chooser was closed without a choice in browsers that don't say so
  (`lib/fileChooser.ts`, `runFiles` in `scripts/web-smoke.mjs`).
- **People who come from Instagram, Facebook and similar apps can join.** Those apps open links in a browser of their
  own, where Google signs nobody in, and Google is the only way to join. Sign-up and log-in now say so before anything
  is typed and lead out to the phone's own browser with the same page or the link they came for; the link can also be
  copied (`components/OpenInBrowser.tsx`, `lib/inAppBrowser.ts`, `tests/inAppBrowser.test.cjs`).
- **Google's window can't lose a sign-in by looking closed.** A site can cut its window off from the page that opened
  it; it then looked closed while someone was still choosing an account, and the answer went nowhere
  (`lib/googleAuth.web.ts`, `runGoogleWindow` in `scripts/web-smoke.mjs`).
- **Copying a link** also works in those browsers and wherever else the newer way of copying is refused.
- **Updates reach everyone who already has it.** The offline helper keeps the version before for pages still open on it,
  but looked in that one first. So everyone who came back stayed one version behind, and "Tap to reload" opened the old
  version again (`public/sw.js`, `tests/offlineHelper.test.cjs`, `runUpdate` in `scripts/web-smoke.mjs`).
- **When its code doesn't arrive** (a weak connection, or an update at that very moment) it opens again by itself once,
  and then says "TwoTickets couldn’t open" with a Try again button. It used to say "Still opening…" for good
  (`public/register-sw.js`).

Server:

- **Every visitor counts as themselves.** Behind Render the server took Render's own address for the visitor's, so
  everyone who wasn't signed in shared one allowance: with many people arriving at once, sign-in, shared challenges and
  `/admin` answered "Too many requests" to all of them (`server/lib/visitorAddress.js`).
  Programs that run on Cloudflare count as visitors too, so they can't write themselves a new address for every request.
- **A whole college on one Wi-Fi can join.** People behind one address (a college, an office, a mobile carrier) shared
  40 Google sign-in calls in 15 minutes, enough for about 20 new people. Now each Google account has its own tries, a
  shared challenge takes 100 answers from one address instead of 20 for all challenges together, a session that has
  run out still counts for its member, and visitors and film posters have more room. Guessing one account's password
  stays at 40 tries (`server/middleware/security.js`, `server/tests/sharedAddress.test.js`).
- **A member who goes through hundreds of imported films, or chats without a pause,** no longer gets "Too many requests"
  after about 15 minutes: an account may ask 2,000 times in that time, up from 600.
- **Joining with Google is quicker for the server**: 2 ms of its processor for each new member instead of about 90, spent
  on hashing a random password nobody types. That matters on a small server when many people join at once.
- **A report always reaches the admin page, and support hears about it.** A report whose place in the queue couldn't be
  saved was lost without a word; now the person is told and can send it again. Each new report sends a short email to
  support@ariyoo.app (`REPORTS_EMAIL`), marked urgent when it is about someone under 18, once Resend is set up
  (`server/safetyService.js`, `server/tests/reportQueue.test.js`).
- **Closing the app while the server wakes up can't sign anyone out.** The app swaps its sign-in for a new one about
  once an hour; if the answer never arrived, the old one was already used up. It now keeps working until the new one is
  used. **Needs migration `20261223120000_refresh_lost_reply.sql`**; before or after the server update both work.
- **The keep-alive check** waits longer when Render's front door turns GitHub away, and says so instead of blaming the
  server (`.github/workflows/keep-alive.yml`).
- **Reminders** go out once a day, only between 10:00 and 16:30 UTC (15:30 to 22:00 in India), however late GitHub
  starts the job; pushes are sent in batches of 100.
- **Unknown ages stay unknown** (they read as 25, so Settings never asked and dates could not be turned on); nobody
  without an age is suggested to anyone.
- **Closing dating by hand** also stops a country opening by itself when it reaches its target. The admin page has a
  button for it before the launch too (**Keep it closed until I open it**), says when dating would open by itself, and
  asks before opening it for everyone.
- **Deleting an account** removes its IP addresses from the audit log, as the privacy policy says.
- **Members without a photo** get their initials; an outside avatar service is no longer told about them.
- Names, hobbies and messages are trimmed, limited and checked like the other profile text; pornographic films are
  never added from the film search; a failed reset email no longer shows whether an address has an account.

## Unreleased — Age at sign-up, Google-only sign-in (20 Dec 2026)

- **Sign-up asks for age** on the first screen, under the name (18+; under 18 can't continue; not shown on the
  profile). The server still accepts a Google sign-up without age, so phone builds 10 and 11 keep working; older
  accounts without an age are asked when they turn on dates, as before.
- **Google sign-in for everyone.** The web version's email and password form is hidden behind a small "Tester
  login" link (testers' password accounts keep working). Email sign-up stays closed (`PASSWORD_SIGNUP` off) and
  there is no password reset.

## Unreleased — Reporter fixes: share links, Google set-up error, first-use help (18 Dec 2026)

- **Sign-up screens fit the phone.** The top-four intro, questions and check screen never scroll as a page; only the
  film list on a question scrolls. The first films offered cover every kind of fan (franchise, auteur, a star's mass
  film, Indian drama, animation, horror, rom-com, East Asian, world, classic, action) before the regional mix
  (`FAN_LANES` in `server/lib/films/starterPicks.js`).
- **Share links open on ariyoo.app.** Taste cards (`/card/?code=`) and friend challenges (`/c/?code=`) are screens
  of the web version, so links shared from the app no longer point at a domain that doesn't answer. They use a query
  string because ariyoo.app is a static site with one page per screen (`/taste/<code>` and `/c/<code>` still open
  inside the app)
  (`SHARE_PUBLIC_URL`, default `https://ariyoo.app/twotickets`; app builds use the same `WEB_URL`).
- **Clear Google set-up error.** Google's `DEVELOPER_ERROR` (code 10, the Android OAuth client is missing the app's
  signing fingerprint) now says so and offers the web version, instead of a bare code.
- **App error reports.** Screen crashes and unhandled errors are sent, without tokens or message text, to
  `POST /feedback/client-errors` and logged as `client_error`.
- **Waking server.** The start-up spinner and the first Today load say the server is waking up after 5 seconds.
- **First film card** shows the four swipe directions once, until the first answer.
- **People** shows "Challenge a friend" under Film friends; before today's ten are done it points to them.
- **Removed the "taste profile in words" card** from the You tab (and `dna` from `/users/taste-stats`). Matching is
  unchanged: it still uses franchises, directors, stars, cinemas and "haven't seen" answers.
- **Welcome screen** posters no longer cover the title; iOS bundle id is `app.ariyoo.twotickets` like Android.
- **Privacy policy** (docs/legal) covers the top four, optional age/gender/country and error reports.

## Unreleased — For film fans anywhere: global taste profile and a three-step sign-up (18 Dec 2026)

- **No home cinema.** Removed everything that put Indian films first: the daily ten's fixed "Indian cinema" slot is
  now a **cinema spotlight** that goes round the world (Korean, Hindi, French, Japanese, Spanish & Portuguese, Tamil,
  Chinese, European, Malayalam, Middle East & Africa, Telugu & Kannada, Southeast Asian, Bengali/Marathi/Punjabi), with
  at most three films from one non-English region and two in one language a day (over a simulated year South Asian
  films go from 32% of the daily ten to 22%, other non-English cinema from 22% to 29%). The "home market" boost that
  assumed Indian films were better known is gone. Explore's ask order is spread across regions. The "Desi Cinephile"
  personality is replaced by **Cinema Loyalist** for any one cinema ("Korean Cinema Loyalist", "Malayalam Cinema
  Loyalist"). Chart collections are now each region's cinema, by language (old "indian"/"malayalam" keys still work).
  Wikidata film search stores names in 23 languages, not only English and Indian scripts.
- **People is for anywhere** by default (`DATING_COUNTRIES` default `*`, was `India`); the app no longer says People
  starts in India. Dates stay closed by the admin switch until they open.
- **A taste profile for every kind of fan.** Matching's profile now has each film's own language and its region, the
  two lead stars, franchises recognised from the title (Marvel, DC, Bond, KGF, Fast & Furious… for films added on
  demand), and a light "doesn't watch" shade from *Haven't seen* answers (cinema, franchise, director, star, style).
  A big action film led by a marquee star counts as a blockbuster in any language. New personalities: **Franchise
  Faithful** ("Marvel Faithful"), **Auteur Devotee** ("Nolan Devotee"), **Star Follower** ("Rajinikanth Fan Club").
  New test `server/tests/tastePersonas.test.js`: Marvel-only, Nolan-only, Rajinikanth,
  world-cinema and Korean-cinema fans each match best with their own kind. Matching simulation (top-5 who really
  share taste): 76% on day one, 88% after a week, 96% after a month.
- **Anyone can meet anyone:** every fifth deck card is a random **wildcard** from further down, labelled.
- **Sign-up is three screens:** name, Continue with Google (Terms + 18+ box, optional friend's code), then the **top
  four**: two films you love and two you can't stand, from a random global mix (`GET /movies/starter-picks`, nine
  at a time) or search. One question per screen: an intro page (shared dislikes matter too), then love, love,
  can't stand, can't stand (heart or thumbs-down on each), then loved and can't-stand films in two rows. No age, country, dating or photo questions; age is asked when someone turns on dates
  (`AGE_REQUIRED`). An app closed before the four are saved comes back to them (`/pick-four`). The server accepts a
  Google sign-up without age or country; older apps that still send them keep working.
- No database migration: `users.age` and `users.country` are already nullable.

## Unreleased — Android push notifications (18 Dec 2026)

- **Why build 10 sends no notifications.** The Android app had no Firebase `google-services.json`, so phones never
  got a push token, and the app hid the error. `mobile/app.config.js` now adds the file from the Expo Services file
  variable `GOOGLE_SERVICES_JSON`, the GitHub secret `TWOTICKETS_GOOGLE_SERVICES_JSON`, or a local
  `mobile/google-services.json` (git-ignored). A file for the wrong package or a broken file stops the build.
- **Play builds can't ship without it by accident.** The EAS production build and the GitHub AAB workflow stop with a
  message if the file is missing, unless `TWOTICKETS_ALLOW_NO_PUSH=1` (or "Build without notifications") is set.
  The test APK still builds without it, with a warning.
- **No pointless permission prompt.** An Android build without the file no longer asks for notification permission.
- **Failures are visible.** The app logs why push registration failed (`[push]` in logcat), without the token. The
  server reads Expo's push tickets: it logs `Expo push rejected` with error counts (`InvalidCredentials` means the
  FCM V1 key isn't uploaded), and counts only accepted sends as delivered. It still removes `DeviceNotRegistered`
  tokens.
- **Owner steps:** `docs/production/PUSH_NOTIFICATIONS.md` (Firebase app, the file variable or secret, the FCM V1 key,
  then build 11). Not yet tested on a phone.

## Unreleased — Web version as a Home Screen app, and smoother (18 Dec 2026)

The web version (ariyoo.app/kando, `mobile/`: `npm run build:web`) now works as an app from the Home Screen.

- **Opens at once, even offline.** An offline helper (`mobile/public/sw.js`) keeps the app's own files (page, code,
  fonts, icons; nothing personal, no API answers) after the first visit, so the Home Screen app starts without
  waiting for the network and every address inside the app (a chat link too) opens without a host rewrite. A new
  build downloads in the background and is used on the next start; an app left open offers "Tap to reload" and
  reloads itself after half an hour away.
- **Launch screen instead of a blank page.** The logo shows while the app loads (`#tt-splash` in
  `public/index.html`), with iPhone launch screens for every iPhone size (`public/splash/`, drawn by
  `scripts/make-web-images.mjs`) so opening from the Home Screen goes straight from one to the other.
- **Google sign-in from the Home Screen.** An iPhone Home Screen app can't get an answer back from a pop-up, so there
  sign-in goes to Google's page and back; log-in, sign-up (with its answers kept) and Connect Google finish when
  the app opens again. Browser tabs keep the pop-up.
- **"Put TwoTickets on your Home Screen"** on Today (can be put away) and in Settings: an Add to Home Screen button
  where the browser has one (Chrome, Edge), the Share → Add to Home Screen steps on iPhone. Nothing changes on phones.
- **Lighter first visit.** Fonts are trimmed to the letters the app uses and stored as WOFF2 (about 0.5 MB instead
  of 2 MB loaded) and start loading with the page. The manifest gains a maskable icon for Android and shortcuts to
  Today, Explore and You.
- **Feels like the phone app.** No text selection, long-press menus or double-tap zoom on buttons; the swipe card
  keeps drags from the browser; on Android the keyboard shrinks the page, and on iPhone the app fits above the
  keyboard so a chat's header stays. On short screens (a browser with toolbars, small phones) the Today card gets
  smaller so the buttons and "Finish later" stay above the tab bar, and small posters size their titles to fit.
- The web smoke test covers the Home Screen sign-in and opening offline (`WEB_SMOKE_BROWSERS=chromium` runs only
  Chrome's engine).

## Unreleased — Google Play app ID and Google-only sign-in on the phone (16 Dec 2026)

- **Android package is now `app.ariyoo.twotickets`** (was `com.twotickets.app`), set before the first Play upload,
  because Play never lets an app change it afterwards. It installs as a separate app beside older test APKs. The
  Google Cloud Android OAuth client must use this package name and the Play app-signing SHA-1. The iOS bundle ID
  is unchanged.
- **The phone app signs in with Google only.** The log-in screen no longer shows the email and password form on
  Android or iOS; the web version keeps it for existing accounts. Sign-up was already Google-only. A Google sign-in
  that finds an older password account with the same unverified email now says to log in on the web version and
  connect Google in Settings, or to email support. No server endpoint changed.

## Unreleased — TwoTickets rebrand (1 Dec 2026)

- **Policies open on ariyoo.app.** The app's Privacy Policy and Terms links (Settings and sign-up) now open
  https://ariyoo.app/legal/twotickets/privacy/ and https://ariyoo.app/legal/twotickets/terms/, which load at once; the API's own pages could take a minute to wake.
  The API keeps serving `/privacy` and `/terms` for older versions. The ariyoo.app pages are copies of `docs/legal`:
  change both together.
- **Deploy fix.** The server image now copies `docs/legal` into the web build; without it the privacy page's
  import failed and Render refused to build 22bd0b6. A test checks that everything the web app imports from outside
  `src/` reaches the Docker web stage.
- **App 1.6.5 (versionCode 9)** carries the taste-card share question, the real Undo and the new privacy link.
- **No account takeover through someone else's email.** Email + password sign-up is closed in production
  (`PASSWORD_SIGNUP`, off by default there; `/auth/signup` answers 403 `SIGNUP_CLOSED`), so new accounts are made with
  Google. Google sign-in now connects to an existing account only if that account's email is verified; otherwise it
  says to log in with the password and connect Google in Settings. Password log-in is unchanged. The website shows
  "Sign up in the app" with log-in while sign-up is closed (it asks the new public `GET /auth/options`).
- **Privacy Policy and Delete account pages.** Public pages at `/privacy` (the policy, read from
  `docs/legal/PRIVACY_POLICY.md` when the site is built) and `/delete-account` (how to delete in the app, or by email),
  linked from the landing page. The app's Privacy Policy link opens `/privacy`. The policy now says Settings → Delete
  account (where the button is), that new accounts use Google, and what a shared taste card shows.
- **Releases.** A release build stops if the Google sign-in client ID is missing, and Play submissions go to Closed
  testing (`alpha`), which counts toward the 12 testers / 14 days rule.
- **Sharing your taste card asks first.** A private card is made public only after you agree; the profile shows
  whether it's public, with Make private.
- **Undo really undoes.** Undo in the daily ten removes the saved answer (or puts back the one it replaced) before the
  film returns, and puts a film back on your watchlist if the answer took it off. New `DELETE /movies/:id/rate`;
  `POST /movies/:id/rate` also answers `previous`.
- **App 1.6.4 (versionCode 8)** carries the so-so answer, the Letterboxd import switches and imported-films list.
- **A fourth answer: "Seen it, so-so".** "Skip" used to mean both "haven't seen it" and "saw it, no strong
  feeling", so films people had watched counted as unseen. Now the daily ten has swipe up = haven't seen it and
  swipe down = seen it, so-so (with its own button), Explore rows and the website have it too, and the Letterboxd
  import saves 2½–3★ as so-so. So-so counts as seen (a film's seen odds, a small "both saw it" bond, close diary stars)
  but never as liked or not; challenges score it half against an opinion. Needs migration
  `20261209120000_seen_so_so_answer.sql` (allowed answers, `movie_rating_stats.so_so`) before the server deploys.
- **Letterboxd import: choose, then browse.** Before importing, the app shows how many ratings, liked films, diary
  entries and watchlist films the export holds, each with a switch to leave it out, and a short FAQ ("Will it change
  anything already here?": no). After importing, **Your imported films** lists every film the export matched with its
  TwoTickets answer and Letterboxd stars, filterable (liked, didn't like, no strong feeling, not rated, new here).
  Long press a film for options: change the answer, add or remove it from the watchlist, or log a viewing. The list is
  kept on the phone for that account only and cleared on sign-out. The import response now includes `films`.
- **How matching works.** A public page on the website (`/how-matching-works`, also `/faq`) explains the match % in
  plain words, with a short FAQ; linked from the landing page and taste cards.
- **People, not just dating.** The Match tab is now **People** and everyone sees it: film friends first (your
  code, friends' faces, taste match), dates below for those who want them. Until meeting new people opens it says
  so plainly, "coming soon", with no country progress bar or gender counts. Signup and Settings ask "Who do you want
  to meet?": film friends, or film friends + dates.
- **App 1.6.3 (versionCode 7)** carries the People tab, India-only People and the screen-review fixes.
- **People starts in India only.** Meeting new people and dates can open only for people in India
  (`DATING_COUNTRIES=India`; "Bharat" and similar count). Everyone else keeps films, taste matches and film friends,
  and People says it's starting in India. Decks stay within India.
- **Fixes from a full screen review.** Chats was blank before dates open (the "who likes you" check was refused and
  treated as a failure); it now shows the empty state, or Retry when something really failed. A match % is no longer
  shown when there's nothing behind it (it read "50%" with no films in common): friends, Compare, chat and cards say
  it's too early instead (`scored: false` from the API). A film's "% liked" waits for 5 ratings (one vote read as
  100%). The Today label fits on one line, and opening a chat with a friend who isn't a match no longer says "You
  matched". The Letterboxd import screen says TwoTickets isn't affiliated with Letterboxd.
- **Google sign-in switched on (app 1.6.2).** The APK build carries the OAuth Web client ID and the server accepts
  it (`GOOGLE_CLIENT_IDS` on Render). The Google project is still in Testing, so only listed test users can sign in.
- **Real film posters from OMDb.** Films with an IMDb id (852 of the 853 catalogue films, plus films added through
  search) now show their poster, found through the OMDb API (a free key works). Each film is looked up once and its
  poster link kept in `film_posters`, so the free 1,000 lookups a day go a long way. The key stays on the server: apps
  load posters from our signed `/api/v1/posters/<imdb id>.jpg` URLs, the server keeps a small in-memory copy and
  phones cache each poster for a month. Public-domain Wikimedia posters still come first, and any film without a
  poster (or with `OMDB_POSTERS=off`, the kill switch) keeps its typographic poster. Settings credits the sources.
- **A playful welcome and logo.** The logo is now two ticket buddies (one winks) leaning in under a little heart,
  on the app icon, Android adaptive and notification icons, splash and favicon. The welcome screen trades the
  tilted poster wall for bobbing poster stickers with emoji reactions, a bouncing logo, rounded Fredoka type for
  the wordmark and headline ("Swipe films. Find your people."), loved-it / nah swipe chips and a chunky
  press-down button. Stickers fill whatever height the text leaves, and all motion stops when Reduce Motion is on.
- **Explore asks the films that tell people apart.** Films most fans have seen and that split opinion come first
  (each answer then says the most about your taste and your matches); films everyone loves or almost nobody has
  seen come later. Before anyone votes, the catalogue's priors decide. The diary picker uses the same order.
- **Why you match, on the photo.** The strongest reason now sits on each dating card's photo, and a new reason names
  the most surprising film you agree on ("You both didn't like Titanic, which most people love"), only when it's news.
- **Hot takes.** Not liking a film most people love (or loving one most don't) is a hot take. Your profile lists your
  boldest ones with the real percentage once a film has 10+ answers; others see only your badge (🌶️ Hot Take, 🔥
  Contrarian at 5, 🌋 Against the Grain at 12) on your card.
- **Streak freeze.** Miss one day a week and your streak carries on (the missed day doesn't count). It's free and
  automatic, comes back seven days after the day it covered, shows as 🧊 on the streak, and the reminder says when
  it's holding your streak. Tap the streak to see how it works.
- **Share cards.** "Share my results" opens a story-shaped picture of your daily ten (tiles, counts, how in sync you
  were, your boldest hot take, streak). A match can be shared as "We matched over not standing Titanic · 87%":
  no names or photos. Falls back to text when a picture can't be shared.
- **Google sign-in.** Continue with Google on log-in; the signup wizard now finishes with Google (no password). An
  existing account whose email matches the Google account's verified email is connected and signed in; Settings can
  connect Google to an account. The server checks every Google ID token (Google's keys, our client IDs, issuer,
  expiry, verified email). Needs `GOOGLE_CLIENT_IDS` on the server and `GOOGLE_WEB_CLIENT_ID` as a GitHub variable.
- **Email in testing builds: sign-in only.** The app no longer offers email sign-up, password reset or email
  verification (email sending isn't set up). Existing members still sign in with email and password. The server's
  email endpoints are unchanged for the web app and older apps.

App **1.6.0** adds all of the above (new native modules: Google Sign-In, view-shot, sharing).
Database: `20261205120000_streak_freeze.sql` (users.streak_freeze_day), `20261205130000_google_sign_in.sql`
(users.google_sub, unique).

- **Import from Letterboxd** (Settings → Your films, or an empty diary): pick the export Letterboxd emails you (or
  ratings.csv) and your ratings, liked films, diary and watchlist come across. Read on the phone; only names, years,
  stars and dates are sent. 3½★+ or a heart = liked it, 2★ or less = didn't, 2½–3★ = no strong feeling. Nothing
  already in TwoTickets changes, so importing twice adds nothing; films not in the catalogue are listed.
- **Daily ten:** no crowd percentages while you swipe (they stay on the results card); up or down both mean "haven't
  seen it or no strong feeling". The welcome screen says how swiping makes your matches better.
- **Explore:** no categories; only films you haven't answered yet, 20 at a time, more as you scroll. The diary's film
  picker also leaves out films you already logged or rated. Today has a Diary button and a + to log a film.

App **1.5.0** adds the Letterboxd import, Explore and daily-ten changes above. App **1.4.0**: everything below that touches the app (picks, floating tab bar, search by person/language/genre).
Privacy policy: says we improve the app from totals only (no message reading, nobody named).

- **Picks lead on day one, then the daily ten takes over.** The more films two people both like and both dislike,
  the higher the match; picks keep at least half their pull, so they stay the biggest single sign. Before, picks
  decided forever: the same four picks stayed at 89% after a month of disagreeing on every film; now that falls to
  69% (strangers who disagree as much: 9%). Simulation top-5: about the same early on (77.0% → 76.4% at 3 days),
  better later (84.4% → 85.1% at 14 days, 86.9% → 89.3% at 30).
- **Matching shows an honest number, and a test checks people who should match do.** A shared pick still sets
  the floor (1 → 75%), but the floor now gives way when the films both rated mostly disagree. In the simulation,
  wrong-taste pairs shown 75%+ despite disagreeing fell from 66 to 9 (14 days), with ranking unchanged or slightly
  better (top-5 83.8% → 84.4%). New `server/tests/matchingQuality.test.js` runs the whole path on simulated fans:
  alike people rank well above chance, reach each other's first ten cards, match each other, and nobody is left
  unseen. `docs/ALGORITHMS.md` brought up to date with picks.
- **Picks: two films you love most, two you can't stand** (replaces Top Four). Sharing a film you both can't stand
  counts as much as sharing one you love (a little more for a famous film), and every shared pick sets a floor on the
  match: 1 → 75%, 2 → 85%, 3 → 91%, 4 → 95%. One person loving a film the other can't stand pulls the match down and
  shows on the comparison as "Something to argue about". The deck scores and shows people who share your picks first.
  Simulation (360 fans, `server/scripts/evaluateMatching.js`): adding the two hated picks lifts top-5 accuracy from 70%
  to 77% after 3 days and 79% to 85% after 14 days, against two loved picks alone. New `PUT /users/film-picks`; the old
  Top Four calls still work (the first two films stay as loved picks). Needs migration
  `20261203150000_film_picks_love_hate.sql`; until then loved picks save and hated ones ask to wait for the update.
- **Search also finds films by director, actor, language or genre** ("Nolan", "Fahadh", "mal", "horror"), alongside
  every name a film has; Wikidata is asked only when a search names no person, language or genre.
- **Floating tab bar** (the Ariyoo family's pill bar, in TwoTickets colours) and a ticket-stub "Why you match" card.
- **Admin insights** (web admin): what people do, without asking them. Match score vs. who actually chats, where
  people stop in the daily ten, films most people haven't seen, searches that found nothing, the new-member funnel and
  safety counts, with short plain-English findings once there are 20+ cases. Aggregates only, no names or message text,
  demo and deleted accounts left out. `GET /api/v1/admin/insights?days=30` (admin key). Needs migration
  `20261204120000_admin_insights.sql`.

- **Catalog 543 → 887 films**: the films most of the audience has seen. 44 global favourites (Star Wars, Harry Potter,
  The Incredibles...) and 300 Indian films: Hindi, Malayalam, Tamil, Telugu, Kannada, Bengali, Marathi, Punjabi,
  Gujarati and Assamese. Every title and year was checked against Wikidata; titles where Wikidata's best match was a
  different film were left out. All join the daily ten; the server tops the database up on start. Year simulation: no
  rule breaks, more genres (8.5 vs 7.9) and languages (6.1 vs 5.6) a day, 657 films used instead of 439.

- **Any film, on demand** (API): film search looks at every name of a film (Drishyam and ദൃശ്യം find the same films,
  and the Malayalam 2013 and Hindi 2015 versions stay separate). When fewer than three stored films match, the API asks
  Wikidata (CC0, free for commercial use) once, stores what it finds, and answers from the database; later searches never
  leave it. Lookups are shared, remembered for 30 days, capped and paused on rate limits; a failure just shows stored films.
  Imported films never join the daily ten. Needs migration `20261203120000_wikidata_film_lookup.sql`; `WIKIDATA_LOOKUP=off`
  turns lookups off.

- ReelMates is now **TwoTickets** ("Good movies. Better company."): name everywhere in the app, web pages, emails,
  notifications, share texts ("TwoTickets Daily #N", twotickets.app) and docs.
- Android/iOS id `com.twotickets.app`; link scheme `twotickets://` (old `reelmates://` links still open the app).
- New look: Midnight Cinema, Romantic Coral, Classic Cream and Dreamy Lilac; Space Grotesk headlines, Inter interface text;
  dark text on coral and lilac for contrast.
- Twin-ticket logo, app icon, adaptive icon, splash, favicons, Play feature graphic and identity sheet, all drawn by
  `scripts/generate-brand-assets.mjs`. Brand book: `docs/brand/BRAND.md`.
- Kept on purpose: saved-login keys, daily-film seeds, migrations, Render/Supabase/Expo project names.
- "from Ariyoo" company badge on the welcome screen, Settings, the web landing, taste-card and challenge pages, emails,
  the Play feature graphic, store listings, privacy policy and terms.
- **Top four** (app 1.3.0, API 1.3.0): up to four favourite films on your profile, dating cards, comparisons and taste
  card. `PUT /api/v1/users/top-films`; number one stays `favorite_movie_id`, so matching and older apps are unchanged.
  Migration `20261201120000_top_four_films.sql` (applied live).
- **Films on both watchlists**: the compare screen shows only the overlap of two watchlists (friends and matches only),
  with "Plan a movie night" (a ready-to-send chat draft) for matches and a new icebreaker.
- TwoTickets APK workflow (`twotickets-apk-github.yml`).

## [Unreleased]

### Live-server fixes (18 November 2026)

- **Sign-up and login failed on the live database.** Production's `refresh_tokens` table (from the original 002 migration)
  requires `family_id`; the session functions did not set it, and the repository's table definition lacked the column.
  New migration `20261118120000_refresh_token_family.sql` adds a default and makes rotation keep the family. Covered by
  `scripts/test-auth-functions.sh` (both table shapes, run in CI) and by `scripts/live-e2e.mjs` against a running server.
- Server errors no longer echo database text to the caller. A failed insert used to return the failing row's values.

### Launch fixes (17 November 2026)

- **Friend codes are random.** They were built from a hash of the member's email (or user id), so anyone who knew an
  email could work out the code and become that person's film friend without being invited. New codes are
  `REEL` + 8 random characters; existing members keep theirs. Adding a friend by code is rate-limited.
- Two sign-ups with the same email at the same moment return "User already exists" instead of a server error.
- Suspended members can no longer be liked into a match.
- **Readiness reports `migration_pending`** until `20261108120000_atomic_auth_sessions.sql` is applied, so a deploy
  without it never replaces a working version.
- **Mobile installs with stock npm.** `react-native-reanimated` 4.5.1 and `react-native-worklets` 0.10.1 are pinned to
  the versions Expo SDK 57 expects; the lockfile previously resolved an unsupported pair and only installed on npm 11.
- The Plus teaser in Settings is hidden until a purchase screen exists (store rule: no unbuyable paid features).
- Merged the release-hardening branch (atomic auth sessions, release config checks, session recovery tests).
- `LAUNCH_GUIDE.md`: new Stage 2.0 (apply the migration) and Stage 3.2 (EAS environment variables).

### Film people: redesign, film personality, daily results, dating opt-in

- **New positioning:** "Find your film people". A social film app first; dating is an opt-in mode.
- **Here for:** *Films & friends* or *Dating too*, at signup and in Settings (`users.dating_enabled`). Films-only
  members need no gender, never appear in decks and don't count towards the launch gate (SQL function and trigger
  updated). Deck, swipe and likes-you return `DATING_OFF` (403) when dating is off.
- **Film personality:** 14 archetypes plus trait chips, scored as share² / catalog baseline with minimum share and
  lift, revealed after 8 ratings. On You, friend and match cards, compare, starters and the public taste card.
- **Daily drop:** a numbered daily set with crowd votes on every film, a reveal after each swipe, **Daily results**
  (`GET /movies/daily/results`) with agreement, crowd favourite, most divisive and a Wordle-style share text. Streak
  copy in the reminder push.
- **Mobile redesign:** new design system (marquee lime on near-black, Bricolage Grotesque, typographic genre posters,
  haptics), animated welcome, a step-by-step signup, a swipeable film deck (right / left / up), new Today, Explore,
  Match, Chats and You screens, a match overlay, likes-you and unread badges, settings and edit profile. Six tabs became
  five; Messages and Matches merged into Chats; push notifications open the right screen.
- **Web refresh:** same palette and type, a landing page with sign-up (no pre-filled demo login; *Here for* and
  optional identity), and a redesigned public taste card with the personality and posters.
- **Profile:** dating needs a name, photo and country; bio, prompts and a verified email are extras. Signup no longer
  writes a generic bio.
- **Fixes:** two people saying hello at the same time no longer fails (conversation insert race, per-person intro
  flags); referral codes also add a film friend; conversations sort by last activity with unread counts; "my comfort
  rewatch"-style starters read correctly; *Science Fiction* is one genre (*Sci-Fi*).
- **Removed:** gender counters from Home (the gate still balances the pool, per country), the old onboarding screens,
  the drag-to-bucket game, `taste_vector` writes and the filler bio.
- Migration `20261006120000_dating_optin.sql` (applied to moviematch on 6 October 2026).

### Inclusive dating, regional launch, growth, Plus

- **Inclusive dating:** gender *woman / man / non-binary* and a *Show me* choice; matching needs interest both ways.
  Existing members are backfilled to their current behaviour.
- **Regional launch:** countries open on their own at `country_target` men + women (default 150) or by hand in `/admin`;
  people in an early country meet only each other until the global launch. Country progress on Home.
- **Growth:** daily streaks, a shareable public taste card at `/taste/<code>`, conversation starters in new chats,
  and up to three film prompts on the dating card.
- **ReelMates Plus (backend + UI hooks):** *Likes you* (count for all, profiles with Plus), a minimum taste-match filter,
  a RevenueCat webhook and an admin grant. Purchase screen still to build.
- Country names are stored trimmed so regional counts add up.
- Migration `20261005120000_inclusive_regions_plus.sql` (applied to moviematch on 6 October 2026).

## [1.3.0] — standalone film app

- Like / Dislike / **Haven't seen** in the daily game and everywhere else; unseen never affects matching.
- **Explore & chart:** search any film; **People's chart** of best films ranked by members, with collections.
- Catalog 296 → 436 films from the curated list; `movies.tags` collections.
- **All-time favourite film**: on the card and in matching (same +4, liked/disliked +2).
- **Film friends** by code, taste compare, **Watch together** ideas; button from Matches.
- **Taste stats** on Profile. **Send feedback** in the app; feedback inbox in `/admin`.
- Migrations `20261004120000_favorite_film_and_friends.sql`, `20261004130000_collections_feedback_stats.sql`.

## [1.2.0] — unified launch build

One tree with the production stack, the workable-app fixes, the README/RLS sync, and App Store / Play readiness.

- Web dating, matches, and chat can report and block, matching the mobile safety sheet.
- Dating cards show shared likes and dislikes in the taste line.
- Signup links the Terms and Privacy Policy.
- App version 1.2.0 (iOS build 3, Android versionCode 3).

## [Unreleased] — launch readiness, round 2

- Owner guide `LAUNCH_GUIDE.md`, Render Blueprint, scheduled-jobs workflow, prelaunch cleanup script.
- Launch gate controlled from `/admin` (targets, open/close); env no longer overwrites it; `FORCE_DATING_OPEN` for local tests.
- Paging past Supabase's 1,000-row cap; faster deck, inbox and launch status; latest-200 chat history.
- Docker image serves the web app (reset/verify links, `/admin`); `.env.example` boots as-is.
- Realtime and push carry no message content. Daily reminders fixed. Demo data hardened.

## Launch readiness, round 1

### Security & privacy
- Other members' profiles no longer expose email, referral code or account settings.
- 1-hour access tokens; sessions revoked on password reset, suspension and account deletion.
- Exact email lookup, proxy-aware rate limiting, smaller body limits, image type checks on avatar upload.
- Account deletion now erases photos, ratings, swipes, matches, messages and tokens.

### Safety (store review)
- Report and block from the dating card and chat; block confirmation in Matches.
- Server-side content filter for chat and profile text; admin suspension endpoint.
- Terms of Service with zero-tolerance clause linked at signup; updated Privacy Policy.

### Mobile
- No sign-out when offline; release builds require a configured API URL.
- Photo picker without library permission, square crop; Android media/camera/mic permissions removed.
- Push channel on Android, device token cleanup on logout; error boundary; background polling paused.

### Database
- RLS on all tables, pinned function search paths, avatar bucket limits, missing foreign-key indexes.

## [1.1.0] — 2026-10-03

### Mobile
- Persist refresh tokens in SecureStore and rotate access tokens on `401` via `/auth/refresh`.
- Revoke refresh tokens on sign-out (`/auth/logout`).
- Register Expo push tokens after login and on session restore (`expo-notifications`).
- App version `1.1.0` (iOS build 2, Android versionCode 2).

### API
- `GET /api/v1/platform/version` — `apiVersion`, `minMobileVersion`, `recommendedMobileVersion`.
- OpenAPI info bumped to `1.1.0`.

### Notes
- Set `EXPO_PUBLIC_API_URL` and EAS `projectId` in `mobile/app.json` before store builds.

## [1.0.0] — initial production foundation

See `docs/production/IMPLEMENTATION_CHECKLIST.md` for the full v1.0 scope.
