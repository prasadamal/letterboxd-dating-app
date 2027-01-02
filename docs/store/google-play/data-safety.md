# Google Play — Data safety (draft answers)

Use these when filling the Data safety form. Re-check them whenever the app starts collecting something new.

| Question | Answer |
|----------|--------|
| Collects or shares user data? | Collects: yes. Shares with third parties: **no** (processors acting for us don't count as sharing) |
| Data encrypted in transit | Yes (HTTPS) |
| Users can request deletion | Yes — **in the app** (Settings → Delete account) and by emailing support |
| Account deletion URL (required by Play) | https://ariyoo.app/legal/twotickets/delete-account/ (public page explaining in-app and email deletion) |

### Data types

| Play category → type | Collected | Optional? | Purpose |
|------|-----------|-----------|---------|
| Personal info → Email address | Yes | Required | Account management |
| Personal info → Name | Yes | Required | App functionality (profile) |
| Personal info → Other info (age, country, bio) | Yes | Age required at sign-up (18+, shown on the profile); country and bio optional | App functionality (matching) |
| Personal info → **Sexual orientation** | Yes | Optional (only if someone chooses to meet people) | App functionality (matching when People opens). Who you'd like to meet, next to your gender, can show it, and Play lists it as [a type of its own](https://developer.android.com/privacy-and-security/declare-data-use) |
| Personal info → Other info (gender) | Yes | Optional (only if someone chooses to meet people) | App functionality (matching when People opens) |
| Personal info → User IDs | Yes | Required | Account management |
| Photos and videos → Photos | Yes | Optional (needed for dating) | App functionality (profile photo) |
| Messages → Other in-app messages | Yes | Optional | App functionality (chat) |
| App activity → App interactions (ratings, likes, passes) | Yes | Required | App functionality (matching) |
| App activity → Other user-generated content (reports, diary notes, feedback) | Yes | Optional | App functionality; fraud prevention, security |
| App activity → In-app search history | Yes | Optional | App functionality: the words of a film search go to our server, which remembers those it passed on to Wikidata, TMDB or OMDb (also a title typed into "My top 10 of 2026"), without who searched |
| Device or other IDs | Yes | **Required** (Optional up to build 16, which has only the push token) | App functionality, Analytics. The random installation ID that every check for a quick update sends to Expo, and the push token if notifications are on. Once the owner sends news from the admin page (Send a notification), also tick **Developer communications**: Play's name for "news or notifications about the app or the developer" |
| App info and performance → Crash logs and diagnostics | Yes: the app sends its own error reports to our API (kind, short message, code location, app version, platform; no account details), kept in the API's logs. No Sentry or other crash service is used. From the first build with quick updates, Expo also gets the ID and error message of an update that failed to start. | Required | App functionality, Analytics |

Change the Device IDs answer in Play Console when the first build with quick updates (`docs/production/QUICK_UPDATES.md`)
goes out. The answers follow [Expo's own guide](https://docs.expo.dev/eas-update/store-privacy-declarations/).

Not collected: location, contacts, financial info, health, browsing history, advertising IDs.

### Security practices
- Data encrypted in transit
- Users can delete their account and data in the app
- Follows Play's Families policy: not applicable (18+ only)
