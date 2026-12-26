# Working on state transitions

Read `docs/state-machines/README.md` before changing a user flow. It records transition ownership, guards, regression coverage and unresolved risks. `docs/state-machines/source-index.json` provides searchable source evidence; it is a candidate census, not semantic proof of completeness.

- Keep server authorization, hello limits, token rotation and persisted formats authoritative. Preserve both `/api` and `/api/v1` contracts and prior release-hardening work.
- Use small typed states or pure reducers for coupled flags. Keep independent form fields/toggles local; add no framework solely to model simple state.
- Scope async results to account, resource and request. Use a synchronous guard for duplicate mutations; React state alone does not lock same-tick callbacks.
- Preserve drafts on failure, show recovery, distinguish partial completion from success, and do not automatically retry non-idempotent mutations.
- For changed flows, update the inventory and add meaningful regression tests for failure/overlap/stale results when relevant. Regenerate `node scripts/state-index.mjs` and verify `node scripts/state-index.mjs --check`.
- Before pushing, run `node scripts/check.mjs` (allow it 5 minutes; it usually takes about two). It runs what CI runs: state index, server and app tests, types, lint, builds, and the web version in a real browser. It lists any part it could not run, such as Safari; CI runs those, so wait for CI before calling a web change done. A Stop hook asks for the check when code changed; in a cloud session with more than one repository that hook doesn't run, so run the check yourself. Native changes also require matching Expo docs and device validation. Existing `mobile/AGENTS.md` applies.
- Google Play builds are Expo (EAS) builds, made from `mobile` with `npx eas-cli build -p android --profile production`. `twotickets-apk-github.yml` makes test APKs without Expo.
- What is left before launch lives in `WHATS_LEFT.md`. `/whats-left` updates it.
- Do not log credentials or private message contents for transition diagnostics. Keep existing production release gates; passing tests does not certify a launch.
