#!/usr/bin/env node
// Google Play phone screenshots of the web build (the same screens as the phone app), 1080 x 1920 (9:16),
// with sample data from a fake API: no real member's data, nothing reaches the real server.
//   node scripts/serve-web.mjs &   then   node scripts/play-screenshots.mjs
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = (process.env.TWOTICKETS_WEB_BASE_URL || '/twotickets').replace(/\/$/, '')
const ORIGIN = 'http://localhost:4173'
const APP = `${ORIGIN}${BASE}/`
const API = 'https://reelmates-api-kshi.onrender.com/api/v1'
const OUT = 'play-screenshots'
mkdirSync(OUT, { recursive: true })

const film = (id, title, year, genre, language) => ({ id, title, year, genres: [genre], origin_language: language, poster_url: null, tags: [], myRating: null })
const deck = [
  film(101, 'Before Sunrise', 1995, 'Romance', 'English'),
  film(102, 'Parasite', 2019, 'Thriller', 'Korean'),
  film(103, 'Spirited Away', 2001, 'Animation', 'Japanese'),
  film(104, 'Inception', 2010, 'Sci-Fi', 'English'),
  film(105, 'Kumbalangi Nights', 2019, 'Drama', 'Malayalam'),
  film(106, 'Amélie', 2001, 'Romance', 'French'),
  film(107, 'City of God', 2002, 'Crime', 'Portuguese'),
  film(108, 'Paddington 2', 2017, 'Comedy', 'English'),
  film(109, 'RRR', 2022, 'Action', 'Telugu'),
  film(110, 'The Godfather', 1972, 'Crime', 'English')
]
const editorial = [
  ...deck.slice(0, 6),
  film(111, 'La La Land', 2016, 'Musical', 'English'),
  film(112, 'Your Name', 2016, 'Animation', 'Japanese'),
  film(113, 'Roma', 2018, 'Drama', 'Spanish'),
  film(114, 'Oppenheimer', 2023, 'Drama', 'English'),
  film(115, 'Everything Everywhere All at Once', 2022, 'Sci-Fi', 'English'),
  film(116, 'Pather Panchali', 1955, 'Drama', 'Bengali'),
  film(117, 'Avengers: Endgame', 2019, 'Action', 'English'),
  film(118, 'The Lunchbox', 2013, 'Romance', 'Hindi'),
  film(119, 'Dark Knight', 2008, 'Action', 'English')
]
const user = {
  id: 'u-sample', email: 'sample@example.com', name: 'Asha', age: 27, city: '', country: '', gender: null,
  bio: '', hobbies: [], avatar_url: '', dating_enabled: false, google_connected: true, referral_code: 'ASHA42',
  streak: { current: 6, best: 12 }, prompts: [], taste_card_public: false,
  topFilms: [deck[0], deck[2]], hatedFilms: [editorial[16], deck[3]], loved: [101, 103], hated: [117, 104]
}
const platform = { datingOpen: false, apiVersion: '1.2.0', minMobileVersion: '1.0.0', recommendedMobileVersion: '1.0.0' }

async function fakeApi(context, signedIn) {
  await context.route(`${API}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const json = (status, body) =>
      route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': ORIGIN }, body: JSON.stringify(body) })
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE' } })
    }
    if (path.startsWith('/health')) return json(200, { ok: true })
    if (path === '/auth/me') return signedIn ? json(200, { user, platform }) : json(401, { message: 'Sign in' })
    if (path.startsWith('/platform')) return json(200, platform)
    if (path === '/movies/daily') return json(200, { number: 82, movies: deck })
    if (path === '/movies/daily/results') return json(404, { message: 'Nothing rated yet' })
    if (path === '/friends') return json(200, { friends: [], myCode: 'ASHA42' })
    if (path === '/movies/editorial' || path === '/movies/top' || path === '/movies/search') return json(200, { films: editorial, nextOffset: null })
    if (path === '/movies/watchlist') return json(200, { films: [] })
    if (path === '/challenges/today') return json(200, { challenge: null })
    if (path === '/challenges/three/films') return json(200, { films: editorial.slice(0, 9).map((f) => ({ ...f, answer: 'love' })) })
    if (path === '/challenges/three') return json(200, { challenges: [] })
    if (path === '/users/taste-stats') return json(404, { message: 'Not enough ratings yet' })
    return json(200, {})
  })
  await context.route(/^https:\/\/(image\.tmdb\.org|img\.omdbapi\.com|m\.media-amazon\.com|.*\.supabase\.co|accounts\.google\.com)\//, (route) => route.abort())
}

const browser = await chromium.launch()
const phone = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' }
const shot = async (page, name) => {
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log(`saved ${OUT}/${name}.png`)
}

// Signed out: the welcome and the movie-half hook.
{
  const context = await browser.newContext(phone)
  await fakeApi(context, false)
  const page = await context.newPage()
  await page.goto(APP)
  await page.getByText('Find your people.').waitFor({ timeout: 60_000 })
  await shot(page, '1-welcome')
  await page.getByRole('button', { name: 'Let’s go!' }).click()
  await page.getByText('Watched it twice.').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(5000) // the four chat bubbles come in one by one
  await shot(page, '2-movie-half')
  await context.close()
}

// Signed in (sample member): Today, Explore, People, the friend challenge.
{
  const context = await browser.newContext(phone)
  await fakeApi(context, true)
  await context.addInitScript(() => {
    localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'sample', refreshToken: 'sample' }))
    localStorage.setItem('twotickets_swipe_hint_seen', '1') // the plain ticket card, without the first-time guide
  })
  const page = await context.newPage()
  await page.goto(`${APP}home`)
  await page.getByText('Today', { exact: true }).first().waitFor({ timeout: 60_000 })
  await shot(page, '3-today')
  await page.getByText('Explore', { exact: true }).last().click()
  await page.getByText('Editorial picks').waitFor({ timeout: 15_000 })
  await shot(page, '4-explore')
  await page.getByText('People', { exact: true }).last().click()
  await page.getByText('Want the longer version?').waitFor({ timeout: 15_000 })
  await shot(page, '5-people')
  await page.getByRole('button', { name: 'Send a friend challenge' }).click()
  await page.getByText('0 of 3 picked').waitFor({ timeout: 15_000 })
  const tiles = page.getByRole('checkbox')
  for (const i of [0, 2, 4]) await tiles.nth(i).click()
  await page.getByText('3 of 3 picked').waitFor({ timeout: 5_000 })
  await shot(page, '6-friend-challenge')
  await context.close()
}
await browser.close()
