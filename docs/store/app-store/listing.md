# App Store: store listing

The same story as on Google Play (`docs/store/google-play/listing.md`): film-first, like a taste diary. Apple checks that
the listing matches the app (guideline 2.3.1), so it names only what works today. Meeting people and dates stay out of the
name, subtitle and keywords until they are open; the review notes (`REVIEW_NOTES.md`) explain them.

Never name other phones or their stores here or in the iPhone app (guideline 2.3.10).

## Name (30 characters max)
TwoTickets: Film Taste Match

## Seller
Amal Prasad. Apple shows the legal name on a personal developer account; "Ariyoo" needs a registered company (with a
D-U-N-S number). The description still says "TwoTickets is from Ariyoo."

## Subtitle (30 characters max)
Rate films, find film friends

## Promotional text (170 characters max)
Ten films a day, the same ten for everyone. Rate them, see how the crowd voted, and find out how your taste in films matches your friends'.

## Description
Your taste in films says a lot about you. TwoTickets turns it into a profile.

Sign up with Apple or Google, pick your top four (two films you love, two you can't stand) and you're in. Rate ten films a day from every corner of world cinema. Every rating builds your taste profile: the franchises, directors, stars and cinemas you keep coming back to, your film personality, and what you can't stand. Then see how your taste matches your friends', wherever they are.

WHAT YOU CAN DO
• Rate the daily ten: everyone gets the same 10 films a day. Loved it, didn't, seen it but so-so, or haven't seen it, and see how the crowd voted.
• Build your taste profile: your top four, and a film personality like Marvel Faithful, Nolan Devotee, Korean Cinema Loyalist or World Cinema Nomad.
• Explore and search: any film, director, actor, language or genre.
• Keep a film diary and a watchlist, or bring yours over from Letterboxd.
• Make film friends: add friends by code, compare your taste, and challenge anyone with a link.

TwoTickets is for every kind of film fan, everywhere: blockbusters and art house, Hollywood and Bollywood, Korean, Tamil, Japanese, French, Nigerian and Mexican cinema, animation, documentaries and more.

Two tickets. One story. Yours.

TwoTickets is from Ariyoo. You must be 18 or older to use TwoTickets.

Terms: https://ariyoo.app/legal/twotickets/terms/
Privacy: https://ariyoo.app/legal/twotickets/privacy/

## Keywords (100 characters max)
movie,cinema,diary,watchlist,rating,tracker,friends,quiz,personality,compare,cinephile,review,daily

(Words from the name and subtitle count already. Other apps' names are not allowed as keywords.)

## Addresses
- Support URL: https://ariyoo.app/support/
- Marketing URL: https://ariyoo.app/twotickets/
- Privacy policy URL: https://ariyoo.app/legal/twotickets/privacy/

App Privacy answers: as `docs/store/google-play/data-safety.md`. Apple lists sexual orientation under Sensitive Info.

## Category
Primary: Entertainment. Secondary: Lifestyle. (Social Networking or Lifestyle first only once meeting people is open.)

## Copyright
2026 Amal Prasad

## Age rating: 18+
TwoTickets is only for adults, so the answer has to end at 18+. Apple works out a rating from the questions; if it comes
out lower, choose **18+** where it offers a higher one.

| Question | Answer |
| --- | --- |
| Messaging and chat | Yes (film friends can chat) |
| User-generated content | Yes (names, bios, photos, chat) |
| Dating and relationships (asked since November 2026) | Yes: it is part of the app, and opens country by country |
| Shared location (asked since November 2026) | No: the app never asks for the location |
| Advertising, gambling, contests, loot boxes | No |
| Unrestricted web access | No |
| Violence, horror, sexual content, drugs, medical | None shown by the app itself (film titles and posters only) |

## App privacy (App Store Connect → App Privacy)
The same facts as Google Play's form (`docs/store/google-play/data-safety.md`). Nothing is used for tracking, and there
are no ads.

| Apple's data type | Linked to the person | Used for |
| --- | --- | --- |
| Contact info: name, email address | Yes | App functionality |
| Identifiers: user ID (also Apple's or Google's account ID) | Yes | App functionality |
| Identifiers: device ID (push token, if notifications are on) | Yes | App functionality |
| User content: photos (profile photo), messages, other content (ratings, diary, watchlist, bio, reports) | Yes | App functionality |
| Sensitive info: whom someone would like to meet (only if they turn on dates) | Yes | App functionality |
| Other data: age, gender and country, if given | Yes | App functionality |
| Usage data: product interaction (ratings, likes) | Yes | App functionality, Analytics (totals only) |
| Search history: the words of a film search (remembered without who searched) | No | App functionality |
| Diagnostics: crash data (error reports without account details) | No | App functionality |

Not collected: location, contacts, health, financial info, browsing history, advertising data.

## Screenshots
iPhone only (the app doesn't offer iPad). App Store Connect shows which sizes it wants when the pictures are added: 1320 × 2868
(6.9") is the large size, 1206 × 2622 (6.3") the medium one. The scenes are the ones on Google Play, from the iPhone
version: today's ten, how everyone voted, your taste profile, compare with a friend, Explore, your top 10, the film
diary. Leave out the eighth, "People: coming soon": Apple wants pictures of what works.

`TwoTickets iPhone check (simulator)` takes them at 1320 × 2868 when started for "pictures" (`mobile/e2e/ios/store-pictures.sh`),
with made-up people; they are in the folder `store` of its results.
The set of 30 December 2026 is complete: Actions page, run 52663580867, `ios-results`. GitHub keeps it for 14 days; after that, start the run again.
