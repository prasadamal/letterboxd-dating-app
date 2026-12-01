# Store screenshot & graphic assets

| Asset | Size | Notes |
|-------|------|--------|
| App icon | 1024×1024 PNG | `mobile/assets/icon.png`: the twin-ticket mark (lilac + coral tickets) on Midnight Cinema `#17151D` |
| Android adaptive icon | 512×512 PNGs | `mobile/assets/android-icon-*.png` (mark inside the 66% safe zone, midnight background, white monochrome) |
| Splash | 1024×1024 PNG | `mobile/assets/splash-icon.png` (mark over the lowercase `twotickets` wordmark) on `#17151D` |
| Google Play feature graphic | 1024×500 PNG | `feature-graphic.png`: "Good movies. Better company." with the mark |
| Android phone screenshots | ≥1080×1920 | Today, Daily results, You (personality), Explore, Match, Chats |
| iPhone 6.7" | 1290×2796 | Same flows |
| iPhone 6.5" | 1242×2688 | Optional second set |

All of the above are drawn by `node scripts/generate-brand-assets.mjs` from `scripts/brand/logo.mjs` (brand rules: `docs/brand/BRAND.md`).
Current screens for reference: `docs/design/preview/` (taken before the TwoTickets rebrand).

**Capture flow**
1. Run API + `cd mobile && npx expo start`
2. Open on device/emulator
3. Screenshot each tab

Screenshot headlines (from the brand plan, in this order):
1. "Find your cinematic soulmate."
2. "Match through movies you love."
3. "Your favourite four. Your personality." (only once profiles show four favourites; today a profile has one favourite film)
4. "Discover your taste compatibility."
5. "Turn your watchlist into a date." (only once the shared watchlist / "plan it" idea is built)
6. "Every match starts a new story."
