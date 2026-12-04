# What's left: TwoTickets

Where things stand on 4 December 2026, and what is still to do before the Play Store.

## Where we stand

| Area | State |
|---|---|
| Code | `main` at `dfde533` has all work to date. The working branch `claude/twotickets` is the same. GitHub tests pass on main. |
| Live server (Render) | Deploys from `main` with auto-deploy on. It was stuck on the 23 Nov version because every deploy since the rebrand failed. The Docker build fix is in, and the owner confirmed it is live. |
| Database (Supabase) | All migrations applied, including `20261203150000_film_picks_love_hate` (applied 4 Dec). 14 accounts. |
| App builds | Test APK from `dfde533`, signed with a throwaway key: testers only, not for Play. Download from [run 47348556965](https://github.com/prasadamal/letterboxd-dating-app/actions/runs/47348556965) until 18 Dec. |
| Play Store | No Google Play developer account yet. |
| Film data | TMDB is fine while the app is free. |

### Done recently

- **Picks:** two films you love most and two you can't stand. They lead matching on day one.
- **Matching:** the daily ten takes over more and more as people play, and picks always keep at least half their pull. One shared pick can't show 75%+ over plenty of disagreement. Details are in `docs/ALGORITHMS.md`.
- **Matching test:** `server/tests/matchingQuality.test.js` checks on simulated fans that alike people find and match each other. It runs with every `npm test`.
- **Search and catalog:** search any film (Wikidata on demand), search by director, actor, language or genre, and the catalog grew from 543 to 887 films.
- **App and admin:** floating tab bar, "Why you match" card, fixes from the screen-by-screen walkthrough, and the admin insights page.
- **Server:** the Docker build fix and security patches for two server packages.

## What's left

### Owner only (needs your accounts)

1. **Google Play developer account.** Sign up; approval takes a few days. Nothing can go on Play without it.
2. **Production build for Play.** Once the account exists: build with EAS (production profile, Play signing key), not the GitHub test build.
3. **Play Console listing.** Screenshots, description, data safety form, content rating and privacy policy link.
4. **Check the live server after each deploy.** This session's network can't reach `onrender.com`, so someone has to look: the Render Events tab shows the deploy, and searching for a film outside the catalog shows the new version is live.
5. **Before charging money or going big:** review TMDB's terms for commercial use.

### Engineering, when there are more members

6. **Deck shortlist above 300 people.** The deck scores at most 300 eligible people per request: those who share your picks first, then the most recently active. Above 300 in an area, alike people with no shared pick can be skipped. In a 360-fan simulation with a 100-person cutoff, about half of each fan's five most alike people were never scored. Fix this before an area passes 300 eligible people.
7. **Early exposure.** In a 360-fan simulation, 40 fans weren't in anyone's first ten cards on day one. The fairness factor only kicks in once likes pile up. Watch this with real members.
8. **Tune matching on real outcomes.** The match score is saved when two people match, and admin insights compares it with who starts chatting. Once there are a few hundred matches, fit the hand-set weights to what actually leads to chats.
9. **Pick rarity from members.** Shared picks are weighted by catalog popularity. With real picks, weight them by how many members picked the film.
10. **Nudge people to make picks.** People with no picks start at 50% with everyone. If picks are optional at sign-up, ask for them more strongly.

### Housekeeping

- 15 old branches from October and November still have commits that aren't on main. They are early versions that later work replaced, but look through them before deleting any.
- The old ReelMates APK workflow on `claude/reelmates-apk-build` has been replaced by `twotickets-apk-github.yml`.
