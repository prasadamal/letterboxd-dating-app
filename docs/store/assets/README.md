# Store screenshot & graphic assets

| Asset | Size | Notes |
|-------|------|--------|
| App icon | 1024×1024 PNG | `mobile/assets/icon.png`: the twin-ticket mark (lilac + coral tickets) on Midnight Cinema `#17151D` |
| Android adaptive icon | 512×512 PNGs | `mobile/assets/android-icon-*.png` (mark inside the 66% safe zone, midnight background, white monochrome) |
| Splash | 1024×1024 PNG | `mobile/assets/splash-icon.png` (mark over the lowercase `twotickets` wordmark) on `#17151D` |
| Google Play feature graphic | 1024×500 PNG | `feature-graphic.png`: "Good movies. Better company." with the mark |
| Android phone screenshots | 1080×1920 | `docs/store/google-play/screenshots/`, made by `node scripts/play-screenshots.mjs` |
| iPhone 6.9" | 1320×2868 | The Play scenes from the iPhone version, without "People" (`docs/store/app-store/listing.md`) |
| iPhone 6.3" | 1206×2622 | If App Store Connect asks for the medium size too |

All of the above are drawn by `node scripts/generate-brand-assets.mjs` from `scripts/brand/logo.mjs` (brand rules: `docs/brand/BRAND.md`).
Current screens for reference: `docs/design/preview/` (taken before the TwoTickets rebrand).

**Capture flow** (Android): build the web version, serve it and run the script; `scripts/play-screenshots.mjs` says how. It
needs no server and no account: the made-up member's answers are in `scripts/play-sample.json`.

Screenshot headlines (from the brand plan, in this order):
1. "Find your cinematic soulmate."
2. "Match through movies you love."
3. "Two you love. Two you can't stand." (screenshot: You tab, your picks)
4. "Discover your taste compatibility."
5. "Turn your watchlist into a date." (screenshot: compare screen, "On both your watchlists")
6. "Every match starts a new story."
