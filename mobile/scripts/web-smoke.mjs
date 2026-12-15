#!/usr/bin/env node
// Browser test of the web version (dist-web/), on an iPhone-sized Safari engine (WebKit) and an
// Android-sized Chrome engine. The TwoTickets API is replaced by canned answers, so nothing reaches the
// real server or the real Google. Screenshots go to web-smoke/.
//
//   node scripts/serve-web.mjs &   then   node scripts/web-smoke.mjs
// Needs Playwright (the web workflow installs it; it is not a project dependency).
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, devices, webkit } from 'playwright'

const BASE = (process.env.TWOTICKETS_WEB_BASE_URL || '/kando').replace(/\/$/, '')
const ORIGIN = process.env.TWOTICKETS_WEB_ORIGIN || 'http://localhost:4173'
const APP = `${ORIGIN}${BASE}/`
const API = 'https://reelmates-api-kshi.onrender.com/api/v1'
const OUT = 'web-smoke'
mkdirSync(OUT, { recursive: true })

const user = {
  id: 'u-test', email: 'film.fan@example.com', name: 'Asha', age: 27, city: 'Kochi', country: 'India', gender: null,
  bio: '', hobbies: [], avatar_url: '', loved: [], hated: [], dating_enabled: false, google_connected: true,
  referral_code: 'ASHA42', streak: { current: 0, best: 0 }, prompts: [], topFilms: [], hatedFilms: []
}
const films = [
  { id: 1, title: 'Drishyam', year: 2013, genres: ['Thriller'], origin_language: 'ml' },
  { id: 2, title: 'Kumbalangi Nights', year: 2019, genres: ['Drama'], origin_language: 'ml' },
  { id: 3, title: 'Spirited Away', year: 2001, genres: ['Animation'], origin_language: 'ja' }
]
const platform = { datingOpen: false, apiVersion: '1.2.0', minMobileVersion: '1.0.0', recommendedMobileVersion: '1.0.0' }

// A fake Google ID token: only the app's nonce check reads it (the fake API below accepts anything).
function fakeIdToken(nonce) {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${part({ alg: 'RS256', kid: 'test' })}.${part({ nonce, email: user.email, sub: '123' })}.sig`
}

async function run(name, browserType, device) {
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device] })
  const page = await context.newPage()
  const errors = []
  const unmocked = new Set()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`) })
  let signedIn = false

  // The fake API. Unknown calls answer an empty list/object so screens show their empty states.
  await context.route(`${API}/**`, async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/api/v1', '')
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': ORIGIN }, body: JSON.stringify(body) })
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE' } })
    if (path.startsWith('/health')) return json(200, { ok: true })
    if (path === '/auth/me') return signedIn ? json(200, { user, platform }) : json(401, { message: 'Sign in' })
    if (path === '/auth/google') {
      const body = route.request().postDataJSON() || {}
      if (!body.profile) return json(404, { message: 'No TwoTickets account for this Google account yet.', code: 'NEEDS_SIGNUP', email: user.email, name: 'Asha' })
      signedIn = true
      return json(201, { token: 'test-access', refreshToken: 'test-refresh', user: { ...user, name: body.profile.name }, platform, isNew: true })
    }
    if (path.startsWith('/platform')) return json(200, platform)
    // What the Today, Explore and You tabs load, in the shapes the app expects.
    if (path === '/movies/daily') return json(200, { number: 1, movies: films.slice(0, 3) })
    if (path === '/movies/daily/results') return json(404, { message: 'Nothing rated yet' })
    if (path === '/friends') return json(200, { friends: [], myCode: 'ASHA42' })
    if (path === '/movies/watchlist') return json(200, { films: [] })
    if (path === '/movies/top' || path === '/movies/search') return json(200, { films, nextOffset: null })
    if (path === '/challenges/today') return json(200, { challenge: null })
    if (path === '/users/taste-stats') return json(404, { message: 'Not enough ratings yet' })
    unmocked.add(`${route.request().method()} ${path}`)
    return json(200, {})
  })
  // Google's page: instead of Google, send the pop-up straight back to the app's callback with a token.
  await context.route('https://accounts.google.com/**', async (route) => {
    const u = new URL(route.request().url())
    const back = `${u.searchParams.get('redirect_uri')}#state=${u.searchParams.get('state')}&id_token=${fakeIdToken(u.searchParams.get('nonce'))}`
    return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><script>location.replace(${JSON.stringify(back)})</script>` })
  })
  // Posters, fonts and other outside files aren't needed for the test.
  await context.route(/^https:\/\/(image\.tmdb\.org|img\.omdbapi\.com|m\.media-amazon\.com|.*\.supabase\.co)\//, (route) => route.abort())

  const shot = (n) => page.screenshot({ path: `${OUT}/${name}-${n}.png` })
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await shot(`FAILED-${label.replace(/\W+/g, '-')}`).catch(() => undefined)
      // The screenshots can't always be fetched, so say in the log what the screen showed.
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\nAPI calls answered with empty data: ${[...unmocked].join(', ')}\n${errors.join('\n')}`)
    }
  }
  console.log(`${name} (${device})`)

  await step('opens the welcome screen at the app address', async () => {
    await page.goto(APP)
    await page.getByText('Find your people.').waitFor({ timeout: 60_000 })
    if (!page.url().startsWith(`${ORIGIN}${BASE}/`)) throw new Error(`left the app address: ${page.url()}`)
    await shot('1-welcome')
  })
  await step('page is set up for the Home Screen', async () => {
    const meta = await page.evaluate(() => ({
      manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href'),
      touchIcon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'),
      capable: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content'),
      viewport: document.querySelector('meta[name="viewport"]')?.getAttribute('content')
    }))
    if (meta.manifest !== `${BASE}/manifest.json`) throw new Error(`manifest ${meta.manifest}`)
    if (meta.touchIcon !== `${BASE}/icons/apple-touch-icon.png`) throw new Error(`touch icon ${meta.touchIcon}`)
    if (meta.capable !== 'yes' || !meta.viewport.includes('viewport-fit=cover')) throw new Error(JSON.stringify(meta))
    const manifest = await (await page.request.get(`${ORIGIN}${BASE}/manifest.json`)).json()
    if (manifest.start_url !== `${BASE}/` || manifest.scope !== `${BASE}/`) throw new Error(JSON.stringify(manifest))
    for (const icon of manifest.icons) if (!(await page.request.get(`${ORIGIN}${icon.src}`)).ok()) throw new Error(`missing ${icon.src}`)
  })
  await step('log-in screen offers Google and email', async () => {
    await page.getByText('I already have a ticket').click()
    await page.getByText('Continue with Google').waitFor()
    await page.getByPlaceholder('Email').waitFor()
    await shot('2-login')
  })
  await step('Google on the log-in screen opens Google, then asks the new member a few questions', async () => {
    const popupPromise = page.waitForEvent('popup')
    await page.getByText('Continue with Google').click()
    const popup = await popupPromise
    await popup.waitForEvent('close', { timeout: 30_000 }).catch(() => undefined)
    await page.getByPlaceholder('Your first name').waitFor({ timeout: 30_000 })
    await shot('3-signup-name')
  })
  await step('sign-up questions work with the keyboard and taps', async () => {
    await page.getByPlaceholder('Your first name').fill('Asha')
    await page.getByText('Continue', { exact: true }).click()
    await page.getByPlaceholder('Age').fill('27')
    await page.getByText('Continue', { exact: true }).click()
    await page.getByPlaceholder('Country').fill('India')
    await page.getByText('Continue', { exact: true }).click()
    await page.getByText('Films, friends and maybe someone special').click()
    await page.getByText('Continue', { exact: true }).click()
    // Picking "Man" must not choose who to show: the member picks that themselves.
    await page.getByText('Man', { exact: true }).click()
    await page.waitForTimeout(300)
    const preChecked = await page.getByRole('checkbox', { checked: true }).count()
    if (preChecked) throw new Error(`"Show me" was filled in for them (${preChecked} checked)`)
    await page.getByText('Women', { exact: true }).click()
    await page.getByText('Continue', { exact: true }).click()
    await page.getByText('Save your taste').waitFor()
    await shot('4-signup-account')
  })
  await step('Google creates the account and the app opens', async () => {
    await page.getByRole('checkbox').click()
    const popupPromise = page.waitForEvent('popup')
    await page.getByText('Continue with Google').click()
    await popupPromise
    await page.getByText('Add a photo').waitFor({ timeout: 30_000 })
    await page.getByText('Skip for now').click()
    await page.getByText('Today').first().waitFor({ timeout: 30_000 })
    await page.waitForTimeout(2500)
    await shot('5-home')
  })
  await step('tabs open without a crash', async () => {
    for (const tab of ['Explore', 'You']) {
      await page.getByText(tab, { exact: true }).last().click()
      await page.waitForTimeout(2000)
      await shot(`6-tab-${tab}`)
    }
    if (await page.getByText('Something went wrong').count()) throw new Error('error screen shown')
  })
  await step('a reload keeps the screen and the sign-in', async () => {
    const before = new URL(page.url()).pathname
    await page.reload()
    await page.waitForTimeout(4000)
    const after = new URL(page.url()).pathname
    if (after !== before) throw new Error(`reload moved from ${before} to ${after}`)
    if (await page.getByText('Find your people.').count()) throw new Error('signed out after reload')
    await shot('7-after-reload')
    console.log(`    ${before} → ${after}`)
  })
  await step('settings open and alerts show as browser dialogs', async () => {
    await page.goto(`${APP}settings/`)
    await page.getByText('Delete account').first().waitFor({ timeout: 30_000 })
    await shot('8-settings')
    let dialog = ''
    page.once('dialog', async (d) => {
      dialog = d.message()
      await d.dismiss()
    })
    await page.getByText('Delete account').first().click()
    await page.waitForTimeout(1500)
    if (!dialog.includes('permanently deletes')) throw new Error(`no confirm dialog (${dialog})`)
  })

  // Console lines (the fake API's "not found" answers, blocked posters) are only clues; a crash is a failure.
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  writeFileSync(`${OUT}/${name}-api-calls.txt`, [...unmocked].sort().join('\n') + '\n')
  await browser.close()
}

await run('iphone-safari', webkit, 'iPhone 15')
await run('android-chrome', chromium, 'Pixel 7')
console.log('Web smoke test passed')
