# How TwoTickets picks films and matches people

Everything in TwoTickets comes back to films: the daily ten, the connection score between two people, the dating deck and the challenge link. This page explains each one in plain words. The code is linked at the end of each section.

## Film facts

Each catalog film has a genre, language, year, popularity estimate and a few tags. On top of that, `server/data/filmFacts.js` records:
- the director, filled in only where it is certain
- the franchise or studio "family": Marvel, DC, Studio Ghibli, Pixar, A24 and so on
- whether the film is art-house

Director, top cast, runtime, countries and IMDb id come from **Wikidata** (free to copy, no credit needed) via a one-time import, `node server/scripts/importWikidata.js`, saved in `server/data/wikidataFacts.json`. 525 of the first 543 films match, and every hand-written director agrees with it. The 344 films added in December 2026 (`server/data/catalogAdditions2026Dec.js`) were checked against Wikidata when added; re-run the import to fetch their facts.

**Finding a film.** Every stored film is kept in the API's memory and matched there (`server/lib/films/titleMatch.js`, `server/services/filmIndexService.js`), so an answer needs no database search. Best first: the exact name, a name that starts with the search, one that contains it, the same sounds in another spelling ("thugs of hindustan" is *Thugs of Hindostan*, "munnabhai" is *Munna Bhai M.B.B.S.*), the same words in another order or a long title's initials ("ddlj"). Only when nothing else matches, names a letter or two off.

**Popular Indian films.** `server/data/catalogIndian2026Dec.js` adds 1,842 films (540 Hindi, 379 Malayalam, 428 Tamil, 363 Telugu, 132 Kannada), each title and year checked against Wikipedia's list of that language's films of that year. Genre and how well known a film is are editorial. They are never in the daily ten, and the personality baselines stay those of the first 887 (`coreCatalog`). They come without an IMDb id, so without a poster; while the server on Render is up (not the Supabase function, whose workers live for minutes), `server/jobs/linkFilmsJob.js` asks Wikidata about them one at a time and keeps the id and the film's other names.

**Films of the year.** `server/data/catalog2026.js` holds films released in 2026, with their IMDb ids, so posters come at once where OMDb has them. They are searched and rated like any film and never in the daily ten. Explore keeps three of its fifteen editorial picks for them (`NEW_PLACES` in `server/lib/films/starterPicks.js`): the first one and two further down, the next three on each shuffle, until someone has answered them all. Explore opens with the film people talk about now (`leadFilm`). A film the database doesn't have yet isn't offered (`filmsNotStoredYet`). New films go at the end of that file only.

**Films that aren't out yet.** `server/data/upcomingFilms.js` holds 59 films announced for 2027 and later (ids from 3001). They are found by title and saved to the watchlist like any film, with their date ("Out 21 January 2027", "Coming in 2027", "Not out yet"). Until that day nobody can rate one, log it or pick it as a favourite (the server answers 409 `FILM_NOT_OUT`), and it is in no chart, collection, suggestion or daily ten (`server/services/comingService.js`). From its day on, counted where the day starts first, it is a film like any other; one known only by its month or year, once that is over. Searching "upcoming", "upcoming malayalam" or a year to come lists them, the next one first. A full date stands only where sources agreed on 1 January 2027. Films found on Wikidata before they are out keep their date in the table `upcoming_films`; for our own films Wikidata's date counts only when it is later than ours, because the first date of a film put off often stays there, or once it has changed since we first looked. Without the table our own dates still hold.

**The list keeps itself up to date** (`server/services/filmNewsService.js`, `server/lib/films/announcedFilms.js`). Twice a day one server asks for the ids of announced films: every film on Wikidata with a release date from two months ago on and at least one Wikipedia article, and everything in English Wikipedia's category "Upcoming films", which also has the films without a date. Wikidata's "film projects" on these lists count as films. An old film shown in cinemas again is not taken in (older than two years and already out); and when an announced film's article names no date, a Wikidata date that passed more than two months ago is taken as put off, so the film counts as not out. New ones are stored (`store_film_news`), 200 films a round and a new round every five minutes until it is through. Then the films we have are read again: those not out yet, or out for less than 90 days, every two days; all others with a Wikidata id every 90 days. Date, cast (five), directors and music come from the box at the top of the film's Wikipedia article, where new films are filled in first and the cast stands in billing order; from Wikidata where that says nothing. Only these facts are read, never the article's text. Our own films keep our name and date until the source changes its own. When nobody is named any more, the people we have stay. Nothing starts this at a fixed time: requests for films and the daily "Backend keep-alive" ask whether it is time, and the database gives it to one server (`claim_film_news`). `WIKIDATA_LOOKUP=off` switches it off.

**Films people add to "My top 10 of 2026"** (`server/services/yearListService.js`, table `year_list_films`). The app knows some 150 films of the year itself and finds them in any spelling (`mobile/lib/topTen/find.ts`). Another title is looked up when the person taps Add: in the database, then on Wikidata and in TMDB, both at once, at most 8 seconds (`server/lib/films/tmdbFilms.js`; each title once a month). IMDb's data through OMDb is asked when TMDB finds nothing or doesn't answer (`omdbFilms.js`; at most 250 titles a day, because the key's 1,000 questions a day are also for posters). Only a film one of them knows, released in 2026, is shared, under the title it has there. A film shown at a festival in 2025 and in cinemas in 2026 counts; an old film shown again does not. Shared films are in the game under "Added by others" and among "20 more", never among the first twenty, and the 15 added most share Explore's places for new films. To take one off for everybody: `UPDATE year_list_films SET hidden = true WHERE movie_id = …`.

**Films on demand.** When fewer than three stored films match, the API runs one Wikidata search (labels and aliases in every script). Nobody waits for it when a stored film matches: the answer goes out with `more: true` and the app asks again a little later. It keeps the films whose names match the search, and stores them with title, year, original language, genres, IMDb id and every name (`server/lib/films/wikidataSearch.js`, `server/services/filmLookupService.js`). From then on those films come from the database like any other. It asks Wikidata's search and item API first and the slower query service only when that fails. Someone still typing sends nothing. Each search is sent at most once a month (after three days when it found nothing), identical searches share one request, and a rate limit pauses lookups. Imported films are numbered from one million, get a 5-60 popularity from how many Wikipedias cover them, and never join the daily ten. A catalog film found on Wikidata is linked to its Wikidata id rather than stored twice.

**Posters.** `node server/scripts/importPosters.js` keeps only posters on Wikimedia Commons that are free to reuse, with their licence and author: 22 public-domain classics so far, such as Casablanca, Psycho, Vertigo, Seven Samurai and Jaws. Modern posters belong to the studios and aren't free, so for every other film the server asks TMDB, then OMDb (`server/lib/films/tmdbPosters.js`, `omdbPosters.js`), keeps the link in `film_posters` and hands the picture on from its own address. TMDB is asked by IMDb id. A film without one, as most announced Indian films are, is looked up there by name, and its poster is taken only when name, language and year fit one film alone (a name of several words may go on with a subtitle there); otherwise the app keeps its typographic poster. Where nobody has a poster yet, they are asked again after three days. The links are looked up before anybody asks for the picture (`server/services/posterAheadService.js`): one server at a time, some 200 films every two minutes while people use the app, then twice a day. A film TMDB has no poster of, and that OMDb doesn't know or says nothing about, counts as one without, so that it never holds up the others; only five failures in a row end a round (TMDB is down). An address ends in the picture's width (`&w=185`, `342`, `500` or `780`), and the app asks for the one that is sharp in its place (`mobile/lib/posterSize.ts`). A poster from OMDb gives way to TMDB's after a month, and nothing of TMDB's is kept longer than six months. TMDB's free key is for an app that earns nothing: before TwoTickets charges money or shows ads it needs their written agreement, or `TMDB_POSTERS=off`. TMDB's logo and its sentence stand at the end of Settings (`mobile/app/settings.tsx`) and have to stay.

From these, every film gets a primary genre, language group, decade, and blockbuster and art-house flags (`server/lib/films/filmFeatures.js`).

**Seen and liked odds.** For every film the app estimates two things (`server/lib/films/filmStats.js`):
- **Seen:** how likely a film fan is to have seen it.
- **Liked:** how likely they liked it, if they saw it.

The estimates start from the catalog. Seen starts from popularity, the same way for every language: no cinema is the home one. Liked starts from the tags: canon films higher, divisive ones lower. Each real "liked", "didn't like" and "haven't seen" answer then moves them, from players wherever they are. So a film that turns out to be well known among players gets treated as well known.

The same odds measure how much an answer tells you about a person. A film everyone loves tells you little; a film that splits people tells you a lot.

## The daily ten

Everyone gets the same ten films each day, one from each "corner" of cinema:

| Slot | What it is |
|---|---|
| Crowd favourite | One almost every fan has seen and liked |
| New-ish | From the last few years |
| Dark side | Horror, thriller or crime |
| Cinema spotlight | Goes round the world's cinemas, one a day: Korean, Hindi, French, Japanese, Spanish & Portuguese, Tamil, Chinese, other European, Malayalam, Middle East & Africa, Telugu & Kannada, Southeast Asian, Bengali/Marathi/Punjabi |
| Director's pick | A film by a signature director, rotating: Nolan, Tarantino, Scorsese, Kubrick, Miyazaki, Bong, Lijo… |
| World cinema | A different region from the spotlight's, rotating: East Asia, Europe, South Asia, Latin America & Iberia, Middle East & Africa, Southeast Asia |
| Feel-good | Comedy, romance, musical or animation |
| Blockbuster | Franchises and big spectacle |
| Art house | Slow, bold, festival films (or "Divisive" when the day has none) |
| Hidden gem | The one most people haven't seen, and the only one allowed to be that obscure |

One day a week is a **face-off day**: the director and blockbuster slots become a pair shown side by side. Examples: Marvel vs DC, Nolan vs Villeneuve, Tarantino vs Scorsese, Ghibli vs Pixar, Lijo vs Dileesh.

**Rules every day:**
- no director or franchise twice
- at most five English films, at most three from any other region and two in any other language
- genres, languages and decades spread out
- only the hidden gem may be a film most people haven't seen
- a film rests 40 days before it comes back, and a director 14 days

**How a film wins its slot.** The hardest slots are filled first. Each candidate scores on four things:
- how well it fits the slot
- how much its answers tell us about people (films that split opinion score higher)
- how likely a fan is to have seen it
- how different it is from the films already chosen

A small seeded random factor keeps the days varied. If a slot can't be filled, it is honestly labelled "Wildcard". The day's set is saved once (`daily_sets`), so everyone, every challenge and the next day's picker see the same ten.

**Checked by simulation** (`node server/scripts/simulateDaily.js 365 --show 3`). Over a year on the real catalog:
- no rule was broken
- a fan has likely seen 7.2 of the 10 on average (never under 5.7)
- each day has about 8.5 genres, 6 languages and 6 decades
- 657 of the 887 films come up in a year

Code: `server/lib/films/dailyPicker.js` and `server/services/dailySetService.js`.

## Connection score (how alike two people's taste is)

1. **Picks lead.** Each person picks the two films they love most and the two they can't stand. Sharing a pick is the strongest sign; sharing a film you both can't stand counts a little more than sharing one you both love. Each shared pick sets a floor on the match: 1 → 75%, 2 → 85%, 3 → 91%, 4 → 95%. Picks by the same director or from the same franchise count partly. One person loving a film the other can't stand pulls the match down. **The floor gives way when the films you've both rated mostly disagree**, so one shared pick can't show 75% over a dozen disagreements.

   **Picks lead on day one, then the daily ten takes over.** As you both answer more films, what you answered counts more and the picks count less, but they always keep at least half their pull, so they stay the biggest single sign. The more films you both like and both dislike, the higher the match; steady disagreement brings even the same four picks down (94% on day one to 69% after a month of disagreeing on everything, against 9% for strangers who disagree as much).
2. **Agreement, weighted by surprise.** For each film both answered, agreeing or disagreeing counts by how unlikely it would be between two random fans:
   - Both loving The Godfather barely counts, because almost everyone does.
   - Both disliking it counts a lot.
   - Both loving a film that splits people counts a lot.
   - Disagreeing on a film everyone loves counts more than disagreeing on a divisive one.
3. **Stars.** If both logged the film in their diary, the gap between their stars shades the agreement: 8 and 9 are close, 8 and 3 are not.
4. **Seen or not.** Both having seen a rare film, or both not having seen a famous one, is a small sign of shared taste.
5. **Taste profile.** Each person's likes, dislikes and picks become a profile over genre, language and region, decade, director, franchise (from the hand-written facts, or recognised from the title for films added on demand: Marvel, DC, Bond, KGF, Fast & Furious…), the two lead stars, style (blockbuster, art house) and how mainstream it is. "Haven't seen" counts a little too, on cinema, franchise, director, star and style only: a Marvel-only fan who skips every subtitled film and a Nolan-only fan who does the same share that habit. Every cinema is treated the same way. This lets two people match before they've rated the same films, for example a Ghibli fan and a Shinkai fan, two Vijay fans, or two Marvel fans. It also gives the "why you match" reasons, like "You both like Rajinikanth films" or "You both like Korean cinema". The profile matters less as real shared films pile up. `server/tests/tastePersonas.test.js` checks it on five kinds of fan (Marvel-only, Nolan-only, Rajinikanth, world cinema, Korean cinema): each matches best with their own kind, and nobody is shut out.

Without picks the result starts at 50% ("strangers") and moves with the evidence. Along with the percentage it carries a cautious estimate and a confidence level (low, medium or high). The score is the same both ways.

**Checked by simulation** (`node server/scripts/evaluateMatching.js`). 360 simulated fans in six taste groups make their picks and play the real daily ten. The table shows the share of each fan's top-five matches who really share their taste (chance: 17%):

| Days played | One favourite (until 3 Dec 2026) | Two loved picks only | Now: two loved + two can't stand |
|---|---|---|---|
| 0 | 44% | 61% | 68% |
| 3 | 49% | 68% | 76% |
| 14 | 70% | 80% | 85% |
| 30 | 81% | 85% | 89% |

**Tested on every run** (`server/tests/matchingQuality.test.js`, about a second). A smaller simulated world checks the whole path: the score ranks alike people well above chance from day one; after a week the dating deck puts a member's most alike people in their first ten cards (about 38%, chance 8%); about 89% of members have a mutual match in their first ten cards; picks lead on day one and the daily answers take over as they pile up; nobody is left out of everyone's first ten; the score is the same both ways; and one shared pick doesn't show 75%+ over mostly disagreement. The test fails if matching quietly gets worse. It is still a simulation: real outcomes are on the admin insights page (match score vs. who actually chats).

**Known limit at scale.** The deck scores at most 300 eligible people per request: those who share your picks first, then the most recently active. Above 300, alike people who share no pick can be left unscored for that request; in a 360-fan simulation with a 100-person shortlist, about half of each fan's five most alike people were cut. Not an issue until there are more than 300 eligible people in an area.

Code: `server/lib/tasteMatch.js`.

## Dating deck (who you see next)

Dating is two-sided, so a good card is someone you'd like **and** who would like you back. Each person gets a value from five things:
- **Taste:** a draw from the connection estimate, rather than the bare number. A well-proven 85% usually comes first, but a promising 70% with little evidence sometimes jumps ahead. That way new and quiet members get seen, and the score keeps learning. The draw is fixed per viewer per day, so the deck doesn't reshuffle on every refresh.
- **Likely to like you back:** certain if they already liked you; otherwise based on how often they like people.
- **Active lately:** people active this week rank above people gone for a month.
- **Not flooded:** people already buried in unanswered likes are shown a bit less, which spreads attention across more profiles.
- **New this week:** a small lift, so newcomers get a first match early.

**Wildcards.** Every fifth card is someone picked at random from further down the deck, whatever their taste, cinema or country, and the card says so ("Wildcard: a different taste"). The count runs over all the cards you have answered, because the app asks for one card at a time. Taste leads, but anyone can meet anyone. With People open to anywhere by default (`DATING_COUNTRIES=*`), decks aren't limited to one country.

Code: `server/lib/deckRanking.js`.

## Sign-up and the top four

Everyone starts with the same button, Continue with Google. Whoever has an account is signed in; anyone new gets one screen (first name, filled in from Google; age, 18+, under 18 can't continue; the Terms and 18+ box) and then picks their top four: two films they love and two they can't stand. Country isn't asked. Accounts made before age was asked are asked for it when they turn on dates. Sign-in is Google for everyone; email and password log-in is for testers only, behind "Trouble signing in?" → "Tester login", and there is no email sign-up. An older account made with a password opens with Google when the email is the same: if that email was never confirmed, the old password, sessions and phones stop working. First they say what they watch: languages and genres, with All on from the start. With a choice, the films are the best known of those (`tastePicks`): chosen languages take turns, one film per franchise before its sequels, and when a language has few films of a genre its other films follow. With All, the top four are picked from a random mix of well-known films from every region (`server/lib/films/starterPicks.js`: 30 films, English-language 11, South Asia 8, East Asia 5, Europe 3, one each from Latin America, the Middle East & Africa and Southeast Asia; no director, franchise or lead star twice; ten at a time, a new mix when they run out) or from search. The step is one question per screen: first a page that explains the four (shared dislikes and differences matter as well as shared likes), then "A film you love", "Another film you love", "A film you can't stand", "Another film you can't stand", each with a heart or thumbs-down, then the four in two rows (loved, can't stand) to check before saving. Back undoes the last film. If the app closes before the four are saved, it comes back to them.

## Challenge links

1. After today's ten, a member taps **Challenge a friend** and shares the link (`/c/?code=ABCD2345`) anywhere: WhatsApp, Instagram, Telegram.
2. Whoever opens it rates the same ten in a browser. They need no account, and they don't see the sharer's answers until they finish.
3. They see their connection score.

| Answers | Counts as |
|---|---|
| Same answer, including both "haven't seen" | 1 |
| Liked vs didn't like | 0 |
| Seen vs haven't seen | 0.5 (not a clash of taste, just not shared yet) |

Films where people's answers usually vary count a little more. Identical answers are always **100%**, and anything else is at most 99%. The result shows:
- a verdict, from "Film soulmates" down to "Opposites attract?"
- every film side by side
- something to watch next

The sharer gets a notification and sees everyone who answered on their results card.

Code: `server/lib/challenge.js`, `server/services/challengeService.js` and `src/pages/ChallengePage.jsx`.

## Tuning

Every rule above is a named constant at the top of its file, such as how long films rest, the English cap or the profile's influence. After changing one, re-run the two scripts above and `npm test`.
