#!/usr/bin/env node
// The eight phone pictures for the Google Play listing, 1080 x 1920, into docs/store/google-play/screenshots/.
// They show the web version, which has the same screens as the app, with a made-up member. Nothing reaches the real
// server: play-sample.json holds what the server's own code answered for made-up people on a test machine. Outside
// pictures are blocked, so films show the app's own posters and no studio's artwork ends up in the listing.
//
//   cd mobile && npm run build:web && node scripts/serve-web.mjs &
//   node scripts/play-screenshots.mjs
//
// Needs Playwright, like mobile/scripts/web-smoke.mjs, and the Noto fonts Android uses (fonts-noto-core and
// fonts-noto-color-emoji on Ubuntu). Look at every picture before uploading it.
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const ORIGIN = 'http://localhost:4173'
const APP = `${ORIGIN}${(process.env.TWOTICKETS_WEB_BASE_URL || '/twotickets').replace(/\/$/, '')}/`
const API = 'https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1'
const OUT = new URL('../docs/store/google-play/screenshots/', import.meta.url).pathname
const sample = JSON.parse(readFileSync(new URL('./play-sample.json', import.meta.url), 'utf8'))

const seen = (text) => (page) => page.getByText(text).first().waitFor()
const tap = (name) => (page) => page.getByRole('button', { name }).first().click()
// Name, first screen, what to do there. The results come after today's ten are answered, so they have answers of their own.
const pictures = [
  ['1-today', 'home', [seen('Finish later')]],
  ['2-results', 'home', [seen('THE ROOM DISAGREED')], 'answered'],
  ['3-you', 'profile', [seen('World Cinema Nomad')]],
  ['4-compare', 'friends', [tap(/^Maya/), seen('Film soulmates')]],
  ['5-explore', 'discover', [seen('Editorial picks')]],
  ['6-top-10', 'top10', [seen('THE ODYSSEY')]],
  ['7-diary', 'home', [tap('Open your film diary'), seen('Perfect Days')]],
  ['8-people', 'dating', [seen('Count me in')]]
]

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
await Promise.all(pictures.map(async ([name, screen, steps, answered]) => {
  const context = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true, serviceWorkers: 'block', locale: 'en-IN', timezoneId: 'Asia/Kolkata' })
  await context.addInitScript((game) => {
    localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'sample', refreshToken: 'sample' }))
    localStorage.setItem('twotickets_swipe_hint_seen', '1') // the plain film card, without the first-time guide
    localStorage.setItem('twotickets_top10_2026', JSON.stringify(game))
  }, sample.top10)
  await context.route(/^https:\/\//, (route) => {
    const request = route.request()
    if (!request.url().startsWith(API)) return route.abort()
    const headers = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE' }
    const key = new URL(request.url()).pathname.replace('/api/v1', '')
    const answer = (answered && sample.answered[key]) || sample.answers[key]
    if (request.method() !== 'OPTIONS' && !answer) console.log(`${name}: no sample answer for ${request.method()} ${key}`)
    return route.fulfill({ status: answer || request.method() === 'OPTIONS' ? 200 : 404, headers, contentType: 'application/json', body: JSON.stringify(answer || {}) })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  await page.clock.setFixedTime(new Date(sample.time))
  await page.goto(`${APP}${screen}/`)
  for (const step of steps) await step(page)
  await page.waitForTimeout(1200) // cards and fonts settle
  // Android draws "serif" (Explore's titles) in Noto Serif; a browser on a computer would take Times.
  await page.evaluate(() => {
    for (const element of document.querySelectorAll('div, span')) if (getComputedStyle(element).fontFamily === 'serif') element.style.fontFamily = 'Noto Serif'
  })
  await page.screenshot({ path: `${OUT}${name}.png` })
  console.log(`saved ${name}.png`)
  await context.close()
}))
await browser.close()
