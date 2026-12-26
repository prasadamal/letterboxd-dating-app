---
name: whats-left
description: Update the "what's left" document (WHATS_LEFT.md) with the current status, upcoming features and what to do before releasing, very concisely. Use when the owner asks what is left, or to update the what's left doc or launch checklist.
---

Update `WHATS_LEFT.md` so the owner can read it in a minute and know what to do next. Keep its headings and order.

1. **Check, don't remember.** The document may be out of date. For every line you keep or write, look at the source:
   - `git log origin/main`, the first entries in `CHANGELOG.md`, and the open pull requests on GitHub
   - the version in `mobile/app.json`, and the newest Expo builds if an Expo tool is connected
   - `supabase/migrations/`: a file in the repository is not proof that it ran on the live database
   - the live server's `/api/v1/health` and https://ariyoo.app/twotickets/, if this session can reach them
   If you can't check something from here, keep the line and add "(not checked on <date>)". Never guess that a step is done.
2. **Write it very concisely**, in plain words, with today's date:
   - **Current status**: what is live, what is merged but not live, what is still in a pull request.
   - **Before releasing**: only what is still to do, in order. Say which steps need the owner's accounts and which Claude can do.
   - **Upcoming features**: one line each, only ones the owner asked for or that are already in a pull request.
   - Delete finished steps instead of ticking them off. The git history keeps them.
3. **Look for another branch that edits it.** If an open pull request already changes `WHATS_LEFT.md`, say so and ask whether to update it there.
4. Reply with at most five lines: what changed in the document, and the one thing the owner should do next.

Change only this document. Don't merge, publish, build or deploy as part of this.
