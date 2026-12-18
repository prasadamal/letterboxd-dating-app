#!/usr/bin/env node
// Draws the web version's launch pictures into public/ from the app's own artwork. Run it again only when the
// logo changes (the results are committed):
//
//   node scripts/make-web-images.mjs        (needs Playwright, like scripts/web-smoke.mjs)
//
// - icons/splash.png: the logo and name for the launch screen in index.html (#tt-splash).
// - icons/icon-maskable-512.png: the Home Screen icon for Android, which cuts icons into circles and other
//   shapes; the tickets sit inside the middle 80% so nothing is cut off.
// - splash/apple-splash-<width>x<height>@<scale>.png: iPhone launch screens, one per screen size. iPhone shows
//   the one that fits while the app opens from the Home Screen; without them it shows a blank white screen.
//   They draw the launch screen with the same rules as index.html, so the picture doesn't move when the page
//   takes over. scripts/build-web.mjs adds a <link> for each file here.
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const root = new URL('..', import.meta.url).pathname
const pub = join(root, 'public')
const BG = '#17151D'
// Portrait screen sizes in points and their scale: every iPhone that runs a current iOS, and older sizes.
const IPHONES = [
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
  [430, 932, 3], // 14 Pro Max, 15 Plus / Pro Max, 16 Plus
  [420, 912, 3], // Air
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [428, 926, 3], // 12 / 13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 13, 14, 16e
  [375, 812, 3], // X, XS, 11 Pro, 12 / 13 mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [414, 736, 3], // 6 / 7 / 8 Plus
  [375, 667, 2], // 6 / 7 / 8, SE (2nd and 3rd)
  [320, 568, 2] // SE (1st)
]

const dataUrl = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`
const logo = dataUrl(join(root, 'assets/splash-icon.png'))
const icon = dataUrl(join(root, 'assets/icon.png'))

const browser = await chromium.launch()

async function draw(html, { width, height, scale = 1, transparent = false }, out) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
  await page.setContent(`<!doctype html><html><body style="margin:0">${html}</body></html>`)
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
  await page.screenshot({ path: out, omitBackground: transparent })
  await page.close()
  console.log(out.slice(root.length))
}

mkdirSync(join(pub, 'icons'), { recursive: true })
await draw(`<img src="${logo}" style="display:block;width:480px;height:480px">`, { width: 480, height: 480, transparent: true }, join(pub, 'icons/splash.png'))
await draw(
  `<div style="width:512px;height:512px;background:${BG};display:flex;align-items:center;justify-content:center"><img src="${icon}" style="width:410px;height:410px"></div>`,
  { width: 512, height: 512 },
  join(pub, 'icons/icon-maskable-512.png')
)

// Same layout as #tt-splash in index.html.
const splash = dataUrl(join(pub, 'icons/splash.png'))
const splashDir = join(pub, 'splash')
rmSync(splashDir, { recursive: true, force: true })
mkdirSync(splashDir)
for (const [w, h, s] of IPHONES) {
  await draw(
    `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:${BG}"><img src="${splash}" style="width:56vw;max-width:240px;height:auto"></div>`,
    { width: w, height: h, scale: s },
    join(splashDir, `apple-splash-${w}x${h}@${s}.png`)
  )
}
await browser.close()
console.log(`${readdirSync(splashDir).length} iPhone launch screens`)
