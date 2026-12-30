# How TwoTickets matches people

**Taste comes first.** The score only looks at films both people rated in the daily game:

| Both people said… | Effect |
|---|---|
| I like | shared like → raises the match |
| I don't like | shared dislike → raises the match by the same amount |
| one liked, the other didn't | clash → lowers the match |
| only one of you rated it | ignored |
| either of you said *Haven't seen* | ignored (not a dislike) |

- **Rarity weighting:** agreeing on an obscure film (e.g. *Supa Modo*) counts up to 2× more than agreeing on
  *The Godfather*, using each film's popularity (35–90) from the catalog. Shared films are listed rarest first.
- **Evidence, not luck:** the match starts at 50% and moves as shared films add up:
  `match = (agree + 1.5) / (agree + clash + 3)` (agree/clash are rarity-weighted). One shared like ≈ 67%;
  three shared likes ≈ 80%; three likes + two dislikes ≈ 86%; five agreements but three clashes ≈ 60%.
- **Who can appear:** interest has to go both ways (my *Show me* includes your gender and yours includes mine). Before
  the global launch, a country that opened on its own only shows people from that country. Code:
  `server/lib/datingEligibility.js`, `server/lib/regionLaunch.js`.
- **Deck order:** match %, then number of films in common. Age range, country, gender, photo and profile
  completeness decide *who* can appear; they never change the score.

- **All-time favourite (one film each):** the same favourite adds 4 to *agree*. Liking the other person's
  favourite adds 2 to *agree*; disliking it adds 2 to *clash* (both directions). The card shows their favourite and
  whether it's *Same as yours*, *You liked it too* or *You didn't like it*.

Code: `server/lib/tasteMatch.js` (tests: `server/tests/tasteMatch.test.js`).

## Haven't seen

Every film can be rated **Like**, **Dislike** or **Haven't seen** (daily game bucket/button and everywhere in Explore).
*Haven't seen* is stored (rating `skip`) so the film isn't asked again and counts in your stats, but it never affects
matching or the people's chart.

## People's chart (best films, ranked by members)

`score = (likes + 2) / (likes + dislikes + 4)` — the share of likes, pulled toward 50% until enough people have voted,
so one early like can't top the chart. Films with votes are ranked by score; films nobody has rated yet follow, most
famous first. Filter by collection: The canon, Crowd favourites, each region's cinema (by language: English-language,
South Asian, East Asian, European, Latin American & Iberian, Middle East & African, Southeast Asian), World cinema,
Underseen gems, Love it or hate it, Most debated (from the curated list in `server/data/curatedFilmList.txt`).
Cached 5 minutes. Code: `server/services/filmService.js` (tests: `server/tests/filmChart.test.js`).

## Film friends and Watch together

Anyone can ask anyone by friend code (the referral code): family, friends, people you'd never date. It works before
dating opens. A public taste card's address carries the code, so a code only asks: neither sees the other's profile or
match until the other accepts. Compare shows the same taste score, both favourites, shared likes/dislikes, and **Watch together**: films
one of you loved that the other hasn't rated, rarest first. Compare is also open between mutual matches, never with
blocked users. Code: `server/services/friendsService.js`.

## Daily films (the same for everyone)

Every player gets the **same films each day** (UTC), so anyone active builds up films in common with everyone else —
up to 10 more per day. The catalog is shuffled once per cycle and handed out 10 films a day, so nothing repeats until
every film has been shown (≈44 days with the current 436 films); the next cycle reshuffles, and re-rating a film
updates the earlier answer. Code: `sharedDailySet` in `server/lib/dailyMovies.js`.

To keep it fresh for long-term players, grow the catalog (`npm run db:seed` loads `server/movieCatalog.js`).

## Film personality

A shareable identity from what someone liked, compared with **the average film fan**
(`server/lib/filmPersonality.js`, the words in `server/lib/personalityNames.js`; tests: `server/tests/personality.test.js`).

- Revealed after **8 likes + dislikes** (until then: *Fresh Reel* with progress dots). The four sign-up picks count
  towards the eight, and each weighs as much as three answers. *Not seen* doesn't count.
- For every signal: *share* is the part of your liked films that match it, *baseline* the part of the average fan's. Films
  answered in the daily ten are compared with what an average fan would have answered to **the same films** (everyone
  gets the same ten); films someone chose to rate, and the picks, with the catalog, each film counted for how likely a fan
  is to have seen and liked it.
- A name needs all of these: enough of your likes (25% for a genre, up to 50% for one cinema), **≥ 1.5×** the average
  fan's share, **enough evidence that it isn't luck** (2.5 standard deviations; 3 for an era or a kind of film), at least
  3 liked films behind it, and no equal pile of disliked ones. The strongest one wins (`share × log(share / baseline)`).
- **Signals:** the genres (with narrower ones: crime, anime, musicals, war, westerns), eras (before 1965, the 80s, 90s, 2000s,
  2020s), kinds of film (superheroes, mass action, art-house, three-hour films, films people argue about, classics,
  underseen gems), one cinema, one region, several cinemas, one franchise, one director, one star. No cinema is the home one.
- **Pairs:** when two genres are about equally strong, the name is for both ("Rom-Com Regular", "Mind-Bender"). The second
  one counts only the films the first doesn't cover.
- **Nothing stands out** → a name for how you watch, which is simply true ("Popcorn Optimist", "Strict but Fair", "Voice of
  the Crowd", "Seen It Already", "Genre Hopper").
- **Traits** (up to three): a second signal held to the same evidence as a name, or something that is simply true ("Films
  in 5 languages 🌍", "6 decades of films ⏳", "Easy to please 🍿"). A trait never repeats the name.
- Lists and cards get a compact badge (`personalityBadge`) with the film level. Two matches with the same personality get a
  starter: "We got the same film personality: Nolan Devotee. Which film did that to you?"

**How often is it true?** `node server/scripts/evaluatePersonality.js 1500` makes up fans whose real taste is known, lets them
answer daily tens and compares. With 1,500 of them a special name (not one for how you watch) was true for about 60% after
10 films, 65% after 30 and 74% after 60; before December 2026 it was 8%, 18% and 21%. About half get a special name. These
are made-up fans, not members: use it to compare two versions, not as a promise.

### Film levels

The more films you've seen and rated, the better your profile (`server/lib/filmLevel.js`, tests:
`server/tests/filmLevel.test.js`). Liked, didn't like and so-so count; *not seen* doesn't, so hurrying through a day wins nothing.

| From | Level | It adds |
| --- | --- | --- |
| 0 | First Reel 🎞️ | – |
| 25 | Regular 🍿 | your favourite decade |
| 50 | Front Row 🎟️ | your rarest favourite, a silver card |
| 100 | Film Buff 🎓 | your favourite actor, a gold card |
| 250 | Cinephile 🏆 | your favourite director, a platinum card |
| 500 | Living Archive 👑 | the rainbow card |

- **You** shows the personality card with the level's edge and the favourites it opened, how many films to the next level
  and what that gives. **Today** says it in one line once the day is done, and says so on the day a level is reached.
- **Others** see the level's name and edge from Regular up, never how many films. The public Taste Card shows none of it.

## Daily results

`server/services/dailyService.js` (tests: `server/tests/daily.test.js`).

- Every film in today's set carries `community.likedPercent` and `votes` from `movie_rating_stats` (likes ÷ likes +
  dislikes). The app reveals it after each swipe.
- **Agreement:** your own vote is taken out first, then you agree when you side with the rest of the crowd's majority.
  Films you haven't seen, films nobody else voted on and ties are left out.
- **Crowd favourite / most divisive:** the highest liked % and the one closest to 50%, among films with ≥ 4 votes.
- **Share text:** `TwoTickets Daily #N 🎬`, one square per film (🟩 loved, 🟥 nah, ⬜ haven't seen, ⬛ not played),
  `Agreed with the crowd on a/c · 🔥 streak` (streak from 2 days), and the app link (`APP_PUBLIC_URL`). Day #1 is
  1 October 2026 (UTC).

## Card layout

1. Big photo with **name, age and place** on it, the **match %**, a verified tag and the **personality** badge
2. Like / pass buttons on the photo's bottom edge (swipe works too)
3. **Films in common** — shared likes and dislikes, rarest first
4. **All-time favourite** and whether it's *Same as yours*, *You liked it too* or *You didn't like it*
5. Up to three **prompts**, then the bio (if any)

Other people's full like/dislike lists are not shown or sent — only what you agree on.

## Previews

`docs/design/preview/` has the current screens at iPhone 13 size (`mobile-*.png`), the web landing and taste card
(`web-*.png`) and an overview sheet. They are rendered from the real screens with React Native Web against sample
data; photos are monogram placeholders. Native builds use the system font for body text and the system status bar,
so small details differ.
