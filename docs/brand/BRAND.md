# TwoTickets brand

**Good movies. Better company.**

TwoTickets is a dating and social discovery app for people who love cinema. Instead of matching mainly through selfies
and generic bios, people connect through favourite films, watchlists, ratings, movie opinions and shared taste.

The brand should feel like an independent cinema, a premium lifestyle brand and a modern dating app at once:
sophisticated, playful and romantic without being cheesy.

Personality: cinematic, witty, nostalgic, intimate, youthful and inclusive.

(The app was called ReelMates until 1 December 2026. The GitHub repository keeps its old name, `letterboxd-dating-app`;
"Letterboxd" must never appear in the store listing or marketing.)

![Identity sheet](identity-sheet.png)

## 1. Identity

| Element | Rule |
|---|---|
| Name in sentences | **TwoTickets** (one word, two capitals) |
| Wordmark | **twotickets**, lowercase, Space Grotesk Bold, tight letter-spacing (−4%) |
| Symbol | Two overlapping cinema tickets (lilac behind, coral in front): two people coming together |
| Tagline | **Good movies. Better company.** (permanent; set in capitals with wide spacing when used as a strap line) |
| Store name | TwoTickets: Film Taste Match (Google Play) |

The wordmark, the twin-ticket symbol and the tagline are the permanent identity. Keep them the same on every final asset.

Logo files (all drawn by `node scripts/generate-brand-assets.mjs` from `scripts/brand/logo.mjs`):
- `logo-mark.png`: the ticket-buddies mark (the app icon's two tickets under a heart) on transparent, 1024 px, cut from `mobile/assets/splash-icon.png`; not drawn by the script
- `logo-mark.svg`: the older twin-ticket symbol, drawn by the script
- `logo-mark-on-midnight.svg`: symbol on the midnight background
- `logo-lockup.svg` / `logo-lockup.png`: symbol + wordmark
- `identity-sheet.png`: colours and type on one page
- App icon, Android adaptive icon, splash and favicons: `mobile/assets/`, `public/`

Do: give the symbol clear space of at least half a ticket's height; use it on Midnight Cinema or Classic Cream.
Don't: recolour the tickets, rotate them further, add outlines or shadows, or put the symbol on a busy photo.

### Colours

| Name | Hex | Use |
|---|---|---|
| Midnight Cinema | `#17151D` | Backgrounds, text on coral and lilac |
| Romantic Coral | `#FF715B` | The one loud colour: main buttons, likes, highlights, the front ticket |
| Classic Cream | `#F7EBDD` | Text on midnight, light backgrounds in print and campaigns |
| Dreamy Lilac | `#AC9BEE` | Second accent: "haven't seen", secondary highlights, the back ticket |

Accessibility: coral and lilac always carry midnight text or icons (6.7:1 and 7.5:1). White on coral is only 2.7:1, so
it is not used. Cream on midnight is 15:1. The full app palette (cards, muted text, error red, streak orange) is in
`mobile/lib/theme.ts` and `src/styles/tokens.css`.

### Type

| Typeface | Use |
|---|---|
| **Space Grotesk** (500–700) | The wordmark, headlines, numbers, buttons |
| **Inter** (400–700) | The app interface: body text, labels, form fields |
| **Playfair Display** (italic) | Editorial campaigns only (posters, Instagram quotes); not in the app |

All three are free Google Fonts (SIL Open Font License).

### "from Ariyoo" endorsement

TwoTickets is an Ariyoo product, so it carries a small company badge, the way an app says "from" its maker:

> from **[Ariyoo logo] Ariyoo**

- Where: the app's welcome screen and the bottom of Settings; the web landing page, taste-card and challenge pages; the
  Play feature graphic; account emails ("TwoTickets · from Ariyoo"); the Play developer name; the privacy policy and terms.
- Ariyoo is a brand, not a registered company (Dec 2026): legal texts name Amal Prasad as the person who runs the app, and
  the App Store seller name stays his until a company is registered.
- How: "from" in Inter, muted; the Ariyoo logo (purple `#6A00A5` "a" with the peach `#FC9745` inner "c") on a small cream
  tile so the purple stays readable on midnight; "Ariyoo" in Space Grotesk Bold, cream. Never larger than the TwoTickets
  wordmark, never on the app icon.
- Code: `mobile/components/ui/FromAriyoo.tsx`, `src/components/FromAriyoo.jsx`; logo files `mobile/assets/ariyoo-logo.png`,
  `public/ariyoo-logo.png` (from the company website's `assets/brand/logo-256.png`).

## 2. Taglines and slogans

| Line | Best use |
|---|---|
| Good movies. Better company. | Official brand tagline |
| Two tickets. One story. | Brand campaign |
| Find your favourite person. | Dating campaign |
| Every great love story starts somewhere. | Launch video |
| Your type is a film genre. | Social media |
| Same taste. Different hearts. | Compatibility feature |
| Less swiping. More cinema. | Product positioning |
| Find someone worth sharing popcorn with. | Instagram |
| Romance isn't dead. It's on your watchlist. | Viral campaign |
| Your next favourite movie might be a love story. | Promotional poster |
| Come for the movies. Stay for the person. | App Store marketing |
| Now casting your next love interest. | Dating campaign |

## 3. Social accounts (proposed, not registered)

- Preferred handle: **@twotickets.app** on Instagram, Threads, TikTok, X and YouTube where available.
  Back-ups: @twotickets, @gettwotickets, @jointwotickets, @twoticketsclub.
- Domains to check: twotickets.app, gettwotickets.com, jointwotickets.com.
- Handle, domain and trademark availability have **not** been checked. Check the trademark (India: IP India public
  search, class 9 and 45) before printing anything.

Instagram profile:

> **TwoTickets | Dating for Film Lovers** · App page
> 🎬 Dating for people who love movies.
> 🍿 Same taste. Real chemistry.
> 🎟️ Good movies. Better company.
> Coming soon.

Story highlights: Our Story · Matches · Movie Club · Launch · BTS

## 4. Instagram launch: the first nine posts

The first nine posts set up the idea, the look and the personality before pushing downloads. They alternate editorial
typography with the brand colours, so the grid reads as one piece.

| # | Post | Look |
|---|---|---|
| 1 | GOOD MOVIES. BETTER COMPANY. / twotickets. | Cream wordmark on midnight |
| 2 | What's your top four? / Your taste says a lot. | Coral background, midnight type |
| 3 | NOW CASTING: YOUR LOVE INTEREST. / Coming soon | Playfair italic on cream |
| 4 | Less swiping. More cinema. / A different kind of dating. | Lilac background |
| 5 | two tickets. / Two tickets. One story. | The twin-ticket symbol, large |
| 6 | POV: They love your favourite film. / It's a match. | Coral |
| 7 | Your watchlist. Your love life. / Find your kind. | Midnight |
| 8 | Sharing popcorn is a love language. / Agree? | Cream |
| 9 | THE NEXT GREAT LOVE STORY. / Starring you. | Cinematic photo, film grain, coral title |

### First post caption

> Some people fall in love at first sight.
>
> Others fall in love when they discover you have the same four favourite films. 🎬
>
> Introducing TwoTickets — a new way to meet people who love movies as much as you do.
>
> Less awkward conversations. More movie recommendations, shared watchlists, late-night film debates and genuine connections.
>
> Because every great story deserves a second character.
>
> 🎟️ Good movies. Better company.
>
> Coming soon.
>
> #TwoTickets #FilmLovers #MovieDating #CinemaLovers #FilmCommunity #MovieNight #Cinephile #DatingApp #ComingSoon

## 5. App Store marketing

- App name: **TwoTickets: Film Taste Match**
- Subtitle: **Find love through movies**
- Full listings: `docs/store/google-play/listing.md`, `docs/store/app-store/listing.md`
- Screenshot headlines: `docs/store/assets/README.md`

Description:

> Your next favourite person might love your favourite movie.
>
> TwoTickets is a dating and social discovery app built around a shared love of cinema. Discover people through their
> favourite films, explore shared cinematic tastes, start meaningful conversations and find someone to share your next
> movie night with.
>
> From casual moviegoers to serious cinephiles, there's a story waiting for everyone.
>
> Two tickets. One story. Yours.

## 6. Visual advertising

Three hero assets: (1) a professional logo and identity sheet, (2) a photorealistic cinema-date launch poster, and (3) a
playful dating campaign built around two people's shared favourite films. Use real cinematic lighting, subtle film
grain, bold editorial type and the coral-and-cream identity, never generic dating-app graphics (no hearts-and-swipes
stock art).

## 7. Keep claims honest

Marketing must match what the app does on the day it ships:

| Claim in the plan | In the app today |
|---|---|
| Match through films, taste compatibility | ✅ Daily ten, film personality, taste-match score, film friends, challenge links |
| Watchlists, ratings, film diary | ✅ |
| Dating | ⚠️ Built, but opens per country only after 50 men + 50 women join (no country open yet) |
| "Your favourite four" / "What's your top four?" | ✅ Now "your picks": two films you love most and two you can't stand, on every profile, dating card, comparison and taste card (Top Four from app 1.3.0; picks from Dec 2026) |
| Shared watchlists, "turn your watchlist into a date" | ✅ Films on both watchlists show when you compare with a friend or match; a match gets "Plan a movie night" (a ready-to-send chat message) |

Concept mockups (ratings, follower counts, QR codes, app screens, store badges) are illustrative and must not be
published as real.
