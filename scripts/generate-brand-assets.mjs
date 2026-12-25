#!/usr/bin/env node
// Draws every TwoTickets logo file from scripts/brand/logo.mjs: app icon, Android adaptive icon layers, splash,
// favicons, the Play feature graphic and the brand sheet. SVG files are written directly; PNGs are rendered with
// Playwright's Chromium (npm i -D playwright, or a global install) using the fonts in mobile/node_modules.
//   node scripts/generate-brand-assets.mjs            (all of them)
//   node scripts/generate-brand-assets.mjs link.png   (only the pictures whose name has these words)
// Set PLAYFAIR_TTF=/path/PlayfairDisplay_700Bold_Italic.ttf for the editorial line on the brand sheet.
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'
import { execSync } from 'child_process'
import { BRAND, markSvgBody } from './brand/logo.mjs'

const root = process.cwd()
const out = (p) => path.join(root, p)
const font = (pkg, file) => out(`mobile/node_modules/@expo-google-fonts/${pkg}/${file.split('_').slice(1).join('_').replace('.ttf', '')}/${file}`)

const fonts = {
  grotesk: font('space-grotesk', 'SpaceGrotesk_700Bold.ttf'),
  groteskMedium: font('space-grotesk', 'SpaceGrotesk_500Medium.ttf'),
  inter: font('inter', 'Inter_400Regular.ttf'),
  interSemi: font('inter', 'Inter_600SemiBold.ttf'),
  playfair: process.env.PLAYFAIR_TTF || ''
}

const fontFaces = () =>
  [
    ['Space Grotesk', fonts.grotesk, 700],
    ['Space Grotesk', fonts.groteskMedium, 500],
    ['Inter', fonts.inter, 400],
    ['Inter', fonts.interSemi, 600],
    ['Playfair Display', fonts.playfair, 700]
  ]
    .filter(([, file]) => file && fs.existsSync(file))
    .map(([family, file, weight]) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/ttf;base64,${fs.readFileSync(file).toString('base64')})}`)
    .join('')

const { midnight, coral, cream, lilac } = BRAND

// The "from Ariyoo" company badge (docs/brand/BRAND.md): "from", the Ariyoo logo on a cream tile, "Ariyoo".
const ariyooLogo = `data:image/png;base64,${fs.readFileSync(out('mobile/assets/ariyoo-logo.png')).toString('base64')}`
const fromAriyoo = (x, y, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">
  <text x="0" y="16" fill="#B4A9A6" font-family="Inter" font-size="16">from</text>
  <rect x="42" y="0" width="24" height="24" rx="6" fill="${cream}"/>
  <image href="${ariyooLogo}" x="46" y="4" width="16" height="16"/>
  <text x="74" y="17.5" fill="${cream}" font-family="Space Grotesk" font-weight="700" font-size="18">Ariyoo</text></g>`

// The mark placed in a size x size canvas at a given scale (1 = the 512 drawing fills the canvas).
const placed = (size, scale, options) => {
  const s = (size / 512) * scale
  const offset = (size - 512 * s) / 2
  return `<g transform="translate(${offset} ${offset}) scale(${s})">${markSvgBody(options)}</g>`
}

const svg = (w, h, body, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}${body}</svg>`

const wordmark = (x, y, size, colour = cream, anchor = 'start') =>
  `<text x="${x}" y="${y}" fill="${colour}" text-anchor="${anchor}" font-family="Space Grotesk" font-weight="700" font-size="${size}" letter-spacing="${-size * 0.04}">twotickets</text>`

// Logo files people can reuse anywhere (fonts as text: open them where Space Grotesk is installed).
const lockup = svg(1200, 400, `<g transform="translate(40 40) scale(0.625)">${markSvgBody({ id: 'lk' })}</g>${wordmark(400, 236, 132)}`, midnight)

const files = {
  'docs/brand/logo-mark.svg': svg(512, 512, markSvgBody({ id: 'm' })),
  'docs/brand/logo-mark-on-midnight.svg': svg(512, 512, markSvgBody({ id: 'm' }), midnight),
  'docs/brand/logo-lockup.svg': lockup
}

const banner = `<circle cx="836" cy="250" r="236" fill="${lilac}" opacity="0.08"/>
  <g transform="translate(72 66) scale(0.11)">${markSvgBody({ id: 'g1' })}</g>${wordmark(136, 108, 34)}
  <text x="72" y="236" fill="${cream}" font-family="Space Grotesk" font-weight="700" font-size="66" letter-spacing="-2.4">Good movies.</text>
  <text x="72" y="308" fill="${coral}" font-family="Space Grotesk" font-weight="700" font-size="66" letter-spacing="-2.4">Better company.</text>
  <text x="72" y="368" fill="#B4A9A6" font-family="Inter" font-size="23">Meet people through the films you love.</text>
  ${fromAriyoo(72, 420, 1.1)}
  <g transform="translate(600 40) rotate(4 210 210) scale(0.82)">${markSvgBody({ id: 'g2' })}</g>`

const only = process.argv[2] || ''
const W = (w, h) => ({ w, h })
const renders = [
  // App icon: full-bleed midnight square (iOS rounds the corners itself).
  { file: 'mobile/assets/icon.png', ...W(1024, 1024), svg: svg(1024, 1024, placed(1024, 0.9, { id: 'i' }), midnight), opaque: true },
  // Android adaptive icon: the system crops to the middle 66%, so the mark stays inside it.
  { file: 'mobile/assets/android-icon-foreground.png', ...W(512, 512), svg: svg(512, 512, placed(512, 0.7, { id: 'f' })) },
  { file: 'mobile/assets/android-icon-background.png', ...W(512, 512), svg: svg(512, 512, '', midnight), opaque: true },
  { file: 'mobile/assets/android-icon-monochrome.png', ...W(432, 432), svg: svg(432, 432, placed(432, 0.7, { id: 'mo', back: '#fff', front: '#fff' })) },
  // Splash: mark over the wordmark, on the midnight splash background.
  {
    file: 'mobile/assets/splash-icon.png',
    ...W(1024, 1024),
    svg: svg(1024, 1024, `<g transform="translate(192 150) scale(1.25)">${markSvgBody({ id: 's' })}</g>${wordmark(512, 860, 150, cream, 'middle')}`)
  },
  { file: 'mobile/assets/favicon.png', ...W(48, 48), svg: svg(48, 48, placed(48, 1.05, { id: 'fa' }), midnight), opaque: true },
  { file: 'public/favicon.png', ...W(64, 64), svg: svg(64, 64, placed(64, 1.05, { id: 'fw' })) },
  { file: 'public/apple-touch-icon.png', ...W(180, 180), svg: svg(180, 180, placed(180, 0.9, { id: 'at' }), midnight), opaque: true },
  // docs/brand/logo-mark.png is the ticket-buddies mark (from the app icon art), not drawn here, so it isn't overwritten.
  { file: 'docs/brand/logo-lockup.png', ...W(1200, 400), svg: lockup, opaque: true },
  { file: 'mobile/assets/brand-mark.png', ...W(192, 192), svg: svg(192, 192, placed(192, 1.08, { id: 'bm' })) },
  // Google Play feature graphic.
  { file: 'docs/store/assets/feature-graphic.png', ...W(1024, 500), opaque: true, svg: svg(1024, 500, banner, midnight) },
  // The same for a link shared in a chat (public/index.html), in the shape chat apps show.
  {
    file: 'mobile/public/icons/link.png',
    ...W(1200, 630),
    opaque: true,
    svg: svg(1200, 630, `<g transform="translate(0 22) scale(1.171875)">${banner}</g>`, midnight)
  },
  // One-page identity sheet for designers and the founder.
  {
    file: 'docs/brand/identity-sheet.png',
    ...W(1600, 1000),
    opaque: true,
    svg: svg(
      1600,
      1000,
      `<g transform="translate(80 70) scale(0.5)">${markSvgBody({ id: 'id' })}</g>${wordmark(360, 230, 112)}
       <text x="364" y="290" fill="${lilac}" font-family="Space Grotesk" font-weight="500" font-size="30" letter-spacing="6">GOOD MOVIES. BETTER COMPANY.</text>
       ${[
         ['Midnight Cinema', midnight, cream],
         ['Romantic Coral', coral, midnight],
         ['Classic Cream', cream, midnight],
         ['Dreamy Lilac', lilac, midnight]
       ]
         .map(
           ([name, hex, ink], i) => `<g transform="translate(${80 + i * 370} 400)">
             <rect width="340" height="220" rx="28" fill="${hex}" stroke="rgba(247,235,221,0.25)" stroke-width="${hex === midnight ? 2 : 0}"/>
             <text x="26" y="166" fill="${ink}" font-family="Space Grotesk" font-weight="700" font-size="30">${name}</text>
             <text x="26" y="200" fill="${ink}" font-family="Inter" font-size="22" opacity="0.8">${hex}</text></g>`
         )
         .join('')}
       <text x="80" y="720" fill="${cream}" font-family="Space Grotesk" font-weight="700" font-size="56" letter-spacing="-1.5">Space Grotesk: brand and headlines</text>
       <text x="80" y="790" fill="#E4D8CB" font-family="Inter" font-size="34">Inter: the app interface, buttons, body text and labels.</text>
       <text x="80" y="880" fill="${coral}" font-family="Playfair Display, Georgia, serif" font-weight="700" font-style="italic" font-size="52">Two tickets. One story.</text>
       <text x="80" y="930" fill="#A0959A" font-family="Inter" font-size="22">Playfair Display: editorial campaigns only.</text>`,
      midnight
    )
  }
]

for (const [file, content] of Object.entries(files).filter(([file]) => file.includes(only))) {
  fs.mkdirSync(path.dirname(out(file)), { recursive: true })
  fs.writeFileSync(out(file), content)
  console.log('wrote', file)
}

const require = createRequire(import.meta.url)
let playwright
try {
  playwright = require('playwright')
} catch {
  const globalRoot = execSync('npm root -g').toString().trim()
  playwright = require(path.join(globalRoot, 'playwright'))
}

const browser = await playwright.chromium.launch()
const page = await browser.newPage()
const faces = fontFaces()
for (const r of renders.filter((r) => r.file.includes(only))) {
  await page.setViewportSize({ width: r.w, height: r.h })
  await page.setContent(`<style>${faces}html,body{margin:0;background:transparent}</style>${r.svg}`)
  await page.evaluate(() => document.fonts.ready)
  fs.mkdirSync(path.dirname(out(r.file)), { recursive: true })
  await page.screenshot({ path: out(r.file), omitBackground: !r.opaque, clip: { x: 0, y: 0, width: r.w, height: r.h } })
  console.log('rendered', r.file)
}
await browser.close()
