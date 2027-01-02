#!/usr/bin/env node
// Browser test of the web version (dist-web/), on an iPhone-sized Safari engine (WebKit), an Android-sized
// Chrome engine, and Firefox on a phone and a computer. The TwoTickets API is replaced by canned answers, so
// nothing reaches the real server or the real Google. Screenshots go to web-smoke/.
//
//   node scripts/serve-web.mjs &   then   node scripts/web-smoke.mjs
// Needs Playwright (the web workflow installs it; it is not a project dependency).
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { strToU8, zipSync } from 'fflate'
import { chromium, devices as playwrightDevices, firefox, webkit } from 'playwright'

const BASE = (process.env.TWOTICKETS_WEB_BASE_URL || '/twotickets').replace(/\/$/, '')
const ORIGIN = process.env.TWOTICKETS_WEB_ORIGIN || 'http://localhost:4173'
const APP = `${ORIGIN}${BASE}/`
const API = 'https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1'
const OUT = 'web-smoke'
mkdirSync(OUT, { recursive: true })
// Playwright has no phone with Firefox: this is one, with touch, a phone's size and the name Firefox gives on Android.
// The two settings make it say "finger", not "mouse", as it does on a phone (the app goes to Google in the same tab there).
const devices = {
  ...playwrightDevices,
  'Firefox phone': {
    ...playwrightDevices['Desktop Firefox'],
    userAgent: 'Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0',
    viewport: { width: 412, height: 839 }, screen: { width: 412, height: 915 }, deviceScaleFactor: 2.625, hasTouch: true
  }
}
const FINGER = { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 }
const firefoxPhone = { launch: (options) => firefox.launch({ ...options, firefoxUserPrefs: FINGER }) }
// WEB_SMOKE_PART=2/3 runs every third flow, starting with the second, so three runs side by side cover them all
// (scripts/check.mjs does this). A flow without the `mine()` line runs in every part.
const [part, parts] = (process.env.WEB_SMOKE_PART || '1/1').split('/').map(Number)
let flows = 0
const mine = () => flows++ % parts === part - 1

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
// The sign-up's random global mix (GET /movies/starter-picks).
const starterFilms = [
  { id: 11, title: 'Avengers: Endgame', year: 2019, genres: ['Action'], origin_language: 'English' },
  { id: 12, title: 'Parasite', year: 2019, genres: ['Thriller'], origin_language: 'Korean' },
  { id: 13, title: 'Inception', year: 2010, genres: ['Sci-Fi'], origin_language: 'English' },
  { id: 14, title: 'Jailer', year: 2023, genres: ['Action'], origin_language: 'Tamil' },
  { id: 15, title: 'Amélie', year: 2001, genres: ['Romance'], origin_language: 'French' },
  { id: 16, title: 'City of God', year: 2002, genres: ['Crime'], origin_language: 'Portuguese' }
]
const moreFilms = Array.from({ length: 24 }, (_, i) => ({ id: 101 + i, title: `Film ${i + 1}`, year: 2000 + i, genres: ['Comedy'], origin_language: 'Hindi' }))
const listFilms = [...moreFilms.slice(0, 22), { id: 90, title: 'Kathanar', year: 2027, genres: ['Horror'], origin_language: 'Malayalam', upcoming: { on: '2027-04-14' } }].map((f) => ({ ...f, poster_url: `${API}/posters/f${f.id}.jpg?s=Ab_-123456789012&w=780` }))
const posterOf = (f) => `${API}/posters/f${f.id}.jpg?s=Ab_-123456789012&w=780`
const guestFilms = moreFilms.slice(0, 10).map((f) => ({ ...f, poster_url: posterOf(f), community: { votes: 20, likedPercent: 70 } }))
// A poster from our server: a plain coloured picture.
const POSTER = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="780" height="1170"><rect width="780" height="1170" fill="#345"/><circle cx="390" cy="585" r="300" fill="#e76"/></svg>')
// The longest name a personality can have, with a level.
const longBadge = { key: 'region', name: 'Southeast Asian Cinema Explorer', emoji: '🧳', colors: ['#023E8A', '#FF6D00'], level: { key: 'film-buff', name: 'Film Buff', emoji: '🎓', finish: 'gold' } }
const platform = { datingOpen: false, apiVersion: '1.2.0', minMobileVersion: '1.0.0', recommendedMobileVersion: '1.0.0' }

// A fake Google ID token: only the app's nonce check reads it (the fake API below accepts anything).
function fakeIdToken(nonce) {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${part({ alg: 'RS256', kid: 'test' })}.${part({ nonce, email: user.email, sub: '123' })}.sig`
}

// The app's own question boxes (lib/webDialog.ts): hands over the words of each one that opens.
async function onQuestion(page, heard) {
  await page.exposeFunction('__question', heard)
  await page.addInitScript(() => {
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const node of addedNodes) {
        const box = node.nodeType === 1 && node.querySelector('[role=alertdialog]')
        if (box) window.__question(box.innerText)
      }
    }).observe(document, { childList: true, subtree: true })
  })
}
const question = (page) => page.getByRole('alertdialog')

// The fake API. Unknown calls answer an empty object so screens show their empty states.
// What the server says about the day's films, in the line above the poster.
const daySlots = [{ slot: 'crowd', label: 'Crowd favourite', note: 'Most film fans have seen this one.' }, { slot: 'gem', label: 'Hidden gem', note: 'Most people haven’t seen this one.' }, { slot: 'world', label: 'World cinema: Japanese' }]

async function mockApi(context, state) {
  const unmocked = new Set()
  const site = state.site ?? ORIGIN // the address the pages come from: the browser gives an answer to no other

  // What the pages asked the server lately and what came of it, for reading why a step failed.
  const began = Date.now()
  const log = (state.log = [])
  const noted = (what) => (request) => {
    if (!request.url().startsWith(API) || request.url().includes('/posters/')) return
    log.push(`${((Date.now() - began) / 1000).toFixed(2)} ${what} ${request.method()} ${request.url().slice(API.length)}${what === 'failed' ? ` (${request.failure()?.errorText})` : ''}`)
    if (log.length > 40) log.shift()
  }
  context.on('request', noted('asked'))
  context.on('requestfinished', noted('answered'))
  context.on('requestfailed', noted('failed'))

  await context.route(`${API}/**`, async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(new URL(API).pathname, '')
    if (route.request().method() !== 'OPTIONS') state.asked?.push(path)
    // "no-store", as the real server says with every answer.
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': site, 'Cache-Control': 'no-store' }, body: JSON.stringify(body) })
    // The host answers in the server's place this many times. It doesn't name our website, so the browser tells the app only
    // that the request failed.
    if (state.turnAway > 0) {
      state.turnAway -= 1
      return route.fulfill({ status: 503, contentType: 'application/json', headers: { 'sb-error-code': 'BOOT_ERROR' }, body: '{"code":"BOOT_ERROR","message":"Function failed to start (please check logs)"}' })
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': site, 'Access-Control-Allow-Headers': 'authorization,content-type,x-region', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE' } })
    if (path.startsWith('/posters/')) {
      state.posters?.push(`${path.slice(9)} ${url.searchParams.get('w')}`)
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'Cache-Control': 'public, max-age=2592000, immutable' }, body: POSTER })
    }
    if (path.startsWith('/health')) return json(200, { ok: true })
    if (path === '/notifications/web-key') return json(200, { publicKey: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url') })
    // The four films picked at sign-up come back with the account, as from the real server.
    const pickOf = (id) => starterFilms.find((f) => f.id === id)
    const me = { ...user, topFilms: (state.picks?.loved || []).map(pickOf), hatedFilms: (state.picks?.hated || []).map(pickOf), ...state.member }
    if (path === '/auth/me') return state.signedIn ? json(200, { user: me, platform: { ...platform, ...state.platform } }) : json(401, { message: 'Sign in' })
    if (path === '/auth/google') {
      const body = route.request().postDataJSON() || {}
      state.googleCalls = [...(state.googleCalls || []), body.profile ? 'join' : 'sign in']
      // Google's answer, an hour old: our server no longer takes it.
      if (state.expired) {
        state.expired = false
        return json(401, { message: 'Google sign-in could not be verified. Try again.', code: 'GOOGLE_TOKEN_INVALID' })
      }
      if (state.returning) {
        state.signedIn = true
        return json(200, { token: 'test-access', refreshToken: 'test-refresh', user, platform })
      }
      if (!body.profile) return json(404, { message: 'No TwoTickets account for this Google account yet.', code: 'NEEDS_SIGNUP', email: user.email, name: 'Asha' })
      state.profiles = [...(state.profiles || []), body.profile]
      state.signedIn = true
      return json(201, { token: 'test-access', refreshToken: 'test-refresh', user: { ...user, name: body.profile.name }, platform, isNew: true })
    }
    if (path === '/auth/login') {
      const body = route.request().postDataJSON() || {}
      if (body.password !== 'right-password') return json(401, { message: 'Wrong email or password' })
      state.signedIn = true
      return json(200, { token: 'test-access', refreshToken: 'test-refresh', user, platform })
    }
    if (path.startsWith('/platform')) return state.noStatus ? json(500, { message: 'Could not load platform status' }) : json(200, { ...platform, ...state.platform })
    // Meet people: who the member says they are, and the deck once it is open (runMeet).
    if (path === '/users/profile' && route.request().method() === 'PUT') {
      const body = route.request().postDataJSON()
      state.saves = [...(state.saves || []), body]
      if (state.saveFails) {
        state.saveFails = false
        return json(503, { message: 'The server is waking up. Try again.' })
      }
      state.member = { ...state.member, ...(body.gender ? { gender: body.gender } : {}), ...(body.interestedIn ? { interested_in: body.interestedIn } : {}), ...('datingEnabled' in body ? { dating_enabled: body.datingEnabled } : {}) }
      return json(200, { user: { ...user, ...state.member } })
    }
    if (path === '/dating/deck') {
      if (state.deck === 'no photo') return json(403, { message: 'Finish your profile first', code: 'PROFILE_INCOMPLETE' })
      return json(200, { profile: state.deck?.[0] || null, meta: { remainingInPool: state.deck?.length || 0 } })
    }
    if (path === '/dating/swipe') {
      const { targetId, action } = route.request().postDataJSON()
      // Someone who left after their card had loaded: the server's own words for it.
      if (state.gone === targetId) {
        state.deck = state.deck.filter((p) => p.id !== targetId)
        return json(400, { message: 'This person isn’t available right now.' })
      }
      state.swipes = [...(state.swipes || []), `${action} ${targetId}`]
      state.deck = state.deck.filter((p) => p.id !== targetId)
      return json(200, { ok: true, matched: action === 'like' })
    }
    // A long chat (runStamps): the first page, what came since, and a message of our own.
    if (state.chat && path === '/messages/u-friend') {
      const since = url.searchParams.get('since')
      return json(200, { chatUnlocked: true, hasEarlier: false, messages: since ? state.chat.filter((m) => m.created_at >= since) : state.chat })
    }
    if (state.chat && path === '/messages' && route.request().method() === 'POST') {
      const message = { id: 9000 + state.chat.length, from_user_id: user.id, to_user_id: 'u-friend', text: route.request().postDataJSON().text, created_at: new Date().toISOString(), read_at: null }
      state.chat.push(message)
      return json(201, { message })
    }
    // The film stamps: the one that is close, and the ones pinned for others.
    if (path === '/users/next-stamp') return json(200, state.nextStamp || { stamp: null, near: [] })
    if (path === '/users/stamp-pins') {
      state.pins = route.request().postDataJSON().keys
      if (state.pinsFail) return json(503, { message: 'Pinning stamps isn’t ready yet. Your best three show for now.' })
      return json(200, { pins: state.pins, shown: [] })
    }
    // A friend's chat, and a chat link with an id that doesn't exist.
    if (path === '/messages/u-friend') return json(200, { chatUnlocked: true, hasEarlier: false, messages: [{ id: 1, from_user_id: 'u-friend', to_user_id: user.id, text: 'See you at the 7pm show', created_at: '2026-12-15T10:00:00.000Z', read_at: null }] })
    if (path === '/messages/u-friend/starters') return json(200, { starters: [] })
    if (path === '/messages/no-such-person') return json(404, { message: 'Not found' })
    // Ben: nothing rated alike, two films split, and a film he loves that this member never answered.
    if (path === '/friends/compare/u-ben') {
      const none = { sharedLoved: [], sharedHated: [], bothWatchlist: [], sharedTopIds: [], sharedBottomIds: [], reasons: [] }
      return json(200, {
        ...none, person: { id: 'u-ben', name: 'Ben', personality: longBadge }, myPersonality: { key: 'director', name: 'Nolan Devotee', emoji: '🎬', colors: ['#2C2A4A', '#907AD6'], level: null }, score: 38, scored: true, sharedCount: 0, conflicts: 2, theirFavorite: null, myFavorite: null,
        highlights: { bothLoved: null, split: null, nextWatch: { id: 1, mine: null, theirs: 'love', film: films[0], forWhom: 'you' } },
        watchTogether: { forYou: ['Drishyam (2013)'], forThem: [] }
      })
    }
    if (path.startsWith('/friends/compare/')) return json(404, { message: 'Not found' })
    // Shared links: a challenge and a taste card that don't exist (the screens say so, no sign-in asked).
    if (path.startsWith('/public/challenges/') || path.startsWith('/public/taste/')) return json(404, { message: 'Not found' })
    // What the Today, Explore and You tabs load, in the shapes the app expects.
    // The ten for someone without an account, and the same ten once they are in (runTry).
    if (path === '/public/daily') return json(200, { number: 1, movies: guestFilms })
    if (path === '/movies/daily' && state.saved) return json(200, { number: 1, movies: guestFilms.filter((f) => !state.saved.some((a) => a.id === f.id)) })
    if (path === '/movies/daily') return state.away ? route.abort() : json(200, { number: state.number || 1, movies: state.results ? [] : (state.daily || films).slice(0, 3).map((f, i) => ({ ...f, slot: daySlots[i] })) })
    if (path === '/movies/daily/results') return state.results ? json(200, { results: state.results }) : json(404, { message: 'Nothing rated yet' })
    // Someone used this member's friend code: a request until it is accepted.
    if (path === '/friends' && route.request().method() === 'POST') return json(201, { friendId: 'u-cara', status: 'requested' })
    if (path === '/friends/u-ben/accept') {
      state.ben = 'friend'
      return json(200, { friendId: 'u-ben', status: 'friends' })
    }
    if (path === '/friends') {
      const ben = { id: 'u-ben', name: 'Ben', photo_url: null, personality: longBadge }
      return json(200, { friends: state.ben === 'friend' ? [{ ...ben, score: 82, scored: true, sharedCount: 4 }] : [], requests: state.ben === 'asked' ? [ben] : [], sent: 0, myCode: 'ASHA42' })
    }
    // Film lists (runLists): off unless the run has them, as on the real server.
    if (path.startsWith('/lists')) {
      if (!state.lists) return json(404, { message: 'Not found', code: 'NOT_FOUND' })
      const method = route.request().method()
      const code = path.slice('/lists/'.length)
      const whole = ({ code, title, ids, by, mine, out }) => ({
        code, url: `${APP}list/?code=${code}`, title, by, mine: Boolean(mine && state.signedIn), ...(state.signedIn && !mine ? { ownerId: 'u-nila' } : {}),
        films: ids.map((id) => ({ ...listFilms.find((f) => f.id === id), ...(out === id && mine ? { justOut: true, upcoming: undefined } : {}) }))
      })
      const card = (list) => ({ code: list.code, title: list.title, by: list.mine ? null : list.by, count: list.ids.length, films: whole(list).films.slice(0, 3) })
      if (method === 'POST' || method === 'PUT') {
        const { title, movieIds } = route.request().postDataJSON()
        if (state.listFails) {
          state.listFails = false
          return json(400, { message: 'Please use a different title.', code: 'TITLE_BLOCKED' })
        }
        const kept = state.lists.find((list) => list.code === code)
        const list = kept || { code: 'NEWW2222', by: 'Asha', mine: true }
        Object.assign(list, { title, ids: movieIds })
        if (!kept) state.lists.unshift(list)
        return json(method === 'POST' ? 201 : 200, { list: whole(list) })
      }
      if (method === 'DELETE') {
        state.lists = state.lists.filter((list) => list.code !== code)
        return json(200, { ok: true })
      }
      if (path === '/lists') return json(200, { mine: state.lists.filter((l) => l.mine).map(card), friends: state.lists.filter((l) => !l.mine).map(card) })
      const list = state.lists.find((one) => one.code === code)
      return list ? json(200, { list: whole(list) }) : json(404, { message: 'This list isn’t there any more.', code: 'NOT_FOUND' })
    }
    if (path === '/movies/watchlist') return json(200, { films: [] })
    if (path === '/movies/diary') return state.diary === 'fails' ? json(500, { message: 'Not now' }) : json(200, state.diary || { entries: [], rated: [] })
    if (state.lists && /^\/movies\/\d+\/diary$/.test(path)) {
      const entry = { id: 'logged', film: listFilms.find((f) => f.id === Number(path.split('/')[2])), ...route.request().postDataJSON() }
      state.diary = { entries: [entry], rated: [] }
      return json(201, { entry })
    }
    if (state.lists && path === '/movies/top') return json(200, { films: listFilms, nextOffset: null })
    if (path === '/movies/top' || path === '/movies/search' || path === '/movies/editorial') return json(200, { films, nextOffset: null })
    if (path === '/challenges/three/films') return json(200, { films: films.map((f) => ({ ...f, answer: 'love' })) })
    if (path === '/challenges/three') return json(200, { challenges: [] })
    if (path === '/challenges/today') return json(200, { challenge: null })
    if (path === '/users/taste-stats') return state.stats ? json(200, { stats: state.stats }) : json(404, { message: 'Not enough ratings yet' })
    if (path === '/movies/starter-picks') {
      state.taste = url.search
      return json(200, { films: url.searchParams.get('languages') ? [...starterFilms, ...moreFilms] : starterFilms })
    }
    if (path === '/users/film-picks' && route.request().method() === 'PUT') {
      state.picks = route.request().postDataJSON()
      return json(200, { user: { ...user, topFilms: state.picks.loved.map(pickOf), hatedFilms: state.picks.hated.map(pickOf) } })
    }
    if (path === '/users/avatar') {
      const photo = Buffer.from(route.request().postDataJSON()?.imageBase64 || '', 'base64')
      // The real server's limit (server/routes/users.js).
      if (photo.length > 2_500_000) return json(400, { message: 'Image too large (max 2.5MB)', code: 'FILE_TOO_LARGE' })
      state.photo = photo
      return json(200, { user })
    }
    // An answer about a film. Taking it back can be made to wait (state.undoWaits), as on a slow connection.
    if (/^\/movies\/\d+\/rate$/.test(path)) {
      if (state.saved && route.request().method() === 'POST') {
        const id = Number(path.split('/')[2])
        await new Promise((resolve) => setTimeout(resolve, 600))
        if (state.refuse === id) {
          state.refuse = null
          return json(500, { message: 'Something went wrong' })
        }
        state.saved.push({ id, reaction: route.request().postDataJSON().reaction })
        return json(200, { previous: null })
      }
      if (route.request().method() === 'DELETE' && state.undoWaits) await new Promise((resolve) => setTimeout(resolve, state.undoWaits))
      return json(200, { previous: null })
    }
    if (path === '/movies/import/letterboxd') {
      state.imported = route.request().postDataJSON()
      return json(200, { result: { rated: 1, liked: 1, disliked: 0, logged: 0, watchlisted: 0, notFound: [], notFoundCount: 0 } })
    }
    unmocked.add(`${route.request().method()} ${path}`)
    return json(200, {})
  })
  // Google's page: instead of Google, send the pop-up (on a phone, the app itself) straight back to the app's callback with a token.
  // state.google: 'waits' stays on its page; 'cut off' takes a few seconds, in a window of its own (see runGoogleWindow).
  await context.route('https://accounts.google.com/**', async (route) => {
    const u = new URL(route.request().url())
    const back = `${u.searchParams.get('redirect_uri')}#state=${u.searchParams.get('state')}&id_token=${fakeIdToken(u.searchParams.get('nonce'))}`
    const go = `setTimeout(() => location.replace(${JSON.stringify(back)}), ${state.google === 'cut off' ? 5000 : 0})`
    const headers = state.google === 'cut off' ? { 'Cross-Origin-Opener-Policy': 'same-origin' } : {}
    return route.fulfill({ status: 200, contentType: 'text/html', headers, body: `<!doctype html><title>Choose an account</title><script>${state.google === 'waits' ? '' : go}</script>` })
  })
  // Posters, fonts and other outside files aren't needed for the test. Supabase's /functions/ is the API, answered above.
  await context.route(/^https:\/\/((image\.tmdb\.org|img\.omdbapi\.com|m\.media-amazon\.com)\/|.*\.supabase\.co\/(?!functions\/))/, (route) => route.abort())

  return unmocked
}

// The offline helper (service worker) is blocked in the runs that use the fake API: once it controls a page,
// Safari's engine (WebKit) sends the page's requests past Playwright's routing, so a fake sign-in reached the
// real server. The helper is checked in a session of its own below, and in full by the offline run.
const MOCKED = { serviceWorkers: 'block' }

// Safari's engine writes a red console line for every call that is still open when its page is left, and Playwright reports
// that line as an error of the page. The app asks for the launch status each time a guest opens it (lib/platform.tsx), so a run
// that goes straight on to the next page cuts that one call off now and then. To the app a cut-off call looks like a server
// that didn't answer, so it asks for the server's health (send in lib/api.ts), and leaving the page cuts that off as well.
// The app expects both, and only these two are let through: the same line about any other address still fails the run, and
// the step "opening the app asks for each thing once" fails if the health is asked for without a reason.
const CUT_OFF = /\/api\/v1\/(platform\/status|health) due to access control checks\.$/
const crashed = (errors) => (e) => { if (!CUT_OFF.test(e.message)) errors.push(`pageerror: ${e.message}`) }

// For questions with an async answer (what the offline helper has stored): Playwright's waitForFunction takes
// the unanswered promise for a yes and doesn't wait at all.
async function until(page, ask, arg) {
  const end = Date.now() + 30_000
  while (!(await page.evaluate(ask, arg))) {
    if (Date.now() > end) throw new Error('still not so after 30 seconds')
    await page.waitForTimeout(100)
  }
}

async function run(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`) })
  // On a tester's phone the pop-up showed Google's page at computer size, a tiny box. Phones get no pop-up.
  page.on('popup', () => errors.push('pageerror: Google opened in a pop-up on a phone'))
  const state = { signedIn: false }
  const unmockedCalls = await mockApi(context, state)
  const unmocked = unmockedCalls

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
    await page.locator('#tt-splash').waitFor({ state: 'detached', timeout: 5_000 })
    await shot('1-welcome')
  })
  await step('the welcome screen has two ways in: today\'s films without an account, or Google', async () => {
    const buttons = await page.getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') || b.textContent))
    if (JSON.stringify(buttons) !== JSON.stringify(['Swipe today’s films', 'Continue with Google', 'Trouble signing in?'])) throw new Error(`buttons: ${buttons.join(', ')}`)
  })
  await step('the welcome screen fits on small phones too: the phone apps are coming, and nothing is cut off or lies on the name', async () => {
    const own = page.viewportSize()
    for (const [width, height] of [[320, 568], [360, 640], [390, 664], [own.width, own.height]]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(300)
      const seen = await page.evaluate(() => {
        const box = (el) => el && el.getBoundingClientRect().toJSON()
        const text = (words) => [...document.querySelectorAll('div, span')].find((el) => el.childElementCount === 0 && el.textContent === words && el.offsetParent)
        return { stores: box(text('Coming soon to Google Play and the App Store')), last: box(text('Ariyoo')), name: box(text('twotickets')), film: box(text('🙈')?.parentElement) }
      })
      const size = `${width}x${height}: ${JSON.stringify(seen)}`
      if (!seen.stores || !seen.last || !seen.name) throw new Error(`missing at ${size}`)
      if (seen.stores.height > 22 || seen.stores.left < 0 || seen.stores.right > width) throw new Error(`the stores' line isn't one line at ${size}`)
      if (seen.last.bottom > height || seen.name.top < 0) throw new Error(`cut off at ${size}`)
      if (seen.film && seen.film.bottom > seen.name.bottom) throw new Error(`a poster lies on the name at ${size}`)
    }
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
    if (!manifest.icons.some((icon) => icon.purpose === 'maskable')) throw new Error('no maskable icon')
    const startup = await page.evaluate(() => [...document.querySelectorAll('link[rel="apple-touch-startup-image"]')].map((l) => l.getAttribute('href')))
    if (startup.length < 10) throw new Error(`${startup.length} iPhone launch screens`)
    for (const href of startup) if (!(await page.request.get(`${ORIGIN}${href}`)).ok()) throw new Error(`missing ${href}`)
    // The offline helper, in a session where it may run (the fake API isn't needed to register it).
    const own = await browser.newContext({ ...devices[device] })
    await own.route(`${API}/**`, (route) => route.abort())
    try {
      const swPage = await own.newPage()
      await swPage.goto(APP)
      const scope = await swPage.evaluate(() => navigator.serviceWorker.ready.then((r) => r.scope))
      if (scope !== `${ORIGIN}${BASE}/`) throw new Error(`offline helper scope ${scope}`)
    } finally {
      await own.close()
    }
  })
  await step('Trouble signing in? opens a panel on the same page: our address, and email log-in behind Tester login', async () => {
    await page.getByRole('button', { name: 'Trouble signing in?' }).click()
    await page.getByRole('button', { name: 'Email support@ariyoo.app' }).waitFor()
    if (await page.getByPlaceholder('Email').count()) throw new Error('email log-in shown before Tester login')
    await page.waitForTimeout(500)
    await shot('2-trouble')
    await page.getByRole('button', { name: 'Tester login' }).click()
    await page.getByPlaceholder('Password').waitFor()
    await shot('2-tester')
    await page.getByRole('button', { name: 'Close', exact: true }).last().click()
    await page.getByPlaceholder('Password').waitFor({ state: 'detached' })
    if (!page.url().endsWith('/welcome')) throw new Error(`left the welcome screen: ${page.url()}`)
  })
  await step('the one button opens Google, then asks someone new their name and age, with Google’s name filled in', async () => {
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    await page.getByPlaceholder('Your first name').waitFor({ timeout: 30_000 })
    const name = await page.getByPlaceholder('Your first name').inputValue()
    if (name !== 'Asha') throw new Error(`the name box says ${JSON.stringify(name)}`)
    await shot('3-signup')
  })
  await step('the name and age boxes start and end together on narrow and wide phones', async () => {
    const own = page.viewportSize()
    for (const width of [320, 360, 412, 480]) {
      await page.setViewportSize({ width, height: 740 })
      await page.waitForTimeout(300)
      const name = await page.getByPlaceholder('Your first name').boundingBox()
      const age = await page.getByLabel('Your age').boundingBox()
      const right = width - (name.x + name.width)
      if (Math.abs(name.x - age.x) > 1 || Math.abs(name.width - age.width) > 1 || Math.abs(name.x - right) > 1) throw new Error(`at ${width}: name ${JSON.stringify(name)}, age ${JSON.stringify(age)}`)
      if (width === 360) await shot('3-signup-360')
    }
    await page.setViewportSize(own)
  })
  const goOn = () => page.getByRole('button', { name: /^Continue( with Google)?$/ }).last().click()
  await step('sign-up asks for a name, an age (18+) and the Terms, on one screen', async () => {
    await page.getByPlaceholder('Your first name').fill('')
    await goOn()
    await page.getByText('Tell us what to call you.').waitFor()
    await page.getByPlaceholder('Your first name').fill('Asha')
    await goOn()
    await page.getByText('Add your age.').waitFor()
    await page.getByLabel('Your age').fill('16')
    await goOn()
    await page.getByText('TwoTickets is for people 18 and over.', { exact: true }).waitFor()
    await page.getByLabel('Your age').fill('27')
    await goOn()
    await page.getByText('Please accept the Terms and Privacy Policy.').waitFor()
    if (state.googleCalls.includes('join')) throw new Error('an account was made without the answers')
    await page.getByRole('checkbox', { checked: false }).click()
  })
  await step('an hour later Google is asked again; Back on its page returns to the same answers, box still ticked', async () => {
    state.expired = true
    await goOn()
    await page.getByText('Google needs to confirm it’s you once more').waitFor()
    state.google = 'waits'
    await goOn()
    await page.waitForURL('https://accounts.google.com/**', { timeout: 30_000 })
    await page.goBack()
    await page.getByPlaceholder('Your first name').waitFor({ timeout: 30_000 })
    await page.getByRole('checkbox', { checked: true }).waitFor()
    if ((await page.getByLabel('Your age').inputValue()) !== '27') throw new Error('the age is gone')
    state.google = undefined
  })
  await step('the account is made, then the top four: two loved, two can’t stand', async () => {
    await goOn()
    // What they watch: all of it until they choose.
    await page.getByText('What do you watch?').waitFor({ timeout: 30_000 })
    const on = () => page.getByRole('checkbox', { checked: true }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') || b.textContent).join(', '))
    if ((await on()) !== 'All languages, All genres') throw new Error(`already chosen: ${await on()}`)
    await shot('4-watch-all')
    for (const name of ['Malayalam', 'Hindi', 'Comedy']) await page.getByRole('checkbox', { name, exact: true }).click()
    if ((await on()) !== 'Hindi, Malayalam, Comedy') throw new Error(`chosen: ${await on()}`)
    await shot('4-watch')
    await page.getByRole('button', { name: 'Show my top 10' }).click()
    // First a page that explains the four, then one question per screen, then the four in two rows.
    await page.getByText('Pick my four').waitFor({ timeout: 30_000 })
    await page.getByText('two films you love and two you can’t stand').waitFor()
    await shot('5-top-four-intro')
    // One question per screen, and each screen fits: the page itself never scrolls (only the list of films does).
    const pageScrolls = () => page.evaluate(() => document.scrollingElement.scrollHeight > window.innerHeight + 1)
    if (await pageScrolls()) throw new Error('the top-four intro scrolls')
    await page.getByText('Pick my four').click()
    // Each film is one button (its poster also prints the title).
    const film = (title) => page.getByRole('button', { name: new RegExp(`^${title}, `) })
    const steps = [
      ['A film you love', 'Parasite'],
      ['Another film you love', 'Inception'],
      ['A film you can’t stand', 'Avengers: Endgame'],
      ['Another film you can’t stand', 'Amélie']
    ]
    for (const [question, title] of steps) {
      await page.getByText(question, { exact: true }).waitFor({ timeout: 30_000 })
      if (question === 'A film you love') {
        if (state.taste !== '?shuffle=0&languages=Hindi%2CMalayalam&genres=Comedy') throw new Error(`asked for ${state.taste}`)
        const ten = () => page.getByRole('button', { name: /, \d{4}$/ }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))
        await page.getByText('Top 10 for you').waitFor()
        const first = await ten()
        if (first.length !== 10) throw new Error(`${first.length} films to choose from`)
        await page.waitForTimeout(500)
        await shot('5-top-four-question')
        await page.getByRole('button', { name: 'Show 10 more' }).click()
        await page.getByText('More for you').waitFor()
        const next = await ten()
        if (next.length !== 10 || next.some((name) => first.includes(name))) throw new Error(`the next ten: ${next}`)
        // Everything again: the chosen languages and genres are one tap away.
        await page.getByRole('button', { name: 'Hindi, Malayalam · Comedy. Change' }).click()
        await page.getByRole('checkbox', { name: 'All languages' }).click()
        await page.getByRole('checkbox', { name: 'All genres' }).click()
        await page.getByRole('button', { name: 'Show my top 10' }).click()
        await page.getByRole('button', { name: 'All languages · All genres. Change' }).waitFor()
        // Far down in the list on a small phone, then a search: with its first letters the list gets shorter, and the cursor
        // has to stay in the box.
        const tall = page.viewportSize()
        await page.setViewportSize({ width: 360, height: 640 })
        const search = page.getByRole('textbox', { name: 'Search films' })
        await page.getByRole('button', { name: 'Show 10 more' }).scrollIntoViewIfNeeded()
        await page.waitForTimeout(300)
        await search.click()
        for (const letter of 'Tokyo') {
          await page.keyboard.type(letter)
          await page.waitForTimeout(250)
        }
        if ((await search.inputValue()) !== 'Tokyo') throw new Error(`typed Tokyo, and the box has "${await search.inputValue()}"`)
        await page.getByRole('button', { name: 'Clear search' }).click()
        await page.setViewportSize(tall)
      }
      if (question === 'Another film you can’t stand') {
        // The app closed before the four were saved: it comes back to this question, with the three films still picked.
        await page.goto(APP)
        await page.getByText('Your top four · 4 of 4').waitFor({ timeout: 30_000 })
        await page.getByText(question, { exact: true }).waitFor()
      }
      await film(title).click()
    }
    await page.getByText('Looks right? Tap a film to change it', { exact: false }).waitFor()
    if (await pageScrolls()) throw new Error('the top-four check screen scrolls')
    const own4 = page.viewportSize()
    // Closed on the last screen: the same four are there, not the questions again.
    await page.goto(APP)
    await page.getByText('Next: today’s ten films.', { exact: false }).waitFor({ timeout: 30_000 })
    await page.waitForTimeout(1500)
    for (const [width, height] of [[320, 568], [own4.width, own4.height]]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(400)
      if (await pageScrolls()) throw new Error(`the top-four check screen scrolls at ${width}`)
      await shot(`5-top-four-review-${width}`)
    }
    // One film can be changed without the others; Back leaves it as it was.
    await page.getByRole('button', { name: 'You love: Inception. Change' }).click()
    await page.getByText('Instead of Inception').waitFor()
    await page.getByRole('button', { name: 'Back to your top four' }).click()
    await page.getByRole('button', { name: 'You love: Parasite. Change' }).click()
    await film('Jailer').click()
    await page.getByRole('button', { name: 'You love: Jailer. Change' }).waitFor()
    await page.getByText('Save my four', { exact: true }).click()
    await page.getByText('Today').first().waitFor({ timeout: 30_000 })
    // Ten a day is said before the first answer.
    await page.getByText(/^10 films a day/).first().waitFor()
    if (await page.getByText('Crowd favourite').count()) throw new Error('the first film shows its label under the first day’s words')
    const sent = JSON.stringify(state.picks)
    if (sent !== JSON.stringify({ loved: [14, 13], hated: [11, 15] })) throw new Error(`saved picks ${sent}`)
    await page.waitForTimeout(2500)
    await shot('6-home')
  })
  await step('rating a film: four buttons, each with its word once, that fit on narrow phones', async () => {
    const words = ['Didn’t like', 'Not seen', 'So-so', 'Liked it']
    const own = page.viewportSize()
    const ten = page.getByText(/^10 films a day/).first()
    for (const [width, height] of [[320, 568], [360, 640], [412, 780]]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(500)
      let end = 0
      for (const word of words) {
        const button = page.getByRole('button', { name: word, exact: true })
        if ((await button.count()) !== 1) throw new Error(`${width}: ${await button.count()} buttons say ${word}`)
        const box = await button.boundingBox()
        const text = await button.getByText(word, { exact: true }).evaluate((el) => ({ cut: el.scrollWidth > el.clientWidth + 1 }))
        if (text.cut) throw new Error(`${width}: "${word}" is cut off`)
        if (box.x < end - 1 || box.x + box.width > width + 1 || box.y + box.height > height) throw new Error(`${width}: ${word} at ${JSON.stringify(box)}`)
        end = box.x + box.width
      }
      // Its words need some room to spare: a font is a little wider in one browser than in another.
      const spare = await ten.evaluate((el) => {
        const words = document.createRange()
        words.selectNodeContents(el)
        return Math.round(el.parentElement.clientWidth - 16 - words.getBoundingClientRect().width)
      })
      if (spare < 8) throw new Error(`${width}: “10 films a day” has ${spare} px to spare, so it can be cut off`)
      await shot(`6-rate-${width}`)
    }
    if (await page.getByText('Slide to answer').count()) throw new Error('something is drawn over the poster')
    await page.getByText('Tap an answer, or swipe the poster').waitFor()
    // On a short screen the poster takes the room that is left: it must not change its size when Undo comes or goes.
    const posterSize = () => page.getByLabel(/Swipe right for liked it/).last().evaluate((el) => `${el.offsetWidth} x ${el.offsetHeight}`)
    // Its size once it has been the same for a second: a busy machine gives Safari the new screen size late. `sizes` is what
    // it went through, in milliseconds since the change, so that a poster that keeps a wrong size can be told from a late one.
    const sizes = []
    const settled = async () => {
      const began = Date.now()
      let since = began
      let size = ''
      while (Date.now() - since < 1000 && Date.now() - began < 8000) {
        const now = await posterSize()
        if (now !== size) {
          sizes.push(`${Date.now() - began} ms: ${now} on a screen ${await page.evaluate(() => window.innerHeight)} high`)
          since = Date.now()
          size = now
        }
        await page.waitForTimeout(50)
      }
      return size
    }
    await page.setViewportSize({ width: 360, height: 640 })
    const alone = await settled()
    await page.getByRole('button', { name: 'So-so', exact: true }).click()
    await page.getByText('Undo · Drishyam').waitFor({ timeout: 10_000 })
    const withUndo = await settled()
    if (await ten.count()) throw new Error('“10 films a day” still there after the first answer')
    await page.getByText('Hidden gem', { exact: true }).waitFor()
    if (withUndo !== alone) throw new Error(`the poster went from ${alone} to ${withUndo} when Undo appeared (${sizes.join('; ')})`)
    if (sizes.length > 2) console.log(`    the poster followed the screen in steps: ${sizes.join('; ')}`)
    await page.setViewportSize(own)
    await shot('6-rate-undo')
    if (await page.getByText('Tap an answer, or swipe the poster').count()) throw new Error('the hint stays after the first answer')
    // Swiping still works, and says on the card which answer it will be.
    const card = await page.getByText('Kumbalangi Nights', { exact: true }).last().boundingBox()
    await page.mouse.move(card.x + 20, card.y - 60)
    await page.mouse.down()
    await page.mouse.move(card.x + 90, card.y - 60, { steps: 6 })
    await page.waitForTimeout(150)
    await shot('6-rate-swiping')
    await page.mouse.move(card.x + 220, card.y - 60, { steps: 6 })
    await page.mouse.up()
    await page.getByText('Undo · Kumbalangi Nights').waitFor({ timeout: 10_000 })
  })
  await step('a quick swipe counts, also when a busy phone reports it in one piece', async () => {
    await page.getByText('Undo · Kumbalangi Nights').click()
    await page.getByText('Undo · Kumbalangi Nights').waitFor({ state: 'detached' })
    await page.waitForTimeout(500) // back in its place
    const card = await page.getByLabel(/^Kumbalangi Nights.*Swipe right for liked it/).last().boundingBox()
    // It ends on the card: a mouse that jumps off in one go never reaches it, unlike a finger, which stays with the card.
    await page.mouse.move(card.x + 12, card.y + card.height / 2)
    await page.mouse.down()
    await page.mouse.move(card.x + card.width - 8, card.y + card.height / 2)
    await page.mouse.up()
    await page.getByText('Undo · Kumbalangi Nights').waitFor({ timeout: 10_000 })
  })
  await step('a poster held aside while Undo comes back stands in the middle when its turn comes', async () => {
    const name = page.getByText('Spirited Away', { exact: true }).last()
    const middle = (await name.boundingBox()).x
    state.undoWaits = 800
    await page.getByText('Undo · Kumbalangi Nights').click()
    const card = await name.boundingBox()
    await page.mouse.move(card.x + 20, card.y - 60)
    await page.mouse.down()
    await page.mouse.move(card.x + 100, card.y - 60, { steps: 6 })
    await page.getByText('Undo · Kumbalangi Nights').waitFor({ state: 'detached' })
    await page.mouse.up()
    state.undoWaits = 0
    await page.getByRole('button', { name: 'So-so', exact: true }).click()
    await page.getByText('Undo · Kumbalangi Nights').waitFor({ timeout: 10_000 })
    await page.waitForTimeout(500)
    const now = (await name.boundingBox()).x
    if (Math.abs(now - middle) > 2) throw new Error(`its name stands at ${now}, not ${middle}`)
  })
  await step('tabs open without a crash', async () => {
    for (const tab of ['Explore', 'You']) {
      await page.getByText(tab, { exact: true }).last().click()
      await page.waitForTimeout(2000)
      if ((await page.getByRole('tab', { selected: true }).getAttribute('aria-label')) !== tab) throw new Error(`screen readers don't hear that ${tab} is open`)
      await shot(`7-tab-${tab}`)
    }
    if (await page.getByText('Something went wrong').count()) throw new Error('error screen shown')
  })
  await step('a button of the menu bar shows its page from the top, and Back leaves it where it was', async () => {
    const own = page.viewportSize()
    await page.setViewportSize({ width: own.width, height: 560 }) // every page is longer than this
    const button = (tab) => page.getByRole('tab', { name: tab, exact: true })
    // The box that scrolls in the page that shows (the other pages are kept, hidden). `to`: moves it there first.
    const offset = (to) =>
      page.evaluate((y) => {
        const boxes = [...document.querySelectorAll('div')].filter((d) => d.clientHeight > 300 && d.scrollHeight > d.clientHeight + 40 && getComputedStyle(d).overflowY !== 'visible' && !d.closest('[aria-hidden=true]'))
        const box = boxes.sort((one, two) => two.scrollHeight - one.scrollHeight)[0]
        if (!box) return null
        if (y !== undefined) box.scrollTop = y // its scrollTo is React Native's
        return Math.round(box.scrollTop)
      }, to)
    const atTop = async (what) => {
      for (let i = 0; i < 20 && (await offset()); i++) await page.waitForTimeout(100)
      if ((await offset()) !== 0) throw new Error(`${what}: ${await offset()} px down`)
    }
    const down = async (tab) => {
      const y = await offset(250)
      if (!(y > 30)) throw new Error(`${tab} doesn't scroll (${y})`)
      await page.waitForTimeout(150)
    }
    for (const tab of ['Explore', 'People', 'You']) {
      await button(tab).click()
      await page.waitForTimeout(700)
      await down(tab)
      await button(tab).click()
      await atTop(`${tab}, tapped while it was open`)
      await down(tab)
      await button('Today').click()
      await page.waitForTimeout(300)
      await button(tab).click()
      await page.waitForTimeout(150)
      await atTop(`${tab}, opened from Today`)
    }
    await button('Explore').click()
    await page.waitForTimeout(300)
    await offset(60)
    await page.getByRole('button', { name: 'Watchlist', exact: true }).click()
    await page.waitForURL(/watchlist/)
    await page.goBack()
    await button('Explore').waitFor()
    await page.waitForTimeout(500)
    if ((await offset()) !== 60) throw new Error(`Back from the watchlist: ${await offset()} px down, not 60`)
    await page.setViewportSize(own)
    await button('You').click()
    await page.waitForTimeout(500)
  })
  await step('the four picks stay inside their card on narrow and wide phones', async () => {
    const own = page.viewportSize()
    for (const width of [320, 360, 412]) {
      await page.setViewportSize({ width, height: 740 })
      const last = page.getByLabel('Amélie, one of the films you can’t stand').last()
      await last.scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
      const poster = await last.boundingBox()
      const card = await page.getByRole('button').filter({ hasText: 'Shown on your card.' }).boundingBox()
      if (poster.x + poster.width > card.x + card.width - 15) throw new Error(`${width}: the fourth poster ends at ${poster.x + poster.width}, the card at ${card.x + card.width}`)
      if (width === 360) await shot('7a-picks')
    }
    await page.setViewportSize(own)
  })
  await step('People leads with Meet people, and the friend challenge opens the three-film picker', async () => {
    await page.getByText('People', { exact: true }).last().click()
    await page.getByRole('button', { name: 'See how it works' }).waitFor({ timeout: 15_000 })
    await shot('7a-people')
    await page.getByRole('button', { name: 'Send a friend challenge' }).click()
    await page.getByText('0 of 3 picked').waitFor({ timeout: 15_000 })
    await shot('7b-friend-challenge')
    await page.goBack()
    await page.getByText('Want the longer version?').waitFor({ timeout: 15_000 })
  })
  await step('a friend request waits on Today and People, and accepting it makes a friend', async () => {
    state.ben = 'asked'
    await page.getByText('Today', { exact: true }).last().click()
    await page.getByText('People', { exact: true }).last().click()
    await page.getByRole('button', { name: 'Ben wants to be film friends' }).last().click()
    await page.getByRole('button', { name: 'Accept Ben' }).waitFor({ timeout: 15_000 })
    await shot('7c-friend-request')
    await page.getByRole('button', { name: 'Accept Ben' }).click()
    await page.getByRole('button', { name: 'Ben, 82% match. Long press to remove.' }).waitFor({ timeout: 15_000 })
    if (await page.getByRole('button', { name: 'Accept Ben' }).count()) throw new Error('the request is still there')
    // The whole invitation, copied: only the code in it stays.
    await page.getByPlaceholder('Their code').fill('Add me on TwoTickets with code TTCARA2222 and see how our film taste matches 🎬 https://ariyoo.app/twotickets/')
    if ((await page.getByPlaceholder('Their code').inputValue()) !== 'TTCARA2222') throw new Error('the code was not found in the invitation')
    await page.getByRole('button', { name: 'Add', exact: true }).last().click()
    await page.getByText('Request sent.').waitFor({ timeout: 15_000 })
    await shot('7d-friend-accepted')
  })
  await step('comparing says only what is known, and "Also block" shows a tick when it is on', async () => {
    await page.getByRole('button', { name: 'Ben, 82% match. Long press to remove.' }).click()
    await page.getByText('Ben loved it and you haven’t rated it yet.').waitFor({ timeout: 15_000 })
    await page.getByText('2 films you disagree on', { exact: true }).waitFor()
    await page.getByLabel('Film level: Film Buff').waitFor()
    const own = page.viewportSize()
    for (const width of [320, own.width]) {
      await page.setViewportSize({ width, height: 1500 })
      await page.waitForTimeout(400)
      const wide = await page.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth)
      if (wide > 0) throw new Error(`comparing is ${wide} px too wide at ${width}`)
      await shot(`7e-compare-${width}`)
    }
    await page.setViewportSize(own)
    await page.getByText('Report or block Ben').click()
    const box = page.getByRole('checkbox', { name: /Also block/ })
    await box.waitFor()
    const ticked = async () => ({ says: (await box.getAttribute('aria-checked')) === 'true', shows: (await box.locator('> div').first().innerText()).trim() !== '' })
    for (let i = 0; i < 2; i++) {
      const { says, shows } = await ticked()
      if (says !== shows) throw new Error(`the box says ${says} and shows ${shows ? 'a' : 'no'} tick`)
      if (says) await shot('7f-report')
      await box.click()
      await page.waitForTimeout(200)
    }
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.goBack()
    await page.getByPlaceholder('Their code').waitFor()
    await page.goBack()
  })
  await step('a reload keeps the screen and the sign-in', async () => {
    const before = new URL(page.url()).pathname
    await page.reload()
    await page.waitForTimeout(4000)
    const after = new URL(page.url()).pathname
    if (after !== before) throw new Error(`reload moved from ${before} to ${after}`)
    if (await page.getByText('Find your people.').count()) throw new Error('signed out after reload')
    await shot('8-after-reload')
    console.log(`    ${before} → ${after}`)
  })
  await step('settings open and questions show in the app’s own boxes', async () => {
    await page.goto(`${APP}settings/`)
    await page.getByText('Delete account').first().waitFor({ timeout: 30_000 })
    await shot('9-settings')
    // Turning on dates asks who you are; picking "Man" must not choose who to show for them.
    await page.getByText('+ Someone special').click()
    await page.getByText('Man', { exact: true }).waitFor()
    if ((await page.getByRole('checkbox').count()) < 3) throw new Error('no "Show me" boxes')
    const before = await page.getByRole('checkbox', { checked: true }).count()
    await page.getByText('Man', { exact: true }).click()
    await page.getByRole('radio', { name: 'Man', exact: true, checked: true }).waitFor()
    await page.waitForTimeout(300)
    const after = await page.getByRole('checkbox', { checked: true }).count()
    if (after !== before) throw new Error(`"Show me" was filled in for them (${after - before} checked)`)
    // In a browser tab, Settings says how to put the app on the Home Screen.
    await page.getByText('Put TwoTickets on your Home Screen').waitFor()
    await page.getByText(device.startsWith('iPhone') ? 'Choose Add to Home Screen, then Add.' : 'Tap Add to Home screen or Install app.').waitFor()
    // On an iPhone notifications need the Home Screen; elsewhere they are switched on right here (runNotifications).
    if (device.startsWith('iPhone')) await page.getByText('On an iPhone this works once TwoTickets is on your Home Screen.', { exact: false }).waitFor()
    await page.getByText('Delete account').first().click()
    await question(page).getByText('permanently deletes', { exact: false }).waitFor()
    await shot('10-question')
    // The keyboard and a tap beside it put the question away, and nothing is deleted.
    await page.keyboard.press('Escape')
    await question(page).waitFor({ state: 'detached' })
    await page.getByText('Delete account').first().click()
    await question(page).waitFor()
    await page.mouse.click(5, 5)
    await question(page).waitFor({ state: 'detached' })
  })

  // Console lines (the fake API's "not found" answers, blocked posters) are only clues; a crash is a failure.
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  writeFileSync(`${OUT}/${name}-api-calls.txt`, [...unmocked].sort().join('\n') + '\n')
  await browser.close()
}

// Links straight to a screen, opened by someone who isn't signed in yet, and log-in help.
// No offline helper here, so each link goes through the site's not-found page the way a first visit does.
async function runLinks(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED, serviceWorkers: 'block' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  const state = { signedIn: false }
  await mockApi(context, state)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-links-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  console.log(`${name} links (${device})`)

  await step('sign-up opened from a link starts at the welcome screen: Google comes first', async () => {
    await page.goto(`${APP}signup`)
    await page.getByText('Find your people.').waitFor({ timeout: 60_000 })
    await page.getByRole('button', { name: 'Continue with Google' }).waitFor()
  })
  await step('shared links (challenge, taste card) open for someone signed out, at addresses a static site serves', async () => {
    const pages = [
      ['c/?code=NOPE2345', 'This challenge isn’t available'],
      ['card/?code=nope', 'This taste card is private, or the link is mistyped']
    ]
    for (const [address, text] of pages) {
      await page.goto(`${APP}${address}`)
      await page.getByText(text).waitFor({ timeout: 60_000 })
      if (!page.url().includes(address)) throw new Error(`${address} moved to ${page.url()}`)
    }
  })
  await step('a chat link opened while signed out asks to sign in, with our address for anyone who can’t', async () => {
    const first = await page.goto(`${APP}chat/u-friend`)
    // ariyoo.app has no file there: its not-found page hands the address to the app (public/open-link.js).
    if (process.env.TWOTICKETS_WEB_REWRITE !== '1' && first?.status() !== 404) throw new Error(`expected the site's not-found page first, got ${first?.status()}`)
    await page.getByText('Find your people.').waitFor({ timeout: 60_000 })
    if (page.url().includes('go=')) throw new Error(`?go= left in the address: ${page.url()}`)
    await page.getByRole('button', { name: 'Trouble signing in?' }).click()
    await page.getByRole('button', { name: 'Email support@ariyoo.app' }).waitFor()
    await page.getByRole('button', { name: 'Tester login' }).click()
    await page.getByPlaceholder('Email').fill('asha@example.org')
    await page.getByPlaceholder('Password').fill('wrong-password')
    await page.getByRole('button', { name: 'Log in', exact: true }).last().click()
    await page.getByText('Wrong email or password').waitFor()
  })
  await step('logging in opens the chat the link pointed to', async () => {
    await page.getByPlaceholder('Password').fill('right-password')
    await page.getByRole('button', { name: 'Log in', exact: true }).last().click()
    await page.getByText('See you at the 7pm show').waitFor({ timeout: 30_000 })
    if (new URL(page.url()).pathname !== `${BASE}/chat/u-friend`) throw new Error(`opened ${page.url()}`)
  })
  await step('a reload of the chat keeps it open, with a way to Today', async () => {
    await page.reload()
    await page.getByText('See you at the 7pm show').waitFor({ timeout: 30_000 })
    // Nothing is behind a screen after a reload, so there is no back arrow: a Home button takes its place.
    await page.getByRole('button', { name: 'Go to Today' }).click()
    await page.getByRole('tab', { name: 'Today' }).or(page.getByText('Today', { exact: true })).first().waitFor({ timeout: 30_000 })
    if (new URL(page.url()).pathname.includes('/chat/')) throw new Error(`still at ${page.url()}`)
  })
  await step('a link to a screen that does not exist says so, and opens the app from there', async () => {
    await page.goto(`${APP}no-such-screen`)
    await page.getByText('We couldn’t find that page').waitFor({ timeout: 30_000 })
    await page.locator('#tt-splash').waitFor({ state: 'detached', timeout: 10_000 }) // once hid the page for good
    await page.getByRole('button', { name: 'Open TwoTickets' }).click()
    await page.waitForFunction(() => !location.pathname.includes('no-such-screen'), null, { timeout: 15_000 })
  })
  await step('an old /kando link to a chat opens the chat at the /twotickets address', async () => {
    await page.goto(`${ORIGIN}/kando/chat/u-friend`)
    await page.getByText('See you at the 7pm show').waitFor({ timeout: 60_000 })
    if (new URL(page.url()).pathname !== `${BASE}/chat/u-friend`) throw new Error(`opened ${page.url()}`)
  })
  await step('a not-found address that is not a screen stays on the not-found page', async () => {
    const res = await page.goto(`${APP}chat/a%20b`)
    await page.waitForTimeout(1500)
    if (res?.status() !== 404 || page.url().includes('go=')) throw new Error(`went to ${page.url()}`)
  })
  await step('a chat link with an id that does not exist shows a message in the app', async () => {
    await page.goto(`${APP}chat/no-such-person`)
    await page.getByText('This conversation is no longer available.').waitFor({ timeout: 30_000 })
  })
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name} links: page errors\n${crashes.join('\n')}`)
  await browser.close()
}

// Opened from the Home Screen: Google sign-in leaves for Google's page and comes back (a pop-up there can't
// hand the answer back on iPhone), and sign-up keeps its answers across the trip.
async function runHomeScreen(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    const real = window.matchMedia.bind(window)
    window.matchMedia = (query) =>
      /display-mode:\s*standalone/.test(query)
        ? { matches: true, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }
        : real(query)
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  page.on('popup', () => errors.push('pageerror: a pop-up opened in the Home Screen app'))
  const state = { signedIn: false }
  await mockApi(context, state)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  console.log(`${name} (${device}, opened from the Home Screen)`)

  await step('opens without the Home Screen help', async () => {
    await page.goto(APP)
    await page.getByText('Find your people.').waitFor({ timeout: 60_000 })
    await page.locator('#tt-splash').waitFor({ state: 'detached', timeout: 5_000 })
  })
  await step('Google on the welcome screen goes to Google and back, then asks someone new a few questions', async () => {
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    await page.getByPlaceholder('Your first name').waitFor({ timeout: 30_000 })
    if (new URL(page.url()).pathname !== `${BASE}/signup`) throw new Error(`ended at ${page.url()}`)
  })
  await step('the account is made with their answers once the server answers, without Google a second time', async () => {
    await page.getByPlaceholder('Your first name').fill('Meera')
    await page.getByLabel('Your age').fill('31')
    await page.getByRole('checkbox').click()
    await page.getByText('Have a friend').click()
    await page.getByPlaceholder("Friend's code").fill('Add me on TwoTickets with code TTASHA42XY and see how our film taste matches 🎬 https://ariyoo.app/twotickets/')
    if ((await page.getByPlaceholder("Friend's code").inputValue()) !== 'TTASHA42XY') throw new Error('the code was not found in the invitation')
    await page.getByPlaceholder("Friend's code").fill('asha42')
    let trips = 0
    page.on('request', (request) => { if (request.url().startsWith('https://accounts.google.com/')) trips += 1 })
    state.turnAway = 4
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.getByText('This is taking longer than usual').waitFor({ timeout: 30_000 })
    if ((await page.getByPlaceholder("Friend's code").inputValue()).toUpperCase() !== 'ASHA42') throw new Error('the friend’s code is gone from the page')
    await page.screenshot({ path: `${OUT}/${name}-server-away.png` })
    await page.getByText('What do you watch?').waitFor({ timeout: 60_000 })
    if (state.profiles?.length !== 1) throw new Error(`the account was made ${state.profiles?.length} times`)
    if (trips) throw new Error('Google was asked again')
    const profile = state.profiles.at(-1)
    if (!profile || profile.name !== 'Meera' || profile.age !== 31 || profile.referralCode !== 'ASHA42') throw new Error(`account made with ${JSON.stringify(profile)}`)
    const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('twotickets_google')))
    if (left.length) throw new Error(`left in storage: ${left.join(', ')}`)
  })
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  await browser.close()
}

// An iPhone 16 Pro, opened from the Home Screen, as iOS shows it: the page lies behind the clock but is told a height that is
// the clock's strip short (812 of 874). Playwright's Safari knows neither, so Chrome stands in for it with the same numbers.
async function runWholeScreen(name, browserType) {
  if (!mine()) return
  const SCREEN = { width: 402, height: 874 }
  const CLOCK = 62
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices['iPhone 15'], defaultBrowserType: undefined, viewport: SCREEN, screen: SCREEN, deviceScaleFactor: 1, ...MOCKED })
  await context.addInitScript(({ told }) => {
    localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }))
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    window.testTold = told
    window.testKeyboard = 0
    Object.defineProperty(window, 'innerHeight', { get: () => window.testTold, configurable: true })
    Object.defineProperty(VisualViewport.prototype, 'height', { get: () => window.testTold - window.testKeyboard, configurable: true })
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = `html { height: ${told}px }`
      document.head.append(style)
    })
  }, { told: SCREEN.height - CLOCK })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top: CLOCK, bottom: 34, left: 0, right: 0 } })
  const asked = []
  await mockApi(context, { signedIn: true, member: { streak: { current: 2, best: 3 } }, asked })
  console.log(`${name} (iPhone 16 Pro, opened from the Home Screen)`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\n${errors.join('\n')}`)
    }
  }
  const appHeight = () => page.evaluate(() => document.getElementById('root').offsetHeight)
  const bottomOf = async (locator) => Math.round(await locator.evaluate((el) => el.getBoundingClientRect().bottom))
  await step('the menu bar stands at the bottom of the screen, and the poster takes the room', async () => {
    await page.goto(`${APP}home`)
    await page.getByRole('button', { name: 'Liked it', exact: true }).waitFor({ timeout: 60_000 })
    await page.waitForTimeout(500)
    if ((await appHeight()) !== SCREEN.height) throw new Error(`the app is ${await appHeight()} high`)
    const bar = page.getByRole('tablist')
    const below = SCREEN.height - (await bottomOf(bar))
    if (below !== 26) throw new Error(`${below} points below the menu bar`)
    const later = await page.getByText('Finish later').boundingBox()
    const top = (await bar.boundingBox()).y
    if (later.y + later.height > top) throw new Error('“Finish later” is behind the menu bar')
    const poster = await page.getByLabel(/Swipe right for liked it/).last().evaluate((el) => el.offsetWidth)
    if (poster < 340) throw new Error(`the poster is ${poster} wide`)
    await page.screenshot({ path: `${OUT}/${name}-today.png` })
  })
  await step('a new version is offered in the heading’s place, and the poster keeps its size', async () => {
    const poster = () => page.getByLabel(/Swipe right for liked it/).last().evaluate((el) => `${el.offsetWidth} x ${el.offsetHeight}`)
    const before = await poster()
    const tell = (updated) => page.evaluate((yes) => {
      window.twotickets = { ...window.twotickets, updated: yes }
      window.dispatchEvent(new Event('twotickets-updated'))
    }, updated)
    await tell(true)
    await page.getByRole('button', { name: 'A new version is ready. Restart' }).waitFor({ timeout: 5_000 })
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${OUT}/${name}-new-version.png` })
    if ((await poster()) !== before) throw new Error(`the poster was ${before} and is ${await poster()}`)
    await tell(false)
  })
  await step('opening the app asks for each thing once: the member brings the launch status along', async () => {
    const twice = [...new Set(asked.filter((path, i) => asked.indexOf(path) !== i))]
    const forNothing = asked.filter((path) => path.startsWith('/platform/') || path.startsWith('/health'))
    if (twice.length || forNothing.length || !asked.includes('/auth/me')) throw new Error(`asked: ${asked.join(' ')}`)
  })
  await step('a question stands in the middle of the whole screen', async () => {
    await page.getByLabel(/day streak/).click()
    const box = await page.getByRole('alertdialog').boundingBox()
    const middle = box.y + box.height / 2
    if (Math.abs(middle - SCREEN.height / 2) > 2) throw new Error(`its middle is at ${middle}`)
    await page.getByRole('button', { name: 'OK' }).click()
  })
  await step('the chat’s text box is at the bottom, moves up with the keyboard and comes back', async () => {
    await page.goto(`${APP}chat/u-friend`)
    const box = page.getByRole('textbox').last()
    await box.waitFor({ timeout: 60_000 })
    await page.waitForTimeout(300)
    const resting = await bottomOf(box)
    if (resting < SCREEN.height - 90) throw new Error(`the text box ends at ${resting}`)
    const keyboard = (height) => page.evaluate((h) => { window.testKeyboard = h; window.visualViewport.dispatchEvent(new Event('resize')) }, height)
    await box.focus()
    await keyboard(336)
    await page.waitForFunction((most) => document.getElementById('root').offsetHeight <= most, SCREEN.height - 336, { timeout: 5_000 })
    if ((await bottomOf(box)) > SCREEN.height - 336) throw new Error('the text box is behind the keyboard')
    await box.blur()
    await keyboard(0)
    await page.waitForFunction((all) => document.getElementById('root').offsetHeight === all, SCREEN.height, { timeout: 5_000 })
    if ((await bottomOf(box)) !== resting) throw new Error(`the text box ends at ${await bottomOf(box)}, not ${resting}`)
  })
  // An iPhone can find the right height by itself later, for example while someone types. It was then added a second time,
  // and the menu bar stood below the screen (31 December 2026).
  await step('when the iPhone corrects its height by itself, the menu bar stays on the screen', async () => {
    const says = (height, event) => page.evaluate(([told, name]) => {
      window.testTold = told
      if (name) (name === 'resize' ? window : window.visualViewport).dispatchEvent(new Event('resize'))
    }, [height, event])
    const settled = async (what) => {
      await page.waitForTimeout(500)
      const below = SCREEN.height - (await bottomOf(page.getByRole('tablist').last()))
      if ((await appHeight()) !== SCREEN.height || below !== 26) throw new Error(`${what}: the app is ${await appHeight()} high, ${below} points below the menu bar`)
    }
    for (const event of ['', 'resize', 'viewport']) {
      await page.goto(`${APP}discover`)
      const box = page.getByRole('textbox').first()
      await box.waitFor({ timeout: 60_000 })
      await settled('at the start')
      await box.focus()
      await says(SCREEN.height, event)
      await box.blur()
      await settled(`corrected while typing (${event || 'no word of it'})`)
      await says(SCREEN.height - CLOCK, 'viewport')
      await settled('and back again')
    }
  })
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  await browser.close()
}

// Today's ten without an account: the answers stay on the phone, and go to the account after signing in.
async function runTry(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  // Every call the page has made is answered, and no new one came for a moment.
  let open = 0
  let last = Date.now()
  for (const [event, change] of [['request', 1], ['requestfinished', -1], ['requestfailed', -1]]) page.on(event, () => { open += change; last = Date.now() })
  const quiet = async () => {
    for (const end = Date.now() + 15_000; open > 0 || Date.now() - last < 400; await page.waitForTimeout(50)) if (Date.now() > end) throw new Error(`${open} calls still open`)
  }
  const state = { signedIn: false, returning: true, saved: [], posters: [] }
  await mockApi(context, state)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  console.log(`${name} (${device})`)
  const top = (n) => page.getByText(`Today’s films · ${n} of 10`)
  const answer = (word) => page.getByRole('button', { name: word, exact: true }).click()
  const kept = () => page.evaluate(() => (JSON.parse(localStorage.getItem('twotickets_guest_answers') || 'null')?.answers || []).length)

  await step('the welcome screen leads to today’s ten, without an account', async () => {
    await page.goto(APP)
    await page.getByRole('button', { name: 'Swipe today’s films' }).click()
    await top(1).waitFor({ timeout: 30_000 })
    await page.getByText('Film 1', { exact: true }).first().waitFor()
    await page.screenshot({ path: `${OUT}/${name}-1.png` })
  })
  await step('the poster is as sharp as the screen, and the next three are there before they are needed', async () => {
    const asked = (n) => state.posters.filter((one) => one.startsWith(`f${guestFilms[n].id}.jpg `))
    for (const end = Date.now() + 10_000; ![0, 1, 2, 3].every((n) => asked(n).length); await page.waitForTimeout(100)) if (Date.now() > end) throw new Error(`only these were asked for: ${state.posters}`)
    if (![0, 1, 2, 3].every((n) => asked(n).every((one) => one.endsWith(' 780')))) throw new Error(`too small: ${state.posters}`)
    if (asked(4).length) throw new Error(`the fifth already: ${state.posters}`)
    await answer('Liked it')
    await top(2).waitFor()
    await page.getByRole('button', { name: /^Undo/ }).click()
    await top(1).waitFor()
  })
  await step('three answers are still there after closing the app halfway', async () => {
    for (const [i, word] of ['Liked it', 'Didn’t like', 'Not seen'].entries()) {
      await answer(word)
      await top(i + 2).waitFor()
    }
    await page.reload()
    await top(4).waitFor({ timeout: 30_000 })
    if ((await kept()) !== 3) throw new Error(`${await kept()} answers kept`)
  })
  await step('a poster that flies out never makes the page wider than the screen', async () => {
    await page.evaluate(() => {
      window.widest = 0
      const look = () => {
        window.widest = Math.max(window.widest, document.documentElement.scrollWidth - innerWidth)
        requestAnimationFrame(look)
      }
      look()
    })
    await answer('Liked it')
    await top(5).waitFor()
    await page.waitForTimeout(600)
    const widest = await page.evaluate(() => window.widest)
    if (widest > 0) throw new Error(`${widest} points too wide`)
    await page.getByText('Undo · Film 4').click()
    await top(4).waitFor()
  })
  await step('Undo takes the last answer back', async () => {
    await answer('So-so')
    await page.getByText('Undo · Film 4').click()
    await top(4).waitFor()
    if ((await kept()) !== 3) throw new Error(`${await kept()} answers kept`)
  })
  await step('after the tenth it asks to sign in, and nothing has left the phone', async () => {
    for (let n = 4; n <= 10; n++) {
      await answer('Liked it')
      if (n < 10) await top(n + 1).waitFor()
    }
    await page.getByText('See how everyone voted', { exact: true }).waitFor()
    await page.getByText('You agreed with most people on 8 of 9.', { exact: false }).waitFor()
    if (state.saved.length) throw new Error('answers were sent before signing in')
    await page.screenshot({ path: `${OUT}/${name}-2-done.png` })
  })
  await step('signed in, Today opens at once and saves the answers; one that failed comes back to be answered', async () => {
    state.refuse = 109
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    await page.getByText('Saving your answers…').waitFor({ timeout: 30_000 })
    if (state.saved.length > 6) throw new Error(`Today opened only after ${state.saved.length} answers were saved`)
    await page.screenshot({ path: `${OUT}/${name}-3-saving.png` })
    await page.getByText('Film 9', { exact: true }).first().waitFor({ timeout: 30_000 })
    if (state.saved.length !== 9) throw new Error(`saved ${JSON.stringify(state.saved)}`)
    if ((await kept()) !== 1) throw new Error(`${await kept()} answers kept for later`)
  })
  await step('answered again, every film is saved once, with its own answer', async () => {
    const results = page.waitForResponse((response) => response.url().endsWith('/movies/daily/results'))
    await answer('So-so')
    await results
    const got = Object.fromEntries(state.saved.map((a) => [a.id - 100, a.reaction]))
    const want = { 1: 'love', 2: 'hate', 3: 'skip', 4: 'love', 5: 'love', 6: 'love', 7: 'love', 8: 'love', 9: 'meh', 10: 'love' }
    if (state.saved.length !== 10 || JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`saved ${JSON.stringify(state.saved)}`)
    // Opened again, nothing is sent a second time and nothing stays on the phone. First the finished day is there with all it
    // asks for: a reload cuts open calls off, which Safari's engine reports as errors of the page (see CUT_OFF).
    await page.getByText('Your film people').first().waitFor({ timeout: 30_000 })
    await quiet()
    await page.reload()
    await page.getByText('Your film people').first().waitFor({ timeout: 30_000 })
    await until(page, () => !localStorage.getItem('twotickets_guest_answers'))
    if (state.saved.length !== 10) throw new Error('an answer was sent again')
  })
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  await browser.close()
}

// A link tapped inside Instagram opens in Instagram's own browser, where Google signs nobody in. Sign-up and log-in
// lead out to the phone's own browser instead, before anything is typed, and keep the page someone came for.
const INSIDE = {
  Telegram: {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 Telegram-iOS/11.9'
  },
  Instagram: {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 Instagram 380.0.0.28.85 (iPhone15,2; iOS 18_5; en_IN; en; scale=3.00; 1179x2556; 736000000)',
    android: 'Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/137.0.0.0 Mobile Safari/537.36 Instagram 380.0.0.45.109 Android (35/15; 420dpi; 1080x2400; Google/google; Pixel 8)'
  }
}
async function runInsideApp(name, browserType, device, phone, app = 'Instagram') {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED, userAgent: INSIDE[app][phone] })
  await context.addInitScript(() => {
    // The way out is noted, not followed: there is no phone here to follow it. And these browsers refuse the newer
    // way of copying on Android, so only the older one is left.
    window.__out = []
    window.__copied = []
    window.addEventListener('click', (event) => {
      const link = event.target instanceof HTMLAnchorElement ? event.target.href : ''
      if (!/^(intent|x-safari-https?):/.test(link)) return
      event.preventDefault()
      window.__out.push(link)
    }, true)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('not allowed here')) }, configurable: true })
    document.addEventListener('copy', () => {
      const box = document.activeElement
      window.__copied.push(box && 'value' in box ? box.value.slice(box.selectionStart, box.selectionEnd) : String(getSelection()))
    })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await mockApi(context, { signedIn: false })
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  console.log(`${name} (${device}, inside ${app})`)
  const browserName = phone === 'iphone' ? 'Safari' : 'your browser'
  const wayOut = (address) =>
    phone === 'iphone' ? `x-safari-${address}` : `intent://${address.split('://')[1]}#Intent;scheme=${address.split('://')[0]};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`
  // On an iPhone Instagram lets no button open Safari: there the panel shows the two taps in Instagram's own menu.
  const byHand = phone === 'iphone' && app === 'Instagram'
  const twoTaps = async () => {
    await page.getByText('Tap the three dots at the top right.').waitFor({ timeout: 15_000 })
    await page.getByText('Tap “Open in external browser”.').waitFor()
    if (await page.getByRole('button', { name: `Open in ${browserName}` }).count()) throw new Error('a button that does nothing here is still offered')
  }
  const leadsTo = async (address) => {
    if (byHand) return twoTaps()
    await page.getByRole('button', { name: `Open in ${browserName}` }).click()
    const last = await page.evaluate(() => window.__out.at(-1))
    if (last !== wayOut(address)) throw new Error(`the way out is ${last}`)
    await twoTaps() // nobody left: the app ignored it, and the panel says what to do instead
  }

  await step('the one button offers the phone’s own browser instead of Google', async () => {
    await page.goto(APP)
    await page.getByRole('button', { name: 'Continue with Google' }).click({ timeout: 60_000 })
    await page.getByText(`You’re inside ${app}, and Google doesn’t sign people in from there.`).waitFor({ timeout: 60_000 })
    await page.locator('#tt-splash').waitFor({ state: 'detached', timeout: 5_000 })
    await page.screenshot({ path: `${OUT}/${name}-1-sign-in.png` })
    await leadsTo(APP)
    await page.screenshot({ path: `${OUT}/${name}-1b-two-taps.png` })
  })
  await step('the link can be copied', async () => {
    await page.getByRole('button', { name: 'Or copy the link' }).click()
    await page.getByRole('button', { name: `Copied. Paste it in ${browserName}` }).waitFor({ timeout: 5_000 })
    const copied = await page.evaluate(() => window.__copied.at(-1))
    if (copied !== APP) throw new Error(`copied ${copied}`)
  })
  await step('the same for the chat they came for, and a tester can still log in', async () => {
    await page.goto(`${APP}chat/u-friend`)
    await page.getByRole('button', { name: 'Continue with Google' }).click({ timeout: 60_000 })
    await page.getByRole('heading', { name: `Open TwoTickets in ${browserName}` }).waitFor({ timeout: 15_000 })
    await page.locator('#tt-splash').waitFor({ state: 'detached', timeout: 5_000 })
    await page.screenshot({ path: `${OUT}/${name}-2-login.png` })
    await leadsTo(`${APP}chat/u-friend`)
    await page.getByRole('button', { name: 'Close', exact: true }).first().click({ position: { x: 20, y: 20 } }) // a tap beside the panel
    await page.getByRole('heading', { name: `Open TwoTickets in ${browserName}` }).waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Trouble signing in?' }).click()
    await page.getByRole('button', { name: 'Tester login' }).click()
    await page.getByPlaceholder('Email').waitFor()
    await page.getByRole('button', { name: 'Close', exact: true }).last().click()
    await page.getByPlaceholder('Email').waitFor({ state: 'detached' })
  })
  await step('whoever wants to try Google here anyway can, and isn’t asked again', async () => {
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    await page.getByRole('button', { name: 'Try Google here anyway' }).click()
    await page.getByPlaceholder('Your first name').waitFor({ timeout: 30_000 })
  })
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  await browser.close()
}

// On a computer: Google's window, closed without choosing an account, and cut off from this page: a site may do that to its own
// window (the Cross-Origin-Opener-Policy header), and then it looks closed from the first moment.
async function runGoogleWindow(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => {
    const open = window.open.bind(window)
    window.open = (...args) => (window.__google = open(...args))
    // Google's window takes the focus from this page. In this test both count as shown, so this says it.
    Object.defineProperty(document, 'visibilityState', { get: () => (window.__covered ? 'hidden' : 'visible'), configurable: true })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  const state = { signedIn: false }
  await mockApi(context, state)
  console.log(`${name} (${device})`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  const google = page.getByRole('button', { name: 'Continue with Google' })
  const openGoogle = async () => {
    const opening = page.waitForEvent('popup')
    await google.click()
    const popup = await opening
    await page.evaluate(() => { window.__covered = true })
    popup.on('close', () => page.evaluate(() => { window.__covered = false }).catch(() => undefined))
    await popup.waitForLoadState().catch(() => undefined)
    return popup
  }
  await step('closed without choosing an account, the button works again', async () => {
    await page.goto(`${APP}login`)
    await google.waitFor({ timeout: 60_000 })
    state.google = 'waits'
    const popup = await openGoogle()
    await popup.getByText('Choose an account').waitFor({ state: 'attached' }).catch(() => undefined)
    await popup.close()
    await page.waitForFunction(() => [...document.querySelectorAll('[role="button"]')].some((b) => b.getAttribute('aria-label') === 'Continue with Google' && b.getAttribute('aria-disabled') !== 'true'), null, { timeout: 10_000 })
  })
  await step('cut off from this page, it still signs in', async () => {
    state.google = 'cut off'
    await openGoogle()
    await page.waitForTimeout(3000)
    const cut = await page.evaluate(() => window.__google.closed)
    console.log(`    (while someone chooses their account the window looks ${cut ? 'closed' : 'open'} to this page)`)
    await page.getByPlaceholder('Your first name').waitFor({ timeout: 30_000 })
  })
  await step('someone who already has an account goes straight in with the same button, and is asked nothing', async () => {
    state.google = undefined
    state.returning = true
    await page.goto(APP)
    await google.waitFor({ timeout: 60_000 })
    await openGoogle()
    await page.getByText('Today', { exact: true }).first().waitFor({ timeout: 30_000 })
    if (state.googleCalls.includes('join')) throw new Error('it tried to make an account')
  })
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  await browser.close()
}

// A photo as a phone saves it: 12 megapixels, lying on its side with a note that says how to turn it, and the place it
// was taken. Upright, its top half is red and its bottom half blue.
async function phonePhoto(page) {
  const picture = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 4032
    canvas.height = 3024
    const draw = canvas.getContext('2d')
    draw.fillStyle = '#c81e1e'
    draw.fillRect(0, 0, 2016, 3024)
    draw.fillStyle = '#1e3cc8'
    draw.fillRect(2016, 0, 2016, 3024)
    // Grain, so that the file is as heavy as a real one.
    const grain = new ImageData(512, 512)
    for (let i = 0; i < grain.data.length; i += 4) grain.data.set([Math.random() * 255, Math.random() * 255, Math.random() * 255, 60], i)
    const tile = document.createElement('canvas')
    tile.width = tile.height = 512
    tile.getContext('2d').putImageData(grain, 0, 0)
    draw.fillStyle = draw.createPattern(tile, 'repeat')
    draw.fillRect(0, 0, 4032, 3024)
    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1]
  }), 'base64')
  const note = Buffer.alloc(140)
  const entry = (at, tag, kind, count, value) => { note.writeUInt16LE(tag, at); note.writeUInt16LE(kind, at + 2); note.writeUInt32LE(count, at + 4); note.writeUInt32LE(value, at + 8) }
  note.write('II*\0', 0, 'latin1')
  note.writeUInt32LE(8, 4)
  note.writeUInt16LE(2, 8)
  entry(10, 0x0112, 3, 1, 6) // turn it a quarter to the right
  entry(22, 0x8825, 4, 1, 38) // the place: 9° 58' 0" N, 76° 14' 0" E
  note.writeUInt16LE(4, 38)
  entry(40, 1, 2, 2, 0x4e)
  entry(52, 2, 5, 3, 92)
  entry(64, 3, 2, 2, 0x45)
  entry(76, 4, 5, 3, 116)
  ;[9, 58, 0, 76, 14, 0].forEach((n, i) => { note.writeUInt32LE(n, 92 + i * 8); note.writeUInt32LE(1, 96 + i * 8) })
  const head = Buffer.from([0xff, 0xe1, 0, 148, 0x45, 0x78, 0x69, 0x66, 0, 0])
  return Buffer.concat([picture.subarray(0, 2), head, note, picture.subarray(2)])
}

// The ZIP that Letterboxd emails.
const letterboxdZip = () => Buffer.from(zipSync({
  'ratings.csv': strToU8('Date,Name,Year,Letterboxd URI,Rating\n2025-03-01,Drishyam,2013,https://boxd.it/x,4.5\n'),
  'watchlist.csv': strToU8('Date,Name,Year,Letterboxd URI\n2025-03-02,Premam,2015,https://boxd.it/y\n'),
  'profile.csv': strToU8('Date Joined,Username\n2020-01-01,asha\n')
}))

// The files someone gives the web version: a profile photo and their Letterboxd export. Each chooser is first closed
// without a choice, in a browser that says nothing about it (Safari before iOS 16.4): the button must still work.
async function runFiles(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' })))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await onQuestion(page, (text) => { errors.push(`message: ${text}`) })
  const state = { signedIn: true }
  await mockApi(context, state)
  console.log(`${name} (${device})`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  const choose = async (button, file) => {
    await button.waitFor({ timeout: 60_000 })
    await Promise.all([page.waitForEvent('filechooser'), button.click()])
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10_000 }), button.click({ timeout: 10_000 })])
    await chooser.setFiles(file)
  }
  await step('a photo from the phone is accepted: small, upright, and without the place it was taken', async () => {
    await page.goto(`${APP}edit-profile/`)
    const photo = await phonePhoto(page)
    if (photo.length < 4_000_000 || !photo.includes('Exif')) throw new Error(`the test's own photo is not like a phone's (${photo.length} bytes)`)
    await choose(page.getByRole('button', { name: 'Change photo' }), { name: 'IMG_2041.jpg', mimeType: 'image/jpeg', buffer: photo })
    const end = Date.now() + 30_000
    while (!state.photo) {
      if (errors.length || Date.now() > end) throw new Error('the photo did not arrive')
      await page.waitForTimeout(100)
    }
    if (state.photo.includes('Exif')) throw new Error('the place it was taken went along')
    const seen = await page.evaluate(async (base64) => {
      const image = new Image()
      image.src = `data:image/jpeg;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const draw = canvas.getContext('2d')
      draw.drawImage(image, 0, 0)
      const colour = (x, y) => { const [r, , b] = draw.getImageData(canvas.width * x, canvas.height * y, 1, 1).data; return r > b ? 'red' : 'blue' }
      return { width: canvas.width, height: canvas.height, corners: [colour(0.1, 0.1), colour(0.9, 0.1), colour(0.1, 0.9), colour(0.9, 0.9)].join(' ') }
    }, state.photo.toString('base64'))
    console.log(`    ${Math.round(photo.length / 1024)} KB, 4032x3024 on its side → ${Math.round(state.photo.length / 1024)} KB, ${seen.width}x${seen.height}`)
    if (seen.width !== seen.height || seen.width > 1080) throw new Error(`sent as ${seen.width}x${seen.height}`)
    if (seen.corners !== 'red red blue blue') throw new Error(`not upright: ${seen.corners}`)
    await page.getByRole('button', { name: 'Change photo' }).waitFor()
  })
  await step('a file that is no photo is refused in plain words', async () => {
    state.photo = null
    await choose(page.getByRole('button', { name: 'Change photo' }), { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo at all') })
    const end = Date.now() + 15_000
    while (!errors.length && Date.now() < end) await page.waitForTimeout(100)
    if (state.photo || !/can’t be opened/.test(errors.at(-1) || '')) throw new Error(`said ${errors.at(-1) || 'nothing'}`)
    errors.length = 0
  })
  await step('a Letterboxd export (the ZIP) is read and imported', async () => {
    await page.goto(`${APP}import-letterboxd/`)
    await choose(page.getByRole('button', { name: 'Pick the export file' }), { name: 'letterboxd-asha-2026-12-20.zip', mimeType: 'application/zip', buffer: letterboxdZip() })
    await page.getByText('Found in your export').waitFor({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await page.getByText('Imported', { exact: true }).waitFor({ timeout: 15_000 })
    if (!JSON.stringify(state.imported || {}).includes('Drishyam')) throw new Error(`sent ${JSON.stringify(state.imported)}`)
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// Film stamps (the line above the day's films, the book, pinning) and a long chat, on a phone of the smallest width.
const stampOf = (key, group, name, glyph, count, tier, next) => ({ key, group, name, glyph, count, tier, at: tier ? 10 : 0, next })
const korean = stampOf('cinema:Korean', 'cinemas', 'Korean', '한', 24, 'bronze', { tier: 'silver', at: 25, left: 1 })
const bookStats = {
  liked: 20, disliked: 6, notSeen: 3, likeRate: 70, topGenres: [], topLanguages: [], topDecades: [], leastLikedGenres: [], stampPins: ['cinema:Korean'], shownStamps: [], nextStamp: korean,
  stamps: [korean, stampOf('cinema:Tamil', 'cinemas', 'Tamil', 'த', 12, 'bronze', { tier: 'silver', at: 25, left: 13 }), stampOf('cinema:French', 'cinemas', 'French', 'Fr', 11, 'bronze', { tier: 'silver', at: 25, left: 14 }), stampOf('languages', 'cinemas', 'Subtitles On', '🌏', 2, null, { tier: 'bronze', at: 3, left: 1 })]
}
async function runStamps(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], viewport: { width: 320, height: 760 }, ...MOCKED })
  await context.addInitScript(() => {
    localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }))
    Object.defineProperty(navigator, 'standalone', { get: () => !sessionStorage.getItem('test-in-a-tab'), configurable: true })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await onQuestion(page, (text) => { errors.push(`message: ${text}`) })
  // The first film is a Korean one, which earns the Korean stamp.
  const state = { asked: [], signedIn: true, stats: bookStats, daily: [starterFilms[1], films[2], { ...films[2], id: 4, title: 'Tokyo Story' }], nextStamp: { stamp: korean, near: [{ key: korean.key, tier: 'silver' }] } }
  await mockApi(context, state)
  console.log(`${name} (${device}, 320 wide)`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\n${errors.join('\n')}`)
    }
  }
  const box = async (locator) => (await locator.boundingBox()) || { x: 0, y: 0, width: 0, height: 0 }
  await step('the stamp one film away is there with the films, and the film that earns it says so without moving the poster', async () => {
    await page.goto(`${APP}home/`)
    const like = page.getByRole('button', { name: 'Liked it' }).first()
    await like.waitFor({ timeout: 30_000 })
    await page.getByRole('button', { name: '1 more Korean film for Silver' }).waitFor({ timeout: 3000 })
    const before = await box(like)
    state.nextStamp = { stamp: null, near: [] }
    await like.click()
    await page.getByRole('button', { name: 'Stamp earned: Korean Silver' }).waitFor({ timeout: 10_000 })
    const after = await box(like)
    if (Math.abs(before.y - after.y) > 1) throw new Error(`the buttons moved from ${before.y} to ${after.y}`)
  })
  await step('in a browser tab that room belongs to the poster, and the stamp isn’t even asked for', async () => {
    const poster = () => page.getByLabel(/Swipe right for liked it/).last().evaluate((el) => el.offsetHeight)
    const look = async () => {
      await page.goto(`${APP}home/`)
      await page.getByRole('button', { name: 'Liked it' }).first().waitFor({ timeout: 30_000 })
      await page.waitForTimeout(500)
      return poster()
    }
    state.nextStamp = { stamp: korean, near: [{ key: korean.key, tier: 'silver' }] }
    const app = await look()
    await page.getByRole('button', { name: '1 more Korean film for Silver' }).waitFor({ timeout: 3000 })
    await page.evaluate(() => sessionStorage.setItem('test-in-a-tab', '1'))
    state.asked.length = 0
    const tab = await look()
    if (tab < app + 40) throw new Error(`the poster is ${tab} high in a tab, ${app} in the app`)
    // Not after an answer that earns it either.
    await page.getByRole('button', { name: 'Liked it' }).first().click()
    await page.getByRole('button', { name: /^Undo your answer/ }).waitFor({ timeout: 10_000 })
    await page.waitForTimeout(500)
    if (await page.getByRole('button', { name: /for Silver|Stamp earned/ }).count()) throw new Error('the line is there')
    if (state.asked.includes('/users/next-stamp')) throw new Error('asked for the stamp')
    if ((await poster()) !== tab) throw new Error(`the poster was ${tab} high and is ${await poster()}`)
    await page.evaluate(() => sessionStorage.removeItem('test-in-a-tab'))
  })
  await step('the stamp book: three in a row, and a pin that cannot be kept is taken back in plain words', async () => {
    await page.goto(`${APP}stamps/`)
    const cell = (label) => page.getByRole('button', { name: new RegExp(`^${label}`) })
    await cell('Korean').waitFor({ timeout: 30_000 })
    const tops = await Promise.all(['Korean', 'Tamil', 'French'].map(async (label) => Math.round((await box(cell(label))).y)))
    if (new Set(tops).size !== 1) throw new Error(`not one row: ${tops}`)
    state.pinsFail = true
    await cell('Tamil').click()
    const pin = page.getByRole('switch', { name: 'Pin to my profile' })
    await pin.click()
    await page.getByText('Pinning stamps isn’t ready yet').waitFor({ timeout: 5000 })
    if (await pin.isChecked()) throw new Error('it still says pinned')
    state.pinsFail = false
    await pin.click()
    await page.getByText('Pinning stamps isn’t ready yet').waitFor({ state: 'detached', timeout: 5000 })
    if (JSON.stringify(state.pins) !== JSON.stringify(['cinema:Korean', 'cinema:Tamil'])) throw new Error(`pinned ${JSON.stringify(state.pins)}`)
  })
  await step('a long chat opens at its newest message, and stays where someone reads when another arrives', async () => {
    const say = (id, text, from = 'u-friend') => ({ id, from_user_id: from, to_user_id: user.id, text, created_at: new Date(Date.now() - (100 - id) * 60_000).toISOString(), read_at: '2026-12-30T10:00:00.000Z' })
    state.chat = Array.from({ length: 40 }, (_, i) => say(i + 1, i === 39 ? 'The newest one' : `Message ${i + 1}: ${'the late show again, '.repeat(i % 4)}yes`, i % 3 ? user.id : 'u-friend'))
    await page.goto(`${APP}chat/u-friend/`)
    const newest = page.getByText('The newest one', { exact: true })
    await newest.waitFor({ timeout: 30_000 })
    const composer = page.getByPlaceholder('Message', { exact: true })
    // How far the end of a message is above the box: the list's own margin, not half behind it.
    const above = async (message) => { const [m, c] = [await box(message), await box(composer)]; return c.y - (m.y + m.height) }
    const settled = async (message) => {
      const end = Date.now() + 8000
      let room = await above(message)
      while (!(room > 15 && room < 60) && Date.now() < end) { await page.waitForTimeout(100); room = await above(message) }
      if (!(room > 15 && room < 60)) throw new Error(`the newest message ends ${Math.round(room)} above the box`)
    }
    await settled(newest)
    // Up to read: another message must not pull them down.
    await page.evaluate(() => { const view = [...document.querySelectorAll('div')].find((d) => d.scrollHeight > d.clientHeight + 400 && getComputedStyle(d).overflowY !== 'visible' && d.innerText.includes('The newest one')); view.scrollTop -= 700; window.__view = view })
    await page.waitForTimeout(500)
    const reading = await page.evaluate(() => window.__view.scrollTop)
    state.chat.push(say(99, 'Are you there?'))
    await page.getByText('Are you there?', { exact: true }).waitFor({ state: 'attached', timeout: 10_000 })
    await page.waitForTimeout(500)
    const now = await page.evaluate(() => window.__view.scrollTop)
    if (Math.abs(now - reading) > 2) throw new Error(`pulled from ${reading} to ${now}`)
    // What they send themselves is shown.
    await composer.fill('On my way')
    await page.getByRole('button', { name: 'Send' }).click()
    await settled(page.getByText('On my way', { exact: true }).last())
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// Meet people, first on the People tab: before it opens (how it works, being counted in, a save that fails), then with
// a deck. And the Top 10 game's way in from there.
const deckPerson = (id, name, score, reason) => ({ ...user, id, name, email: '', score, scored: true, sharedCount: 4, sharedLoved: ['Drishyam'], sharedHated: [], reasons: [reason, 'You agree on 9 of 11 films'], topFilms: films.slice(0, 2), hatedFilms: [] })
async function runMeet(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' })))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  const state = { signedIn: true }
  await mockApi(context, state)
  console.log(`${name} (${device})`)
  const shot = (n, fullPage = false) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage })
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await shot(`FAILED-${label.replace(/\W+/g, '-')}`).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  const button = (label) => page.getByRole('button', { name: label, exact: true }).last()

  await step('People opens with Meet people, then the Top 10 game, then the friend challenge', async () => {
    await page.goto(`${APP}dating/`)
    await button('Count me in').waitFor({ timeout: 60_000 })
    await page.waitForTimeout(1500)
    await shot('1-people')
    const tops = []
    for (const label of ['Count me in', 'Make my top 10', 'Send a friend challenge']) tops.push((await button(label).boundingBox()).y)
    if (tops[0] > tops[1] || tops[1] > tops[2]) throw new Error(`wrong order: ${tops.join(', ')}`)
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (wide > 0) throw new Error(`${wide} px too wide`)
    // The three tickets on the game's card lie inside it (the last one was cut off).
    const ticket = await page.getByText('Rajinikanth').first().boundingBox()
    const start = await button('Make my top 10').boundingBox()
    if (ticket.x + ticket.width > start.x + start.width + 4) throw new Error(`the last ticket ends at ${ticket.x + ticket.width}, its card's content at ${start.x + start.width}`)
    await button('Make my top 10').scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    await shot('2-people-top10')
  })
  await step('how it works shows an example, and Back returns', async () => {
    await button('See how it works').click()
    await page.getByText('What you’ll see (example)').waitFor({ timeout: 15_000 })
    await page.waitForTimeout(500)
    await shot('3-how')
    await page.goBack()
    await button('See how it works').waitFor({ timeout: 15_000 })
  })
  await step('Count me in asks who you are; a save that fails keeps the answers, and the next one counts', async () => {
    await button('Count me in').click()
    await page.getByRole('radio', { name: 'Man', exact: true }).click({ timeout: 15_000 })
    await page.getByRole('checkbox', { name: 'Women', exact: true }).click()
    await shot('4-setup')
    state.saveFails = true
    await button('Count me in').click()
    await question(page).getByText('Could not save', { exact: false }).first().waitFor()
    await question(page).getByRole('button', { name: 'OK' }).click()
    await page.getByRole('radio', { name: 'Man', exact: true, checked: true }).waitFor()
    await button('Count me in').click()
    await page.getByText('You’re in', { exact: true }).waitFor({ timeout: 15_000 })
    const sent = state.saves.at(-1)
    if (state.saves.length !== 2 || sent.datingEnabled !== true || sent.gender !== 'male' || sent.interestedIn.join() !== 'female') throw new Error(JSON.stringify(state.saves))
    await shot('5-in')
  })
  await step('the Top 10 game opens from People, and the card carries on where it was left', async () => {
    await button('Make my top 10').click()
    await button('Start').click({ timeout: 15_000 })
    await page.getByRole('checkbox').first().click()
    await button('Close').click()
    await button('Carry on with my top 10').waitFor({ timeout: 15_000 })
  })
  await step('a link to the deck before it opens leads to People', async () => {
    await page.goto(`${APP}meet/`)
    await page.getByText('You’re in', { exact: true }).waitFor({ timeout: 60_000 })
  })
  await step('once open, the card shows the next person and the deck is one tap away', async () => {
    state.platform = { datingLaunched: true }
    state.deck = [deckPerson('u-meera', 'Meera', 87, 'You both can’t stand The Notebook'), deckPerson('u-arjun', 'Arjun', 74, 'You both loved Andhadhun')]
    await page.goto(`${APP}dating/`)
    await page.getByText('Meera is next. You both can’t stand The Notebook.').waitFor({ timeout: 60_000 })
    await page.getByText('2 people in your deck').waitFor()
    await page.waitForTimeout(500)
    await shot('6-open')
    await button('Start meeting people').click()
    await button('Like Meera').waitFor({ timeout: 15_000 })
    await page.waitForTimeout(500)
    await shot('7-deck')
  })
  await step('a quick swipe to pass, then like into a match, then nobody is left', async () => {
    const pass = await button('Pass on Meera').boundingBox()
    await page.mouse.move(330, pass.y - 60)
    await page.mouse.down()
    await page.mouse.move(80, pass.y - 60) // in one piece, the way a busy phone reports it
    await page.mouse.up()
    await button('Like Arjun').click({ timeout: 15_000 })
    await page.getByText('MATCH', { exact: true }).waitFor({ timeout: 15_000 })
    await page.waitForTimeout(600)
    await shot('8-match')
    await button('Keep swiping').click()
    await page.getByText("That's everyone for now").waitFor({ timeout: 15_000 })
    if (state.swipes.join() !== 'pass u-meera,like u-arjun') throw new Error(state.swipes.join())
    await page.goBack()
    await button('Look again').waitFor({ timeout: 15_000 })
  })
  await step('someone who has just left makes way for the next person', async () => {
    state.deck = [deckPerson('u-noor', 'Noor', 66, 'You both loved Parasite'), deckPerson('u-dev', 'Dev', 58, 'You both loved Roma')]
    state.gone = 'u-noor'
    await button('Look again').click()
    await button('Start meeting people').click({ timeout: 15_000 })
    await button('Like Noor').click({ timeout: 15_000 })
    await page.getByText('Noor isn’t available any more.').waitFor({ timeout: 15_000 })
    await button('Pass on Dev').waitFor({ timeout: 15_000 })
    await page.waitForTimeout(500)
    await shot('9-left')
    await button('Pass on Dev').click()
    await page.getByText("That's everyone for now").waitFor({ timeout: 15_000 })
    if (await page.getByText('Noor isn’t available any more.').count()) throw new Error('the note about Noor stayed after the next answer')
    if (state.swipes.at(-1) !== 'pass u-dev') throw new Error(state.swipes.join())
    await page.goBack()
    await button('Look again').waitFor({ timeout: 15_000 })
  })
  await step('without a photo the card asks for one', async () => {
    state.deck = 'no photo'
    await button('Look again').click()
    await button('Add a photo').waitFor({ timeout: 15_000 })
  })
  await step('switched off, it offers the way back in with one tap, and says that people can see you then', async () => {
    state.member = { ...state.member, dating_enabled: false }
    state.deck = [deckPerson('u-lena', 'Lena', 41, 'You both loved Spirited Away')]
    await page.goto(`${APP}dating/`)
    await button('Count me in').waitFor({ timeout: 60_000 })
    await page.getByText('Once you’re in, people you could match with can see you.').waitFor({ timeout: 15_000 })
    await page.waitForTimeout(500)
    await shot('10-off')
    await button('Count me in').click()
    await page.getByText('Lena is next. You both loved Spirited Away.').waitFor({ timeout: 15_000 })
  })
  await step('whether it is open is known from the first moment, also when asking again fails', async () => {
    state.noStatus = true
    await page.goto(`${APP}dating/`)
    await page.getByText('Lena is next. You both loved Spirited Away.').waitFor({ timeout: 60_000 })
    if (await page.getByText('COMING SOON').count()) throw new Error('it says coming soon while it is open')
    await page.goto(`${APP}meet/`)
    await button('Like Lena').waitFor({ timeout: 60_000 })
    state.noStatus = false
  })
  await step('logging out takes the Top 10 list off this device', async () => {
    const list = () => page.evaluate(() => localStorage.getItem('twotickets_top10_2026'))
    if (!(await list())) throw new Error('there was no list to begin with')
    await page.goto(`${APP}settings/`)
    await button('Log out').click({ timeout: 60_000 })
    await page.getByText('Find your people.').waitFor({ timeout: 30_000 })
    if (await list()) throw new Error('the next person on this device would see it')
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// Explore's film search on a slow server: the picks never pass for results, stored films show at once, and a film
// the server finds a little later shows without typing again.
async function runSearch(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' })))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await mockApi(context, { signedIn: true })
  const thugs = { id: 1000, title: 'Thugs of Hindostan', year: 2018, genres: ['Action'], origin_language: 'Hindi' }
  const munna = { id: 1001, title: 'Munna Bhai M.B.B.S.', year: 2003, genres: ['Comedy'], origin_language: 'Hindi' }
  const asked = []
  await page.route(`${API}/movies/search?**`, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q')
    asked.push(q)
    await new Promise((r) => setTimeout(r, 1500))
    const again = asked.filter((x) => x === q).length > 1
    const body = q.startsWith('Thugs') ? { films: again ? [thugs] : [], more: !again } : { films: [munna], more: false }
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': ORIGIN }, body: JSON.stringify(body) }).catch(() => undefined)
  })
  console.log(`${name} (${device})`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nAsked for: ${asked.join(', ')}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  const box = page.getByLabel('Search films')
  await step('Explore opens with its picks', async () => {
    await page.goto(`${APP}taste/`)
    await page.getByText('Editorial picks').waitFor({ timeout: 60_000 })
    await page.getByText('Spirited Away').first().waitFor()
  })
  await step('vanish mode: a rated pick leaves the list, and Undo brings it back', async () => {
    await page.getByRole('button', { name: 'Liked it: Spirited Away' }).click()
    await page.getByText('Liked Spirited Away').waitFor()
    await page.getByRole('button', { name: 'Liked it: Spirited Away' }).waitFor({ state: 'detached', timeout: 5_000 })
    await page.screenshot({ path: `${OUT}/${name}-0-vanished.png` })
    await page.getByRole('button', { name: 'Undo your answer for Spirited Away' }).click()
    await page.getByRole('button', { name: 'Liked it: Spirited Away' }).waitFor()
  })
  await step('Review opens Log a film for that film', async () => {
    await page.getByRole('button', { name: 'Review Spirited Away: log it in your diary' }).click()
    // The Explore screen stays underneath (hidden), so look for what only Log a film shows.
    await page.getByRole('button', { name: /Log it/ }).waitFor({ timeout: 15_000 })
    await page.getByText('Spirited Away').filter({ visible: true }).first().waitFor()
    await page.screenshot({ path: `${OUT}/${name}-0-review.png` })
    await page.goto(`${APP}taste/`)
    await page.getByText('Editorial picks').waitFor({ timeout: 60_000 })
  })
  await step('a tap into the search box brings one line of things to search for; one tap searches, another clears it', async () => {
    const ideas = page.getByRole('button', { name: /^Search for / })
    if (await ideas.count()) throw new Error('they were there before the tap')
    await box.click()
    await ideas.first().waitFor()
    const places = await ideas.evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top)))
    if (places.length !== 10 || new Set(places).size !== 1) throw new Error(`not ten in one line: ${places}`)
    if ((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) > 0) throw new Error('the page got wider than the screen')
    await page.screenshot({ path: `${OUT}/${name}-0-ideas.png` })
    const word = (await ideas.nth(1).innerText()).trim()
    await ideas.nth(1).click()
    await page.getByText('Munna Bhai M.B.B.S.').waitFor()
    if (asked.join() !== word || (await box.inputValue()) !== word) throw new Error(`asked for ${asked.join()}, tapped ${word}`)
    if (await box.evaluate((input) => document.activeElement === input)) throw new Error('the keyboard stays open over the films')
    await page.screenshot({ path: `${OUT}/${name}-0-idea-tapped.png` })
    await page.getByRole('button', { name: `${word}: clear this search` }).click()
    await page.getByText('Editorial picks').waitFor()
    await box.pressSequentially('a')
    await ideas.first().waitFor({ state: 'detached' })
    await box.fill('')
    await ideas.first().waitFor()
    asked.length = 0
  })
  await step('Log a film has the same line, without what isn’t out yet', async () => {
    await page.goto(`${APP}diary-log/`)
    await page.getByText('What did you watch?').waitFor({ timeout: 60_000 })
    await page.getByRole('button', { name: /^Search for / }).first().waitFor()
    if (await page.getByRole('button', { name: 'Search for Upcoming' }).count()) throw new Error('offers films that aren’t out yet')
    await page.screenshot({ path: `${OUT}/${name}-0-log-ideas.png` })
    await page.goto(`${APP}taste/`)
    await page.getByText('Editorial picks').waitFor({ timeout: 60_000 })
  })
  await step('while a search is on its way the picks are gone, and only the finished words were sent', async () => {
    await box.pressSequentially('Thugs of Hindustan', { delay: 60 })
    await page.getByText('Results', { exact: true }).waitFor()
    if (await page.getByText('Spirited Away').count()) throw new Error('a pick stands under Results')
    await page.screenshot({ path: `${OUT}/${name}-1-searching.png` })
    await page.getByText('Looking for more films…').waitFor()
    if (await page.getByText('Nothing found').count()) throw new Error('says nothing was found while still looking')
    await page.screenshot({ path: `${OUT}/${name}-2-looking.png` })
    if (asked.join() !== 'Thugs of Hindustan') throw new Error('sent half-typed words')
  })
  await step('the film found a little later shows without typing again', async () => {
    await page.getByText('Thugs of Hindostan').waitFor({ timeout: 10_000 })
    await page.getByText('Looking for more films…').waitFor({ state: 'detached' })
    await page.screenshot({ path: `${OUT}/${name}-3-found.png` })
  })
  await step('another search replaces it, and clearing the box brings the picks back', async () => {
    await box.fill('Munnabhai')
    await page.getByText('Munna Bhai M.B.B.S.').waitFor()
    if (await page.getByText('Thugs of Hindostan').count()) throw new Error('the last search is still there')
    await page.screenshot({ path: `${OUT}/${name}-4-second.png` })
    await box.fill('')
    await page.getByText('Spirited Away').first().waitFor()
    if (await page.getByText('Munna Bhai M.B.B.S.').count()) throw new Error('a result stands under the picks')
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// Explore's picks with Vanish on, and what follows from an answer: Undo where the film was, a slow or failing server, the
// Perfect 5/5 shelf, a very long diary and the suggestions for the top four. The server here remembers what it is told.
async function runExplore(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' })))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await mockApi(context, { signedIn: true })
  const all = Array.from({ length: 60 }, (_, i) => ({ id: 200 + i, title: `Pick ${i + 1}`, year: 1990 + (i % 30), genres: ['Drama'], origin_language: 'English', myRating: null }))
  const coming = [
    { id: 3025, title: 'Love & War', year: 2027, genres: ['Romance'], origin_language: 'Hindi', myRating: null, upcoming: { on: '2027-01-21' }, credits: { directors: ['Sanjay Leela Bhansali'], cast: ['Ranbir Kapoor', 'Alia Bhatt', 'Vicky Kaushal'], music: [] } },
    { id: 3022, title: 'Varanasi', year: 2027, genres: ['Action'], origin_language: 'Telugu', myRating: null, upcoming: { on: '2027' }, credits: { directors: ['S. S. Rajamouli'], cast: ['Mahesh Babu'], music: ['M. M. Keeravani'] } },
    { id: 3009, title: 'Odiyan: The Age of Illusion', year: 2027, genres: ['Horror'], origin_language: 'Malayalam', myRating: null, upcoming: { on: null } }
  ]
  const server = { answers: new Map(), saved: new Set([207]), diary: [], rated: [], wait: 0, fail: false }
  await page.route(`${API}/movies/**`, async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(new URL(API).pathname, '')
    const method = route.request().method()
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': ORIGIN }, body: JSON.stringify(body) }).catch(() => undefined)
    if (method === 'OPTIONS') return route.fallback()
    if (path === '/movies/editorial') {
      // Films answered but not saved yet still count as unanswered here, as on the real server.
      const open = all.filter((f) => !server.answers.has(f.id))
      return json(200, { films: url.searchParams.get('shuffle') === '0' ? open.slice(0, 15) : [...open.slice(0, 6), ...open.slice(15, 24)] })
    }
    if (path === '/movies/search') return json(200, { films: url.searchParams.get('q') === 'upcoming' ? coming : all.slice(0, 1), more: false })
    if (path === '/movies/watchlist') return json(200, { films: [...coming, ...all].filter((f) => server.saved.has(f.id)) })
    if (path === '/movies/diary') return json(200, { entries: server.diary, rated: server.rated })
    const [, id, what] = path.match(/^\/movies\/(\d+)\/(rate|watchlist|diary)$/) || []
    if (!id) return route.fallback()
    if (server.wait) await new Promise((resolve) => setTimeout(resolve, server.wait))
    if (server.fail) return json(503, { message: 'The server is waking up. Try again.' })
    if (what === 'watchlist') server.saved[method === 'PUT' ? 'add' : 'delete'](Number(id))
    else if (what === 'diary') {
      const { watchedOn, stars, note, rewatch } = route.request().postDataJSON()
      server.diary.unshift({ id: `d${server.diary.length}`, watchedOn, stars, note: note || null, rewatch, loggedAt: '', film: all.find((f) => f.id === Number(id)) })
      return json(201, { entry: server.diary[0] })
    } else if (method === 'DELETE') server.answers.delete(Number(id))
    else {
      const { reaction } = route.request().postDataJSON()
      server.answers.set(Number(id), reaction)
      if (reaction !== 'skip') server.saved.delete(Number(id))
    }
    return json(200, { ok: true, previous: null })
  })
  console.log(`${name} (${device})`)
  const shot = (n) => page.screenshot({ path: `${OUT}/${name}-${n}.png` })
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await shot(`FAILED-${label.replace(/\W+/g, '-')}`).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  const liked = (n) => page.getByRole('button', { name: `Liked it: Pick ${n}`, exact: true })
  const undo = (n) => page.getByRole('button', { name: `Undo your answer for Pick ${n}`, exact: true })
  /** The numbers of the picks shown, from the top. */
  const order = () => page.getByRole('button', { name: /^Liked it: Pick \d+$/ }).evaluateAll((all) => all.map((b) => Number(b.getAttribute('aria-label').match(/\d+$/)[0])))
  const settle = () => page.waitForTimeout(700) // longer than a film takes to fade and leave
  const expectOrder = async (want) => {
    const got = await order()
    if (got.join() !== want.join()) throw new Error(`the picks are ${got.join()}, not ${want.join()}`)
  }
  const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1)
  await step('a film answered far down the page leaves, and Undo is there in sight', async () => {
    await page.goto(`${APP}taste/`)
    await liked(15).waitFor({ timeout: 60_000 })
    await expectOrder(upTo(15))
    await liked(8).scrollIntoViewIfNeeded()
    await liked(8).click()
    await liked(8).waitFor({ state: 'detached', timeout: 5_000 })
    await settle()
    await expectOrder([...upTo(16).filter((n) => n !== 8)])
    const box = await undo(8).boundingBox()
    if (!box || box.y < 0 || box.y + box.height > page.viewportSize().height) throw new Error(`Undo is out of sight: ${JSON.stringify(box)}`)
    if (server.saved.has(207)) throw new Error('the server still has it on the watchlist')
    await shot('1-undo-in-sight')
  })
  await step('Undo puts it back where it was, and back on the watchlist', async () => {
    await undo(8).click()
    await liked(8).waitFor()
    await expectOrder(upTo(16))
    await page.getByRole('button', { name: 'Remove Pick 8 from your watchlist' }).waitFor()
    if (server.answers.size || !server.saved.has(207)) throw new Error('the server was not told')
  })
  await step('Undo at once, while the film is still fading, keeps it', async () => {
    await page.evaluate(async () => {
      const button = (label) => document.querySelector(`[aria-label="${label}"]`)
      button('Liked it: Pick 2').click()
      while (!button('Undo your answer for Pick 2')) await new Promise((resolve) => setTimeout(resolve, 5))
      button('Undo your answer for Pick 2').click()
    })
    await settle()
    await expectOrder(upTo(16))
    if (server.answers.size) throw new Error('the server still has the answer')
  })
  await step('an answer that could not be saved brings the film back to its place, and says so', async () => {
    server.fail = true
    await liked(3).click()
    await page.getByText('The server is waking up. Try again.').waitFor()
    await settle()
    await expectOrder(upTo(16))
    if (await undo(3).count()) throw new Error('offers to undo an answer that was never saved')
    // The same when the server says so only after the film has left, and one more has joined.
    server.wait = 1200
    await liked(3).click()
    await liked(3).waitFor({ state: 'detached' })
    await liked(3).waitFor()
    await expectOrder(upTo(17))
    Object.assign(server, { fail: false, wait: 0 })
  })
  await step('on a slow connection no answered film comes back with the new ones', async () => {
    server.wait = 2500
    // Not with the mouse: the films move up while the ones above them leave, and a tap at that very moment misses its button.
    for (const n of [1, 2, 3, 4, 5, 6]) await liked(n).evaluate((b) => b.click())
    await page.waitForTimeout(4000)
    server.wait = 0
    const got = await order()
    if (got.some((n) => n <= 6) || new Set(got).size !== got.length || got.length < 14) throw new Error(`the picks are ${got.join()}`)
    if (server.answers.size !== 6) throw new Error(`${server.answers.size} answers saved, not 6`)
  })
  await step('“Make it 5/5” tapped twice logs the film once, and You shows it', async () => {
    const top = (await order())[0]
    await liked(top).click()
    await page.getByRole('button', { name: `Make Pick ${top} a five-star film` }).evaluate((b) => { b.click(); b.click() })
    await page.getByText(`Pick ${top} is in your Perfect 5/5`).waitFor()
    await settle()
    if (server.diary.length !== 1) throw new Error(`logged ${server.diary.length} times`)
    await page.goto(`${APP}profile/`)
    await page.getByText('Perfect 5/5 · 1').waitFor({ timeout: 60_000 })
    await shot('2-perfect')
  })
  await step('a diary of 1,500 films opens, and only the ones near the screen are drawn', async () => {
    server.rated = Array.from({ length: 1500 }, (_, i) => ({ rating: ['love', 'meh', 'hate'][i % 3], ratedAt: new Date(Date.UTC(2026, 11, 1, 12) - i * 8 * 3600_000).toISOString(), film: { id: 5000 + i, title: `Seen ${i + 1}`, year: 2000, genres: ['Drama'] } }))
    await page.goto(`${APP}diary/`)
    await page.getByRole('button', { name: /^Seen 1, rated Liked it/ }).waitFor({ timeout: 60_000 })
    const drawn = await page.getByRole('button', { name: /^Seen \d+, rated/ }).count()
    if (drawn > 300) throw new Error(`${drawn} films drawn at once`)
    await shot('3-diary')
    // Down the list the next ones come.
    const later = page.getByRole('button', { name: /^Seen 60, rated/ })
    for (let i = 0; i < 60 && !(await later.count()); i++) {
      // A screen further each time, as a finger would. The rows themselves come and go, so not by them.
      await page.evaluate(() => {
        const list = [...document.querySelectorAll('div')].find((d) => d.scrollHeight > d.clientHeight + 500 && /auto|scroll/.test(getComputedStyle(d).overflowY))
        list.scrollTop += list.clientHeight
      })
      await page.waitForTimeout(100)
    }
    await later.waitFor()
  })
  await step('a film that isn’t out yet shows when it is, and can be saved but not rated, reviewed or picked', async () => {
    await page.goto(`${APP}taste/`)
    await page.getByRole('textbox', { name: 'Search films' }).fill('upcoming', { timeout: 60_000 })
    for (const words of ['Out 21 January 2027', 'Coming in 2027', 'Not out yet', 'With Ranbir Kapoor, Alia Bhatt, Vicky Kaushal', 'Directed by S. S. Rajamouli · Music by M. M. Keeravani']) await page.getByText(words, { exact: true }).waitFor()
    const asked = await page.getByRole('button', { name: /^(Liked it|Didn’t like|So-so|Not seen): |^Review / }).count()
    if (asked) throw new Error(`${asked} buttons ask about films nobody has seen`)
    await shot('5-upcoming')
    await page.getByRole('button', { name: 'Save Love & War to your watchlist' }).click()
    await page.getByRole('button', { name: 'Remove Love & War from your watchlist' }).waitFor()
    await page.goto(`${APP}watchlist/`)
    await page.getByText('Out 21 January 2027', { exact: true }).waitFor({ timeout: 60_000 })
    if (await page.getByRole('button', { name: /^Watched Love & War/ }).count()) throw new Error('it can be logged as watched')
    await shot('6-watchlist')
    await page.goto(`${APP}diary-log/`)
    await page.getByRole('textbox', { name: 'Search films' }).fill('upcoming', { timeout: 60_000 })
    await page.getByText('Coming in 2027', { exact: true }).waitFor()
    if (await page.getByRole('button', { name: /^Log: / }).count()) throw new Error('it can be logged in the diary')
  })
  await step('choosing a film for the top four offers the five-star film first', async () => {
    await page.goto(`${APP}edit-profile/`)
    await page.getByRole('button', { name: /^Add a film you love/i }).first().click({ timeout: 60_000 })
    await page.getByText('Suggestions', { exact: true }).waitFor()
    const first = await page.getByRole('button', { name: /^Love it: / }).first().getAttribute('aria-label')
    if (!first.endsWith(server.diary[0].film.title)) throw new Error(`the first one offered is ${first}`)
    await shot('4-suggestions')
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// The films change at 00:00 UTC, half past five in the morning in India, while Today is open and the phone has no
// connection. The page's clock is Playwright's, so the night passes in a moment.
async function runNewDay(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' })))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  const state = { signedIn: true, member: { streak: { current: 2, best: 3 } } } // not their first day
  await mockApi(context, state)
  console.log(`${name} (${device})`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  const sorry = page.getByText('Couldn’t refresh today’s films.')
  await step('Today is open a minute before the films change', async () => {
    await page.clock.install({ time: new Date('2026-12-20T23:59:00Z') })
    await page.goto(APP)
    await page.getByText('Daily #1', { exact: true }).waitFor({ timeout: 60_000 })
  })
  await step('without a connection the day before stays, and the screen says so', async () => {
    Object.assign(state, { away: true, number: 2 })
    await context.setOffline(true)
    await page.clock.runFor(100_000)
    await sorry.waitFor({ timeout: 10_000 })
    if (!(await page.getByText('Daily #1', { exact: true }).count())) throw new Error('the films from before are gone')
    await page.screenshot({ path: `${OUT}/${name}-1-no-connection.png` })
  })
  await step('with the connection back, the new ten come by themselves', async () => {
    state.away = false
    await context.setOffline(false)
    await page.clock.runFor(31_000)
    await page.getByText('Daily #2', { exact: true }).waitFor({ timeout: 10_000 })
    await page.getByText(/^New ten for /).waitFor()
    if (await sorry.count()) throw new Error('still says that the films could not be refreshed')
    await page.screenshot({ path: `${OUT}/${name}-2-new-ten.png` })
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// Today's ten, all answered.
const TEN = ['love', 'hate', 'love', 'skip', 'love', 'meh', 'hate', 'love', 'skip', 'love']
const dailyResults = {
  level: { number: 2, key: 'regular', name: 'Regular', emoji: '🍿', finish: null, count: 37, from: 25, next: { name: 'Front Row', emoji: '🎟️', at: 50, left: 13, gives: 'your rarest favourite and a silver card' } },
  day: '2026-12-23', number: 42, played: 10, total: 10, complete: true, agreed: 5, comparable: 7, mostDivisive: null, crowdFavourite: null,
  shareText: 'TwoTickets Daily #42', streak: { current: 6, best: 9, playedToday: true },
  films: TEN.map((myRating, i) => ({ id: 100 + i, title: `Film ${i + 1}`, year: 2001 + i, genres: ['Drama'], myRating, likes: 8, dislikes: 2, notSeen: 1, likedPercent: 80 }))
}

// Someone who has rated a lot: the longest names and every favourite.
// A diary with 40 films on 16 days of last month and 3 films the month before: whatever day it is today, last month is the
// one to show.
function monthsOfFilms() {
  const now = new Date()
  const at = (back, day) => new Date(now.getFullYear(), now.getMonth() - back, day, 12)
  const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const film = (id, title) => ({ id, title, year: 2026, genres: ['Drama'], origin_language: 'ml' })
  const days = [1, 2, 3, 5, 6, 8, 9, 10, 12, 13, 14, 15, 19, 20, 24, 28]
  return {
    month: at(1, 1).toLocaleDateString('en', { month: 'long' }),
    before: at(2, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' }),
    entries: [
      { id: 'e1', watchedOn: iso(at(1, 24)), stars: 9, note: null, rewatch: false, loggedAt: '', film: film(901, 'The Hunger Games: Sunrise on the Reaping') },
      { id: 'e2', watchedOn: iso(at(1, 12)), stars: 10, note: null, rewatch: false, loggedAt: '', film: film(902, 'Drishyam 3') }
    ],
    rated: [
      ...Array.from({ length: 38 }, (_, i) => ({ rating: i % 3 ? 'love' : 'meh', ratedAt: at(1, days[i % 16]).toISOString(), film: film(910 + i, `Rated ${i}`) })),
      ...[['Bethlehem Kudumba Unit', 'love'], ['The Odyssey', 'love'], ['Toy Story 5', 'hate']].map(([title, rating], i) => ({ rating, ratedAt: at(2, 20 - i * 6).toISOString(), film: film(960 + i, title) }))
    ]
  }
}

const tasteStats = {
  liked: 188, disliked: 61, notSeen: 40, soSo: 14, likeRate: 71, leastLikedGenres: [],
  topGenres: [{ name: 'Drama', count: 40 }], topLanguages: [{ name: 'Malayalam', count: 30 }], topDecades: [{ name: '2010s', count: 50 }],
  personality: {
    key: 'region', name: 'Southeast Asian Cinema Explorer', emoji: '🧳', ready: true, colors: ['#023E8A', '#FF6D00'],
    tagline: 'You know one cinema inside out, its stars, its classics and its new releases.',
    traits: ['Bong Joon-ho fan 🎬', 'Films in 12 languages 🌍', '8 decades of films ⏳', 'Film buff 🎓']
  },
  level: { number: 5, key: 'cinephile', name: 'Cinephile', emoji: '🏆', finish: 'platinum', count: 263, from: 250, next: { name: 'Living Archive', emoji: '👑', at: 500, left: 237, gives: 'the rainbow card, the finest there is' } },
  favourites: [{ key: 'decade', value: 'The 1990s' }, { key: 'gem', value: 'The Umbrellas of Cherbourg and Other Stories' }, { key: 'star', value: 'Mohanlal' }, { key: 'director', value: 'Lijo Jose Pellissery' }]
}

// The picture to share is drawn by a library, not the browser: it must look like what is on the screen.
async function likeOnScreen(page, picture, shown, file) {
  // On a screen tall enough to show all of it: buttons lie over the rest.
  const size = page.viewportSize()
  await page.setViewportSize({ width: size.width, height: 1200 })
  await page.waitForTimeout(400)
  await shown.scrollIntoViewIfNeeded()
  const real = `data:image/png;base64,${(await shown.screenshot({ path: `${OUT}/${file}.png` })).toString('base64')}`
  await page.setViewportSize(size)
  // Where TwoTickets' mark stands, in parts of the picture.
  const mark = await shown.evaluate((card) => {
    const [all, one] = [card, [...card.querySelectorAll('img')].at(-1)].map((el) => el?.getBoundingClientRect())
    return one && [(one.left - all.left) / all.width, (one.top - all.top) / all.height, one.width / all.width, one.height / all.height]
  })
  const { apart, sharp } = await page.evaluate(async ([addresses, place]) => {
    const [W, H] = [160, 284]
    const images = await Promise.all(addresses.map(async (address) => {
      const image = new Image()
      image.src = address
      await image.decode()
      return image
    }))
    const small = (image, right = 0, down = 0) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
      const draw = canvas.getContext('2d')
      draw.imageSmoothingQuality = 'high'
      draw.drawImage(image, right, down, W, H)
      return draw.getImageData(0, 0, W, H).data
    }
    const [picture, screen] = images
    const two = small(screen)
    // The worst tenth of the picture, so a missing title can't hide in the average.
    const worst = (one) => Math.max(...Array.from({ length: 10 }, (_, band) => {
      let sum = 0
      const from = Math.floor((band * H) / 10) * W * 4
      const to = Math.floor(((band + 1) * H) / 10) * W * 4
      for (let i = from; i < to; i++) sum += Math.abs(one[i] - two[i])
      return sum / (to - from)
    }))
    // Safari draws all of it a point (half of one here) higher or lower than its screen: nobody sees that, but heavy letters
    // made it count more than a missing line. A squeezed picture fits nowhere, however it is moved.
    const apart = Math.min(...[-0.5, 0, 0.5].flatMap((right) => [-0.5, 0, 0.5].map((down) => worst(small(picture, right, down)))))
    // How much changes from dot to dot where the mark is, against the same place on the screen: a blurred one changes little.
    const edges = (image) => {
      const [w, h] = [96, 88]
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const draw = canvas.getContext('2d')
      draw.drawImage(image, place[0] * image.naturalWidth, place[1] * image.naturalHeight, place[2] * image.naturalWidth, place[3] * image.naturalHeight, 0, 0, w, h)
      const { data } = draw.getImageData(0, 0, w, h)
      let sum = 0
      for (let i = 4; i < data.length; i++) if (i % (w * 4) > 3) sum += (data[i] - data[i - 4]) ** 2
      return sum
    }
    return { apart, sharp: place ? edges(picture) / edges(screen) : 1 }
  }, [[picture, real], mark])
  console.log(`    apart from the screen by ${apart.toFixed(1)} of 255 at worst; the mark is ${Math.round(sharp * 100)} % as sharp`)
  if (apart > 12) throw new Error(`the picture doesn't look like the one on the screen: ${apart.toFixed(1)}`)
  if (sharp < 0.6) throw new Error(`TwoTickets' mark is blurred: ${Math.round(sharp * 100)} % as sharp as on the screen`)
}

// "Share my results" hands the phone's share sheet the picture itself, and closing the sheet doesn't open another. The
// share sheet is a stand-in: it notes what it was given and answers as window.__sheet says.
async function runShare(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => {
    localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }))
    window.__given = []
    const define = (key, value) => Object.defineProperty(Navigator.prototype, key, { configurable: true, value })
    define('canShare', () => true)
    define('share', async (what) => {
      const file = what.files?.[0]
      const picture = file && (await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(file) }))
      window.__given.push({ keys: Object.keys(what), type: file?.type, picture })
      if (window.__sheet) throw new DOMException('stand-in', window.__sheet)
    })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await onQuestion(page, (text) => { errors.push(`message: ${text}`) })
  const state = { signedIn: true, results: dailyResults }
  await mockApi(context, state)
  console.log(`${name} (${device})`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  const button = page.getByRole('button', { name: 'Share', exact: true })
  const tap = async (sheet, times) => {
    await page.evaluate((answer) => { window.__sheet = answer }, sheet)
    await button.click()
    await page.waitForFunction((n) => window.__given.length >= n, times, { timeout: 30_000 })
    // Time enough for a second sheet, if one were to open.
    await page.waitForTimeout(1500)
    const given = await page.evaluate(() => window.__given)
    if (given.length !== times) throw new Error(`the share sheet opened ${given.length} times, not ${times}`)
    return given.at(-1)
  }
  const drawn = async (given) => {
    const seen = await page.evaluate(async (address) => {
      const image = new Image()
      image.src = address
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const draw = canvas.getContext('2d')
      draw.drawImage(image, 0, 0)
      const data = draw.getImageData(0, 0, canvas.width, canvas.height).data
      const colours = new Set()
      for (let i = 0; i < data.length; i += 4 * 97) colours.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`)
      return { width: canvas.width, height: canvas.height, colours: colours.size }
    }, given.picture)
    console.log(`    ${seen.width}x${seen.height}, ${Math.round((given.picture.length * 3) / 4096)} KB`)
    // Story-shaped, as sharp as the screen, and not an empty rectangle.
    if (seen.width < 700 || Math.abs(seen.height / seen.width - 533 / 300) > 0.02 || seen.colours < 20) throw new Error(JSON.stringify(seen))
  }
  await step('the finished day is a ticket stub, and how everyone voted folds out of it', async () => {
    await page.goto(`${APP}home/`)
    await page.getByRole('button', { name: 'See how everyone voted' }).waitFor({ timeout: 60_000 })
    await page.screenshot({ path: `${OUT}/${name}-0-ticket.png` })
    await page.getByRole('button', { name: 'See how everyone voted' }).click()
    await page.getByText('Bars show how many people liked each film').waitFor()
    await page.screenshot({ path: `${OUT}/${name}-0-ticket-open.png` })
  })
  await step('a finished day says how far the next level is, and You shows the level and what it gave', async () => {
    const way = page.getByRole('button', { name: '13 more films to Front Row' })
    await way.waitFor()
    state.stats = tasteStats
    const own = page.viewportSize()
    for (const width of [320, own.width]) {
      await page.setViewportSize({ width, height: own.height })
      await way.scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${OUT}/${name}-1-next-level-${width}.png` })
    }
    await way.click()
    await page.getByText('Southeast Asian Cinema Explorer').first().waitFor({ timeout: 30_000 })
    for (const words of ['Rarest favourite', 'Lijo Jose Pellissery', 'Level 5 · 263 films rated', '237 more films to Living Archive']) await page.getByText(words).first().waitFor()
    if (await page.getByText('Film buff 🎓').count()) throw new Error('the level is said twice')
    for (const width of [320, own.width]) {
      await page.setViewportSize({ width, height: 1500 })
      await page.waitForTimeout(400)
      const wide = await page.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth)
      if (wide > 0) throw new Error(`You is ${wide} px too wide at ${width}`)
      await page.screenshot({ path: `${OUT}/${name}-1-you-${width}.png` })
    }
    await page.setViewportSize(own)
  })
  await step('the daily ten is shared as a picture', async () => {
    await page.goto(`${APP}home/`)
    await page.getByRole('button', { name: 'Share my results' }).click({ timeout: 60_000 })
    await page.getByText('My ten').waitFor()
    const given = await tap(null, 1)
    if (given.keys.join() !== 'files' || given.type !== 'image/png') throw new Error(`shared ${JSON.stringify({ ...given, picture: undefined })}`)
    writeFileSync(`${OUT}/${name}-shared-picture.png`, Buffer.from(given.picture.split(',')[1], 'base64'))
    await drawn(given)
    await likeOnScreen(page, given.picture, page.getByTestId('story-picture'), `${name}-ten`)
  })
  await step('closing the share sheet opens nothing else', async () => { await tap('AbortError', 2) })
  await step('when the browser wants another tap, it says so and the next one shares', async () => {
    await tap('NotAllowedError', 3)
    await page.getByText('Your picture is ready. Tap Share once more.').waitFor({ timeout: 5_000 })
    await tap(null, 4)
    if (await page.getByText('Your picture is ready.').count()) throw new Error('still asks for another tap')
  })
  await step('the film personality is shared as a picture, and the taste card stays private', async () => {
    state.stats = tasteStats
    await page.goto(`${APP}profile/`)
    await page.getByRole('button', { name: 'Share as a picture' }).click({ timeout: 60_000 })
    await page.getByText('What\'s yours?').waitFor()
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${OUT}/${name}-2-personality.png` })
    // The longest name, line and favourites still leave room for the last two lines.
    const box = (words) => page.getByText(words, { exact: true }).last().boundingBox()
    const [last, ask, site] = [await box('Mohanlal'), await box('What\'s yours?'), await page.getByText('🎟️ TwoTickets ·').last().boundingBox()]
    const card = await page.getByText('MY FILM PERSONALITY').last().evaluate((el) => { let at = el; while (at.getBoundingClientRect().height < 533) at = at.parentElement; return at.getBoundingClientRect().bottom })
    if (last.y + last.height > ask.y || site.y + site.height > card - 12) throw new Error(`the picture is too full: ${JSON.stringify({ last, ask, site, card })}`)
    const given = await tap(null, 1)
    if (given.keys.join() !== 'files' || given.type !== 'image/png') throw new Error(`shared ${JSON.stringify({ ...given, picture: undefined })}`)
    writeFileSync(`${OUT}/${name}-shared-personality.png`, Buffer.from(given.picture.split(',')[1], 'base64'))
    await drawn(given)
    await likeOnScreen(page, given.picture, page.getByTestId('story-picture'), `${name}-personality`)
    await page.getByRole('button', { name: 'Not now' }).click()
    await page.getByRole('button', { name: 'Make public…' }).waitFor()
  })
  await step('a month of films is shared as a picture, from You: the last month with films, and another film of the month', async () => {
    const card = page.getByRole('button', { name: /^My month in films/ }).or(page.getByText('My month in films')).first()
    await card.click()
    await page.getByText('No films yet.').waitFor()
    state.diary = 'fails'
    await card.click()
    await page.getByText('Could not load your films.').waitFor({ timeout: 30_000 })
    state.diary = monthsOfFilms()
    await card.click()
    const shown = page.getByTestId('month-picture')
    await shown.waitFor()
    await page.waitForTimeout(600)
    const text = await shown.innerText()
    for (const words of [state.diary.month.toUpperCase(), 'my month in films', '40', 'FILMS', '16', 'DAYS', 'DRISHYAM 3', '5 STARS']) if (!text.includes(words)) throw new Error(`"${words}" is missing: ${text.replace(/\s+/g, ' ')}`)
    await page.screenshot({ path: `${OUT}/${name}-3-month.png` })
    const given = await tap(null, 2) // the personality was the first
    if (given.type !== 'image/png') throw new Error(`shared ${given.type}`)
    writeFileSync(`${OUT}/${name}-shared-month.png`, Buffer.from(given.picture.split(',')[1], 'base64'))
    await drawn(given)
    await likeOnScreen(page, given.picture, shown, `${name}-month`)
    await page.getByRole('button', { name: 'Another film of the month' }).click()
    await shown.getByText('THE HUNGER GAMES: SUNRISE ON THE REAPING').waitFor()
    await page.screenshot({ path: `${OUT}/${name}-3-month-other.png` })
    await page.getByRole('button', { name: 'Not now' }).click()
    await shown.waitFor({ state: 'detached' })
  })
  await step('every month in the diary has its picture; a quiet one names its films', async () => {
    await page.goto(`${APP}diary/`)
    const months = page.getByRole('button', { name: /^Share .* as a picture$/ })
    await months.first().waitFor({ timeout: 60_000 })
    await page.screenshot({ path: `${OUT}/${name}-3-diary.png` })
    // Only the rows near the screen are drawn: down to the month before.
    const quiet = page.getByRole('button', { name: `Share ${state.diary.before} as a picture` })
    for (let i = 0; i < 40 && !(await quiet.count()); i++) {
      // At once: the list may draw its rows again while Playwright waits for one to stand still.
      await page.getByRole('button', { name: /^Rated/ }).last().evaluate((row) => row.scrollIntoView())
      await page.waitForTimeout(100)
    }
    await quiet.click()
    const shown = page.getByTestId('month-picture')
    await shown.getByText('2 OUT OF 3 LOVED').waitFor()
    await page.waitForTimeout(600)
    if (await page.getByRole('button', { name: 'Another film of the month' }).count()) throw new Error('a quiet month has no film of the month to change')
    await page.screenshot({ path: `${OUT}/${name}-3-month-quiet.png` })
    const given = await tap(null, 1)
    writeFileSync(`${OUT}/${name}-shared-quiet-month.png`, Buffer.from(given.picture.split(',')[1], 'base64'))
    await likeOnScreen(page, given.picture, shown, `${name}-quiet-month`)
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// Film lists: the row on People, making one (title, films, their order), what a friend sees, the picture to share, and the
// link for somebody without an account. Where the server doesn't have them, the app shows no trace of them.
async function runLists(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.addInitScript(() => {
    if (!sessionStorage.getItem('test-no-account')) localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }))
    window.__given = []
    const define = (key, value) => Object.defineProperty(Navigator.prototype, key, { configurable: true, value })
    define('canShare', () => true)
    define('share', async (what) => {
      const file = what.files?.[0]
      window.__given.push({ text: what.text, picture: file && (await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(file) })) })
    })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await onQuestion(page, () => undefined)
  const state = { signedIn: true, lists: null, platform: {} }
  await mockApi(context, state)
  console.log(`${name} (${device})`)
  const step = async (label, fn) => {
    try {
      await fn()
      if (errors.length) throw new Error('an error on the page')
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}\nAsked lately:\n${state.log.join('\n')}\nOn the server: ${JSON.stringify(state.lists)}`)
    }
  }
  const shot = (n) => page.screenshot({ path: `${OUT}/${name}-${n}.png` })
  // Right after a tap on a button, Safari's engine loses what a test types: the tap that ends takes the focus with it. A person
  // would see it in the box and type again, and so does this. What counts for the app is that it saves what the box shows.
  const title = async (words) => {
    const box = page.getByLabel('Title of the list')
    for (let tries = 1; ; tries += 1) {
      await box.fill(words, { timeout: 60_000 })
      await page.waitForTimeout(150)
      if ((await box.inputValue()) === words) return
      if (tries === 4) throw new Error(`the title says ${await box.inputValue()}`)
      console.log(`    typed again: the box said “${await box.inputValue()}”`)
    }
  }
  const button = (words) => page.getByRole('button', { name: words, exact: true })
  const wall = () => page.getByRole('button', { name: /Move or take out$/ }).count()

  await step('switched off on the server, People shows nothing of it', async () => {
    await page.goto(`${APP}dating/`)
    await page.getByText('Play with friends').waitFor({ timeout: 60_000 })
    await page.waitForTimeout(500)
    if (await page.getByText('Film lists').count()) throw new Error('the row is there')
  })
  await step('switched on, the row comes first: a new list, mine, then a friend’s', async () => {
    state.platform = { filmLists: true }
    state.lists = [
      { code: 'MINE2222', title: 'Films that made me cry', ids: [101, 102, 90], by: 'Asha', mine: true, out: 90 },
      { code: 'NMLA2222', title: 'Most awaited of 2027', ids: [90, 103, 104, 105], by: 'Nila' }
    ]
    await page.goto(`${APP}dating/`)
    await button('Most awaited of 2027. Nila · 4 films').waitFor({ timeout: 60_000 })
    await button('Films that made me cry. You · 3 films').waitFor()
    const [row, play] = [await button('New film list').boundingBox(), await page.getByText('Play with friends').boundingBox()]
    if (row.y > play.y) throw new Error('the row is under the games')
    await page.waitForTimeout(600)
    await shot('1-people')
  })
  await step('a new list: a title, films with their numbers, moved and taken out', async () => {
    await button('New film list').click()
    await title('Rainy Sundays')
    for (const n of [1, 2, 3, 4]) await button(`Add Film ${n}, ${1999 + n}`).click()
    if ((await wall()) !== 4) throw new Error(`${await wall()} films on the wall`)
    if (await button('Add Film 1, 2000').count()) throw new Error('a film on the list can be added again')
    await button('4. Film 4. Move or take out').click()
    await button('Earlier').click()
    await button('Earlier').click()
    await page.getByText('Film 4: number 2').waitFor()
    await button('3. Film 2. Move or take out').click()
    await button('Take out').click()
    await page.getByText('Tap a film to move it or take it out.').waitFor()
    await shot('2-make')
  })
  await step('a page that reloads keeps the list that isn’t saved yet; a refused title says so and loses nothing', async () => {
    await page.reload()
    await button('3. Film 3. Move or take out').waitFor({ timeout: 60_000 })
    if ((await page.getByLabel('Title of the list').inputValue()) !== 'Rainy Sundays') throw new Error('the title is gone')
    state.listFails = true
    await button('Done · 3 films').click()
    await page.getByText('Please use a different title.').waitFor()
    if ((await wall()) !== 3) throw new Error('the films are gone')
  })
  await step('saved once, also with two quick taps, and it opens', async () => {
    await button('Done · 3 films').dblclick()
    await page.getByRole('heading', { name: 'Rainy Sundays' }).waitFor()
    await page.getByText('By you · 3 films').waitFor()
    const made = state.lists.filter((list) => list.title === 'Rainy Sundays')
    if (made.length !== 1 || made[0].ids.join() !== '101,104,103') throw new Error(JSON.stringify(made))
    await page.waitForTimeout(600)
    await shot('3-mine')
  })
  await step('the picture to share has every poster, and looks like the one on the screen', async () => {
    await button('Share as a picture').click()
    const picture = page.getByTestId('list-picture')
    await picture.waitFor()
    await page.waitForTimeout(600)
    await shot('4-picture')
    await button('Share').click()
    await page.waitForFunction(() => window.__given.length === 1, null, { timeout: 30_000 })
    const [{ picture: given }] = await page.evaluate(() => window.__given)
    if (!given) throw new Error('no picture was shared')
    writeFileSync(`${OUT}/${name}-4-shared.png`, Buffer.from(given.split(',')[1], 'base64'))
    await likeOnScreen(page, given, picture, `${name}-4-on-screen`)
    await button('Not now').click()
  })
  await step('the link goes out with the title', async () => {
    await button('Send the link').click()
    await page.waitForFunction(() => window.__given.length === 2)
    const { text } = await page.evaluate(() => window.__given[1])
    if (!text.includes('Rainy Sundays') || !text.includes('/list/?code=NEWW2222')) throw new Error(text)
  })
  await step('changed, it shows the change; a new list starts empty', async () => {
    await button('Change the list').click()
    await title('Rainy Mondays')
    await button('Done · 3 films').click()
    await page.getByRole('heading', { name: 'Rainy Mondays' }).waitFor()
    await page.goto(`${APP}film-list/`)
    await page.getByText('No films yet. Add the first one below.').waitFor({ timeout: 60_000 })
  })
  await step('a page that the browser loaded again still leads on once it is saved: a list, a film, the profile', async () => {
    await page.goto(`${APP}film-list/?code=NEWW2222`)
    await title('Rainy Tuesdays')
    await button('Done · 3 films').click()
    await page.getByRole('heading', { name: 'Rainy Tuesdays' }).waitFor()
    await page.goto(`${APP}diary-log/?filmId=101&title=Film%201&year=2000`)
    await button('Log it').click({ timeout: 60_000 })
    await page.getByRole('button', { name: /^Film 1, watched / }).waitFor()
    await page.goto(`${APP}edit-profile/`)
    await button('Save').click({ timeout: 60_000 })
    await button('Settings').waitFor()
  })
  await step('twenty films fit the list and its picture, and no more can be added', async () => {
    await page.goto(`${APP}film-list/`)
    await title('The twenty films I would take to a very small desert island')
    for (let n = 1; n <= 20; n += 1) await button(`Add Film ${n}, ${1999 + n}`).click()
    await page.getByText('A list holds up to 20 films.').waitFor()
    await button('Done · 20 films').click()
    await button('Share as a picture').click()
    const picture = page.getByTestId('list-picture')
    await picture.waitFor()
    await page.waitForTimeout(600)
    await shot('5-twenty')
    const cut = await picture.evaluate((card) => {
      const all = card.getBoundingClientRect()
      return [...card.querySelectorAll('*')].filter((el) => el.childElementCount === 0 && /^\d+$/.test(el.textContent)).map((el) => el.getBoundingClientRect()).filter((box) => box.bottom > all.bottom - 40 || box.right > all.right || box.left < all.left).length
    })
    if (cut) throw new Error(`${cut} numbers lie outside the picture`)
    await button('Not now').click()
  })
  await step('one’s own list says which film came out; a friend’s has nothing to tap but Report', async () => {
    await page.goto(`${APP}list/?code=MINE2222`)
    await page.getByText('Kathanar is out').waitFor({ timeout: 60_000 })
    await page.getByText('It’s number 3 on your list.').waitFor()
    await page.goto(`${APP}list/?code=NMLA2222`)
    await page.getByText('By Nila · 4 films').waitFor({ timeout: 60_000 })
    const buttons = await page.getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') || b.textContent))
    if (buttons.join() !== 'Back,Report this list') throw new Error(`buttons: ${buttons}`)
    if (await page.getByText('is out').count()) throw new Error('a friend’s list speaks of the release')
    await page.waitForTimeout(500)
    await shot('6-friend')
    await button('Report this list').click()
    await page.getByText('Something else').waitFor()
  })
  await step('deleted after a question, it is gone from People and its link says so', async () => {
    await page.goto(`${APP}film-list/?code=MINE2222`)
    await button('Delete this list').click({ timeout: 60_000 })
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await button('Most awaited of 2027. Nila · 4 films').waitFor()
    if (await button('Films that made me cry. You · 3 films').count()) throw new Error('it is still in the row')
    await page.goto(`${APP}list/?code=MINE2222`)
    await page.getByText('This list isn’t there any more.').waitFor({ timeout: 60_000 })
  })
  await step('somebody without an account opens the link and can look', async () => {
    await page.evaluate(() => { sessionStorage.setItem('test-no-account', '1'); localStorage.clear() })
    state.signedIn = false
    await page.goto(`${APP}list/?code=NMLA2222`)
    await page.getByRole('heading', { name: 'Most awaited of 2027' }).waitFor({ timeout: 60_000 })
    await page.getByText('By Nila · 4 films').waitFor()
    if (await button('Report this list').count()) throw new Error('a report needs an account')
    await page.waitForTimeout(500)
    await shot('7-no-account')
    await button('Open TwoTickets').click()
    await page.getByText('Find your people.').waitFor()
  })
  await browser.close()
}

// "My top 10 of 2026" (app/top10): a whole game signed out, with no server; the picture, the friend's link and the
// comparison; and that nothing falls off a small phone.
async function runTopTen(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED, serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', locale: 'en-IN' })
  await context.addInitScript(() => {
    window.__given = []
    const define = (key, value) => Object.defineProperty(Navigator.prototype, key, { configurable: true, value })
    define('canShare', () => true)
    define('share', async (what) => {
      const file = what.files?.[0]
      const picture = file && (await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(file) }))
      window.__given.push({ text: what.text, type: file?.type, picture })
    })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await context.route(`${API}/**`, (route) => route.abort())
  console.log(`${name} (${device})`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  const tickets = page.getByRole('button').filter({ hasText: 'ADMIT TWO' })
  const share = page.getByRole('button', { name: 'Share the picture' })
  // Everything the game needs is on the screen, whole, without scrolling.
  const allOnScreen = async () => {
    const { width, height } = page.viewportSize()
    const parts = [tickets.nth(0), tickets.nth(1), page.getByRole('button', { name: 'Undo the last tap' }), page.getByLabel(/places settled/)]
    for (const part of parts) {
      const box = await part.boundingBox()
      if (!box || box.x < -4 || box.y < -1 || box.x + box.width > width + 4 || box.y + box.height > height + 1) throw new Error(`off the screen (${width}x${height}): ${JSON.stringify(box)}`)
    }
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) throw new Error('the page scrolls sideways')
  }
  // Taps the ticket whose title comes first in the alphabet (or last), like someone with firm opinions.
  const playOut = async (last) => {
    let taps = 0
    while (!(await share.count())) {
      if (++taps > 90) throw new Error('the game never ended')
      const titles = [await tickets.nth(0).getAttribute('aria-label'), await tickets.nth(1).getAttribute('aria-label')]
      await tickets.nth((titles[0] < titles[1]) === last ? 1 : 0).click()
      await page.waitForFunction((was) => {
        const now = [...document.querySelectorAll('[role=button]')].filter((b) => b.textContent.includes('ADMIT TWO')).map((b) => b.getAttribute('aria-label'))
        return now.length === 0 || now.join() !== was
      }, titles.join(), { timeout: 5_000 })
    }
    return taps
  }
  const films = page.getByRole('checkbox')
  const chosen = page.getByRole('checkbox', { checked: true })
  const inOrder = page.getByRole('button', { name: /^Put my \d+ in order$/ })
  // Taps films from the top of the page until ten are in.
  const chooseTen = async () => {
    for (let i = 0; (await chosen.count()) < 10; i++) if ((await films.nth(i).getAttribute('aria-checked')) !== 'true') await films.nth(i).click()
  }
  let link = ''
  await step('starts without an account or a server: twenty films to choose from', async () => {
    await page.goto(`${APP}top10/`)
    await page.getByRole('button', { name: 'Start', exact: true }).click({ timeout: 60_000 })
    await films.nth(19).waitFor()
    if ((await films.count()) !== 20) throw new Error(`${await films.count()} films`)
    if ((await indianFilms(films)) < 7) throw new Error(`only ${await indianFilms(films)} Indian films in India`)
    const { width, height } = page.viewportSize()
    const box = await page.getByRole('button', { name: 'Tap at least two' }).boundingBox()
    if (!box || box.y + box.height > height) throw new Error(`the button is off the screen: ${JSON.stringify(box)}`)
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) throw new Error('the page scrolls sideways')
    for (let i = 0; i < 20; i++) {
      const film = await films.nth(i).boundingBox()
      if (film.x < 0 || film.x + film.width > width) throw new Error(`film ${i} is cut off: ${JSON.stringify(film)}`)
    }
  })
  await step('a film can be searched for and added, taken out again, and twenty more shown', async () => {
    const box = page.getByPlaceholder('A 2026 film we missed')
    await box.fill('cliff')
    await page.getByRole('button', { name: /^Add The Further Mis-Adventures of Cliff Booth/ }).click()
    const cliff = page.getByRole('checkbox', { name: /Cliff Booth/, checked: true })
    await cliff.waitFor()
    await cliff.click()
    if (await chosen.count()) throw new Error('still in')
    await page.getByRole('button', { name: 'Show me 20 more' }).click()
    await films.nth(39).waitFor()
    await chooseTen()
    await films.first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/${name}-0-choose.png` })
  })
  await step('two at a time, Undo leads back to the films, and a reload keeps the game', async () => {
    await inOrder.click()
    await tickets.nth(1).waitFor()
    await page.waitForTimeout(400) // the tickets slide in
    await allOnScreen()
    await page.screenshot({ path: `${OUT}/${name}-1-pair.png` })
    await page.getByRole('button', { name: 'Undo the last tap' }).click()
    await films.nth(39).waitFor()
    if ((await chosen.count()) !== 10) throw new Error(`${await chosen.count()} still chosen`)
    await inOrder.click()
    const pair = () => page.evaluate(() => [...document.querySelectorAll('[role=button]')].filter((b) => b.textContent.includes('ADMIT TWO')).map((b) => b.getAttribute('aria-label')).join())
    await tickets.nth(1).waitFor()
    const was = await pair()
    await tickets.nth(0).click()
    await page.waitForTimeout(700)
    const now = await pair()
    if (now === was) throw new Error('the same two films')
    await page.reload()
    await tickets.nth(1).waitFor({ timeout: 60_000 })
    if ((await pair()) !== now) throw new Error(`${await pair()} instead of ${now}`)
  })
  await step('it still fits on a small phone', async () => {
    const size = page.viewportSize()
    await page.setViewportSize({ width: 320, height: 500 })
    await page.waitForTimeout(400)
    await allOnScreen()
    await page.screenshot({ path: `${OUT}/${name}-2-small.png` })
    await page.setViewportSize(size)
  })
  await step('films come back until ten are in order, then the letter board', async () => {
    const taps = await playOut(false)
    console.log(`    ${taps + 1} taps`)
    if (taps + 1 > 26) throw new Error(`${taps + 1} taps for ten films`)
    await page.getByPlaceholder('First name (optional)').fill('Asha')
    await page.getByText('ASHA’S TOP 10').waitFor()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/${name}-3-done.png` })
  })
  await step('the picture is story-shaped and sharp', async () => {
    await share.click()
    await page.waitForFunction(() => window.__given.length === 1, null, { timeout: 30_000 })
    const [given] = await page.evaluate(() => window.__given)
    if (given.type !== 'image/png') throw new Error(`shared ${given.type}`)
    writeFileSync(`${OUT}/${name}-picture.png`, Buffer.from(given.picture.split(',')[1], 'base64'))
    const size = await page.evaluate(async (address) => { const image = new Image(); image.src = address; await image.decode(); return [image.naturalWidth, image.naturalHeight] }, given.picture)
    console.log(`    ${size.join('x')}, ${Math.round((given.picture.length * 3) / 4096)} KB`)
    if (size[0] < 700 || Math.abs(size[1] / size[0] - 569 / 320) > 0.02) throw new Error(size.join('x'))
    await likeOnScreen(page, given.picture, page.getByTestId('top10-board'), `${name}-board`)
  })
  if (!(await page.getByRole('radio', { name: 'Letter board', checked: true }).count())) throw new Error('the letter board isn’t the first look')
  for (const [label, what] of [['Tickets', 'the tickets, a second look'], ['Minimal', 'one big film, the third look']]) {
    await step(`${what}: shared as it stands there, and still chosen after a reload`, async () => {
      const id = label.toLowerCase()
      await page.getByRole('radio', { name: label }).click()
      const shown = page.getByTestId(`top10-${id}`)
      await shown.waitFor()
      // Every title whole, and nothing over the edge of the picture.
      const cut = await shown.evaluate((el) => [...el.querySelectorAll('[dir=auto]')].filter((t) => t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent))
      if (cut.length) throw new Error(`cut off: ${cut.join(', ')}`)
      const [foot, picture] = [await shown.getByText(/\/top10$/).boundingBox(), await shown.boundingBox()]
      if (foot.y + foot.height > picture.y + picture.height - 10) throw new Error(`the address stands at ${JSON.stringify(foot)} in ${JSON.stringify(picture)}`)
      const [bar, { height }] = [await share.boundingBox(), page.viewportSize()]
      if (bar.y + bar.height > height) throw new Error(`Share is off the screen: ${JSON.stringify(bar)}`)
      await page.screenshot({ path: `${OUT}/${name}-3-${id}.png` })
      await share.click()
      await page.waitForFunction(() => window.__given.length === 2, null, { timeout: 30_000 })
      const given = await page.evaluate(() => window.__given[1])
      writeFileSync(`${OUT}/${name}-${id}-picture.png`, Buffer.from(given.picture.split(',')[1], 'base64'))
      await likeOnScreen(page, given.picture, shown, `${name}-${id}`)
      await page.reload()
      await page.getByRole('radio', { name: label, checked: true }).waitFor({ timeout: 60_000 })
      await shown.waitFor()
      await page.evaluate(() => { window.__given = [{}] })
    })
  }
  await page.evaluate(() => { window.__given = [{}, {}] })
  await step('a film we missed plays its way in', async () => {
    await page.getByPlaceholder('A 2026 film we missed').fill('Aaaah!')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await tickets.nth(1).waitFor() // the server can't be asked about it
    const taps = await playOut(false)
    if (taps > 6) throw new Error(`${taps} taps`)
    await page.getByText(/^aaaah!$/i).first().waitFor()
  })
  await step('the friend’s link hides the list until they have made theirs, then compares', async () => {
    await page.getByRole('button', { name: 'Dare a friend to beat it' }).click()
    await page.waitForFunction(() => window.__given.length === 3)
    link = (await page.evaluate(() => window.__given[2].text)).match(/https:\/\/\S+$/)[0]
    const { search } = new URL(link)
    await page.goto(`${APP}top10/${search}`)
    await page.getByText('Asha went first').waitFor({ timeout: 60_000 })
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await page.getByText(/The films Asha chose are somewhere in here/).waitFor()
    await chooseTen()
    await inOrder.click()
    await tickets.nth(1).waitFor()
    await playOut(true)
    await page.getByText('you and Asha').waitFor()
    await page.getByText(/^\d+%$/).waitFor()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/${name}-4-friend.png` })
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// A film one person adds by hand is there for the next (lib/topTen/shared.ts): one server for several people, each in a
// browser of their own. It knows Night Ferry (2026) and Premalu (2024), and nobody has added anything yet.
async function runTopTenShared(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const server = { added: new Set([8]), asked: [], down: false }
  const row = (id, title) => ({ id, title, language: 'Tamil', cinema: 'tamil', fame: 30, added: server.added.has(id) })
  const rows = () => [row(7, 'Night Ferry'), row(8, 'The Exceedingly Long and Winding Journey of the Paper Monsoon')]
  const errors = []
  const person = async (timezoneId = 'Asia/Kolkata') => {
    const context = await browser.newContext({ ...devices[device], ...MOCKED, timezoneId, locale: 'en-IN' })
    await context.addInitScript(() => {
      window.__given = []
      Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async (what) => { window.__given.push(what.text) } })
    })
    await context.route(`${API}/**`, async (route) => {
      const request = route.request()
      const path = request.url().replace(API, '')
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'content-type,x-region', 'Access-Control-Allow-Methods': 'GET,POST' }, body: JSON.stringify(body) })
      if (request.method() === 'OPTIONS') return json(200, {})
      if (!path.startsWith('/public/top10/2026') || server.down) return route.abort()
      if (request.headers().authorization) errors.push('an account went along')
      if (request.method() === 'POST') {
        server.added.add(request.postDataJSON().id)
        return json(201, { added: true })
      }
      const typed = new URL(request.url()).searchParams.get('q')
      if (typed === null) return json(200, { year: 2026, films: rows().filter((film) => film.added) })
      server.asked.push(typed)
      await new Promise((resolve) => setTimeout(resolve, 400))
      const ferry = /^ni/i.test(typed)
      return json(200, { films: ferry ? [row(7, 'Night Ferry')] : [], exact: typed.toLowerCase() === 'night ferry', elsewhere: typed === 'Premalu' ? { title: 'Premalu', year: 2024 } : null, checked: true })
    })
    const page = await context.newPage()
    page.on('pageerror', crashed(errors))
    return page
  }
  const open = async (page, query = '') => {
    await page.goto(`${APP}top10/${query}`)
    await page.getByRole('button', { name: 'Start', exact: true }).click({ timeout: 60_000 })
    await page.getByRole('checkbox').nth(19).waitFor()
  }
  const box = (page) => page.getByPlaceholder('A 2026 film we missed')
  const type = async (page, title) => {
    await box(page).fill(title)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
  }
  const chosen = (page, title) => page.getByRole('checkbox', { name: title, checked: true })
  let now
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await now.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await now.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nScreen text: ${text.replace(/\s+/g, ' ').slice(-900)}\n${errors.join('\n')}`)
    }
  }
  const inSight = async (what) => {
    const [at, { width }] = [await what.boundingBox(), now.viewportSize()]
    if (!at || at.x < 0 || at.x + at.width > width) throw new Error(`over the edge: ${JSON.stringify(at)}`)
  }
  // Without anybody scrolling: what shows under the box lies between the top of the screen and the bar with the button.
  const comesUp = async (what) => {
    await what.waitFor()
    await now.waitForTimeout(700) // the page moves there
    const [at, bar] = [await what.boundingBox(), await now.getByLabel(/films chosen$/).boundingBox()]
    if (!at || at.y < 0 || at.y + at.height > bar.y) throw new Error(`out of sight: ${JSON.stringify([at, bar])}`)
  }
  console.log(`${name} (${device})`)
  now = await person()
  await step('a film we have is found in any spelling, without asking the server', async () => {
    await open(now)
    await box(now).fill('Moderaatri')
    await comesUp(now.getByRole('button', { name: 'Add Modha Rathiri' }))
    await now.getByRole('button', { name: 'Add Modha Rathiri' }).click()
    await chosen(now, /^Modha Rathiri/).waitFor()
    if (server.asked.length) throw new Error(`asked for ${server.asked}`)
  })
  await step('a misspelled one is checked, confirmed, and shared under its right title', async () => {
    await type(now, 'Nite Ferri')
    await now.getByText('Checking the year and the spelling…').waitFor()
    await now.getByText('Is it one of these?').waitFor()
    await comesUp(now.getByRole('button', { name: 'No, add mine just for me' }))
    await now.screenshot({ path: `${OUT}/${name}-1-asking.png` })
    await now.getByRole('button', { name: 'Add Night Ferry' }).click()
    await now.getByText('Night Ferry is in, and there for the next person too.').waitFor()
    await chosen(now, /^Night Ferry/).waitFor()
    if (!server.added.has(7)) throw new Error('not shared')
  })
  await step('one of another year, and one nobody knows, stay with the person who typed them', async () => {
    await type(now, 'Premalu')
    await now.getByText('Premalu is from 2024, not 2026.').waitFor()
    await now.getByRole('button', { name: 'Add it anyway, just for me' }).click()
    await now.getByText('Premalu is in, just for you.').waitFor()
    await type(now, 'Asdf Qwer')
    await comesUp(now.getByText('is it spelled right?'))
    await chosen(now, 'Asdf Qwer').waitFor()
    if (server.added.size !== 2) throw new Error(`shared ${[...server.added]}`)
  })
  const edits = (page) => page.getByRole('button', { name: /^Edit / })
  await step('the films they added are listed for them, each with Edit, and no other film is', async () => {
    await now.getByText('Added by you').waitFor()
    const listed = await edits(now).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
    if (listed.join() !== 'Edit Modha Rathiri,Edit Night Ferry,Edit Premalu,Edit Asdf Qwer') throw new Error(listed.join())
    for (const film of ['Modha Rathiri', 'Asdf Qwer']) for (const what of [`Edit ${film}`, `Take ${film} out`]) await inSight(now.getByRole('button', { name: what }))
    if ((await now.getByText('Everyone can find it').count()) !== 2 || (await now.getByText('Only on your list').count()) !== 2) throw new Error('who can find them?')
    await now.getByText('Added by you').scrollIntoViewIfNeeded()
    await now.screenshot({ path: `${OUT}/${name}-3-yours.png` })
  })
  await step('a wrong one is corrected in the same box, or taken out', async () => {
    await now.getByRole('button', { name: 'Edit Asdf Qwer' }).click()
    if ((await box(now).inputValue()) !== 'Asdf Qwer') throw new Error('the title isn’t in the box')
    await comesUp(now.getByText('Changing Asdf Qwer'))
    await now.screenshot({ path: `${OUT}/${name}-4-changing.png` })
    await now.getByRole('button', { name: 'Cancel' }).click()
    await chosen(now, 'Asdf Qwer').waitFor()
    await now.getByRole('button', { name: 'Edit Asdf Qwer' }).click()
    await box(now).fill('Asdf Qwerty')
    await now.getByRole('button', { name: 'Save', exact: true }).click()
    await now.getByText('It’s Asdf Qwerty now, just for you.').waitFor()
    await chosen(now, 'Asdf Qwerty').waitFor()
    await now.getByRole('button', { name: 'Edit Asdf Qwerty' }).click()
    await box(now).fill('Nite Ferri')
    await now.getByRole('button', { name: 'Save', exact: true }).click()
    await now.getByText('Is it one of these?').waitFor()
    await now.getByRole('button', { name: 'Night Ferry, already in' }).click()
    await now.getByText('Night Ferry is already in, so Asdf Qwerty is out.').waitFor()
    await now.getByRole('button', { name: 'Take Premalu out' }).click()
    await now.getByText('Premalu is out.').waitFor()
    await now.screenshot({ path: `${OUT}/${name}-4-undo.png` })
    await inSight(now.getByRole('button', { name: 'Undo: put Premalu back' }))
    if (await chosen(now, 'Premalu').count()) throw new Error('still on the table')
    await now.getByRole('button', { name: 'Undo: put Premalu back' }).click()
    await chosen(now, 'Premalu').waitFor()
    if (await now.getByText('Premalu is out.').count()) throw new Error('the bar is still there')
    await now.getByRole('button', { name: 'Take Premalu out' }).click()
    await now.getByText('Premalu is out.').waitFor()
    if (await now.getByRole('checkbox', { name: /Asdf|Premalu/ }).count()) throw new Error('still on the table')
    if ((await now.getByLabel(/films chosen$/).getAttribute('aria-label')) !== '2 films chosen') throw new Error('not two films')
    await now.reload()
    await edits(now).nth(1).waitFor({ timeout: 60_000 })
    if ((await edits(now).count()) !== 2) throw new Error('not theirs any more after a reload')
  })
  await step('a changed mind while it is being checked adds nothing', async () => {
    await type(now, 'Nobody')
    await box(now).fill('Else')
    await now.waitForTimeout(900)
    if (await now.getByRole('checkbox', { name: 'Nobody' }).count()) throw new Error('the earlier title came in')
    await box(now).fill('')
  })
  now = await person()
  let link = ''
  await step('the next person finds it under "Added by others", whole on the screen, and not what was only typed', async () => {
    await open(now)
    await now.getByText('Added by others').waitFor()
    const ferry = now.getByRole('button', { name: 'Add Night Ferry' })
    for (const film of [ferry, now.getByRole('button', { name: /^Add The Exceedingly Long/ })]) await inSight(film)
    if (await now.getByText(/Premalu|Asdf/).count()) throw new Error('what was only typed is shown to others')
    await ferry.scrollIntoViewIfNeeded()
    await now.screenshot({ path: `${OUT}/${name}-2-others.png` })
    await ferry.click()
    await chosen(now, /^Night Ferry/).waitFor()
    await ferry.waitFor({ state: 'detached' })
    if (await edits(now).count()) throw new Error('somebody else’s film can be changed')
  })
  await step('it plays its way in, goes into the friend’s link, and is still there after a reload without the server', async () => {
    await now.getByRole('checkbox', { checked: false }).first().click()
    await now.getByRole('checkbox', { checked: false }).first().click()
    await now.getByRole('button', { name: 'Put my 3 in order' }).click()
    const tickets = now.getByRole('button').filter({ hasText: 'ADMIT TWO' })
    const share = now.getByRole('button', { name: 'Share the picture' })
    while (!(await share.count())) {
      const ferry = tickets.filter({ hasText: 'NIGHT FERRY' })
      await ((await ferry.count()) ? ferry : tickets.first()).click()
      await now.waitForTimeout(700)
    }
    await now.getByRole('button', { name: 'Dare a friend to beat it' }).click()
    await now.waitForFunction(() => window.__given.length)
    link = (await now.evaluate(() => window.__given[0])).match(/https:\/\/\S+$/)[0]
    if (!/&also=1-7$/.test(link) || !/Number 1 is Night Ferry/.test(await now.evaluate(() => window.__given[0]))) throw new Error(link)
    server.down = true
    await now.reload()
    await share.waitFor({ timeout: 60_000 })
    await now.getByText(/^night ferry$/i).first().waitFor()
  })
  await step('without the server a typed film is taken as it is, and it says so', async () => {
    now = await person('America/New_York')
    await open(now)
    await type(now, 'Aaaah!')
    await now.getByText('We couldn’t check it right now.').waitFor({ timeout: 20_000 })
    await chosen(now, 'Aaaah!').waitFor()
    server.down = false
  })
  await step('on the finished list a film is corrected in its place, and then shared like any other', async () => {
    await now.getByRole('checkbox', { checked: false }).first().click()
    await now.getByRole('checkbox', { checked: false }).first().click()
    await now.getByRole('button', { name: 'Put my 3 in order' }).click()
    const tickets = now.getByRole('button').filter({ hasText: 'ADMIT TWO' })
    const share = now.getByRole('button', { name: 'Share the picture' })
    while (!(await share.count())) {
      const typed = tickets.filter({ hasText: 'AAAAH!' })
      await ((await typed.count()) ? typed : tickets.first()).click()
      await now.waitForTimeout(700)
    }
    server.added.delete(7)
    await now.getByRole('button', { name: 'Edit Aaaah!' }).click()
    await box(now).fill('night ferry')
    await now.getByRole('button', { name: 'Save', exact: true }).click()
    await now.getByText('It’s Night Ferry now, and there for the next person too.').waitFor()
    if (!server.added.has(7)) throw new Error('not shared')
    await now.screenshot({ path: `${OUT}/${name}-5-finished.png` })
    await now.getByRole('button', { name: 'Move a film up' }).click()
    await now.getByRole('button', { name: /^Move .* up$/ }).first().waitFor()
    if (await now.getByRole('button', { name: 'Move Night Ferry up' }).count()) throw new Error('not number 1 any more')
    if (await now.getByText(/aaaah/i).count()) throw new Error('the old title is still there')
    await now.getByRole('button', { name: 'Take Night Ferry out' }).click()
    await now.getByText('Night Ferry is out.').waitFor()
    await now.screenshot({ path: `${OUT}/${name}-6-undo.png` })
    await now.getByRole('button', { name: 'Undo: put Night Ferry back' }).click()
    await now.getByRole('button', { name: 'Take Night Ferry out' }).waitFor()
    if ((await now.getByRole('button', { name: /^Move .* up$/ }).count()) !== 2 || (await now.getByRole('button', { name: 'Move Night Ferry up' }).count())) throw new Error('not back in its place')
    await now.getByRole('button', { name: 'Take Night Ferry out' }).click()
    await now.getByText('Night Ferry is out.').waitFor()
    await now.getByText('Night Ferry is out.').waitFor({ state: 'detached', timeout: 12_000 })
    if ((await now.getByRole('button', { name: /^Move .* up$/ }).count()) !== 1) throw new Error('not two films left')
  })
  await step('the friend who opens the link has it among the films, and it counts', async () => {
    now = await person('America/New_York')
    await open(now, new URL(link).search)
    await now.getByRole('checkbox', { name: /^Night Ferry/ }).click()
    await now.getByRole('checkbox', { checked: false }).first().click()
    await now.getByRole('button', { name: 'Put my 2 in order' }).click()
    await now.getByRole('button').filter({ hasText: 'NIGHT FERRY' }).click()
    await now.getByText(/^\d+%$/).waitFor()
    if ((await now.getByText('1  Night Ferry').count()) !== 2) throw new Error('not on both lists')
  })
  if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)
  await browser.close()
}

// How many of the films laid out are Indian: somebody in India sees more of them than somebody abroad (lib/topTen/abroad.ts).
const indianFilms = async (films) => (await films.filter({ hasText: /^(HINDI|MALAYALAM|TAMIL|TELUGU|KANNADA)/ }).count())

// Computers have scrollbars that take up room (hidden here unless asked for): the films must still lie two in a row.
// This one stands in New York, the phones in India.
async function runTopTenComputer(name, browserType, viewport) {
  if (!mine()) return
  const browser = await browserType.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
  const context = await browser.newContext({ viewport, ...MOCKED, serviceWorkers: 'block', timezoneId: 'America/New_York', locale: 'en-US' })
  await context.route(`${API}/**`, (route) => route.abort())
  const page = await context.newPage()
  console.log(`${name} (${viewport.width}x${viewport.height})`)
  await page.goto(`${APP}top10/`)
  await page.getByRole('button', { name: 'Start', exact: true }).click({ timeout: 60_000 })
  const films = page.getByRole('checkbox')
  await films.nth(19).waitFor()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  const bar = await page.evaluate(() => [...document.querySelectorAll('div')].reduce((most, d) => Math.max(most, d.scrollHeight > d.clientHeight + 200 ? d.offsetWidth - d.clientWidth : 0), 0))
  if (bar < 8) throw new Error(`${name}: no scrollbar to test with (${bar})`)
  for (let i = 0; i < 20; i += 2) {
    const [left, right] = [await films.nth(i).boundingBox(), await films.nth(i + 1).boundingBox()]
    if (Math.abs(left.y - right.y) > 12 || right.x < left.x + left.width) throw new Error(`${name}: films ${i} and ${i + 1} aren't side by side: ${JSON.stringify([left, right])}`)
  }
  console.log(`  ✓ films lie two in a row beside a ${bar} px scrollbar`)
  const indian = await indianFilms(films)
  if (indian !== 4) throw new Error(`${name}: ${indian} of the 20 films are Indian in New York, not 4`)
  console.log('  ✓ 16 of the first 20 films are from the rest of the world, in New York')
  await browser.close()
}

// On a computer the app is a phone-width column in the middle of the window: nothing is laid out for the whole
// window's width, or shows outside the column.
async function runComputer(name, browserType, viewport) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ viewport, ...MOCKED })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  const state = { signedIn: false }
  await mockApi(context, state)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\n${errors.join('\n')}`)
    }
  }
  console.log(`${name} (${viewport.width}x${viewport.height})`)
  // The middle of each poster on the screen, against the column's edges.
  const outside = (titles) =>
    page.evaluate((names) => {
      const column = document.body.getBoundingClientRect()
      return names.flatMap((title) => {
        const el = [...document.querySelectorAll('div')].find((d) => !d.children.length && d.textContent === title)
        if (!el) return [`${title} is missing`]
        const box = el.getBoundingClientRect()
        const middle = (box.left + box.right) / 2
        return middle < column.left || middle > column.right ? [`${title} at ${Math.round(middle)}, column ${Math.round(column.left)} to ${Math.round(column.right)}`] : []
      })
    }, titles)
  const column = () => page.evaluate(() => {
    const box = document.body.getBoundingClientRect()
    return { width: box.width, centred: Math.abs(box.left - (window.innerWidth - box.right)) < 2, clips: getComputedStyle(document.documentElement).overflowX === 'hidden', wide: document.scrollingElement.scrollWidth - window.innerWidth }
  })

  await step('the welcome posters are inside the column', async () => {
    await page.goto(APP)
    await page.getByText('Find your people.').waitFor({ timeout: 60_000 })
    await page.locator('#tt-splash').waitFor({ state: 'detached', timeout: 5_000 })
    await page.screenshot({ path: `${OUT}/${name}-1-welcome.png` })
    const out = await outside(['Spirited Away', 'La La Land', 'Paddington 2', 'Kumbalangi Nights', 'Before Sunrise'])
    if (out.length) throw new Error(out.join('; '))
    const box = await column()
    if (box.width !== 480 || !box.centred || !box.clips || box.wide > 0) throw new Error(`column ${JSON.stringify(box)}`)
  })
  await step('the sign-up film picker shows three posters in a row', async () => {
    const popup = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    await popup
    await page.getByLabel('Your age').fill('27')
    await page.getByRole('checkbox').click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.getByRole('button', { name: 'Show my top 10' }).click({ timeout: 30_000 })
    await page.getByText('Pick my four').click({ timeout: 30_000 })
    const tops = []
    for (const title of ['Avengers: Endgame', 'Parasite', 'Inception']) {
      const film = page.getByRole('button', { name: new RegExp(`^${title}, `) })
      await film.waitFor({ timeout: 30_000 })
      tops.push(Math.round((await film.boundingBox()).y))
    }
    await page.screenshot({ path: `${OUT}/${name}-2-top-four.png` })
    if (new Set(tops).size !== 1) throw new Error(`rows at ${tops.join(', ')}`)
  })
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  await browser.close()
}

// After one visit the app opens with ariyoo.app out of reach, on any screen, links with an id included.
async function runOffline(name, browserType, device) {
  if (!mine()) return
  // The site at an address of its own, so that it can really go away: what the offline helper asks for goes past
  // Playwright's routing in Firefox.
  const site = createServer(async (req, res) => {
    const from = await fetch(`${ORIGIN}${req.url}`)
    res.writeHead(from.status, { 'content-type': from.headers.get('content-type') || 'application/octet-stream' })
    res.end(Buffer.from(await from.arrayBuffer()))
  })
  await new Promise((resolve) => site.listen(0, resolve))
  const app = `http://localhost:${site.address().port}${BASE}/`
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device] })
  await context.addInitScript(() => localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' })))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  const state = { signedIn: true, site: new URL(app).origin }
  await mockApi(context, state)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}`)
    }
  }
  console.log(`${name} (${device})`)
  await step('the first visit stores the app', async () => {
    await page.goto(app)
    await page.getByText('Today').first().waitFor({ timeout: 60_000 })
    await page.evaluate(() => navigator.serviceWorker.ready)
    await until(page, async () => (await caches.keys()).some((k) => k.startsWith('twotickets-app-')))
  })
  await step('with the site out of reach, the app opens on Today and on a chat link', async () => {
    site.closeAllConnections()
    site.close()
    const opened = await page.goto(app)
    if (!opened?.fromServiceWorker()) throw new Error('the page did not come from the offline copy')
    if (await page.evaluate(() => fetch('manifest.json?not-stored').then(() => true, () => false))) throw new Error('the site is still reachable')
    await page.getByText('Today').first().waitFor({ timeout: 30_000 })
    await page.locator('#tt-splash').waitFor({ state: 'detached', timeout: 10_000 })
    await page.goto(`${app}chat/u-friend`)
    await page.getByText('See you at the 7pm show').waitFor({ timeout: 30_000 })
    await page.screenshot({ path: `${OUT}/${name}-chat.png` })
  })
  const crashes = errors.filter((e) => e.startsWith('pageerror'))
  if (crashes.length) throw new Error(`${name}: page errors\n${crashes.join('\n')}`)
  await browser.close()
}

// The app's code doesn't arrive (a weak connection): the page opens again by itself, and if that doesn't help
// either, the launch screen says so instead of "Still opening…" forever.
async function runCodeMissing(name, browserType, device) {
  if (!mine()) return
  const browser = await browserType.launch()
  const context = await browser.newContext({ ...devices[device], ...MOCKED })
  await context.route(`${API}/**`, (route) => route.abort())
  let failures = 0
  await context.route('**/_expo/static/js/web/*.js', (route) => (failures-- > 0 ? route.abort('connectionfailed') : route.continue()))
  const page = await context.newPage()
  console.log(`${name} (${device})`)
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}`)
    }
  }
  await step('the code fails to arrive once: the app opens by itself', async () => {
    failures = 1
    await page.goto(APP)
    await page.getByText('Find your people.').waitFor({ timeout: 30_000 })
  })
  await step('it keeps failing: the launch screen says so, and "Try again" opens the app', async () => {
    failures = 2
    await page.goto(APP)
    await page.getByRole('alert').getByText('TwoTickets couldn’t open. Check your internet connection.').waitFor({ timeout: 30_000 })
    await page.screenshot({ path: `${OUT}/${name}.png` })
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.getByText('Find your people.').waitFor({ timeout: 30_000 })
    await page.locator('#tt-splash').waitFor({ state: 'detached', timeout: 10_000 })
  })
  await browser.close()
}

// Notifications and pulling down to refresh: what someone on a phone expects of an app. Chrome only: the test plays the
// push service and the finger through its own tools. The browser's address is made up, as a test browser has none.
async function runNotifications(name, browserType, device) {
  if (!mine()) return
  // The whole Chrome engine: the smaller one Playwright takes otherwise turns every notification down.
  const browser = await browserType.launch({ channel: 'chromium' })
  // With the offline helper: it is what shows the notifications.
  const context = await browser.newContext({ ...devices[device], permissions: ['notifications'] })
  await context.addInitScript(() => {
    localStorage.getItem('twotickets_session') || sessionStorage.getItem('left') || localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }))
    localStorage.setItem('twotickets_install_card_dismissed', '1')
    let signed = null
    const text = (t) => Uint8Array.from(t, (c) => c.charCodeAt(0)).buffer
    PushManager.prototype.getSubscription = async () => signed ?? (signed = JSON.parse(localStorage.getItem('__signed') || 'null') && make())
    PushManager.prototype.subscribe = async (options) => {
      window.__asked = options.userVisibleOnly
      localStorage.setItem('__signed', JSON.stringify(Array.from(options.applicationServerKey)))
      return (signed = make())
    }
    function make() {
      return {
        endpoint: 'https://fcm.googleapis.com/fcm/send/test',
        options: { applicationServerKey: Uint8Array.from(JSON.parse(localStorage.getItem('__signed'))).buffer },
        getKey: (which) => text(which === 'auth' ? 'sixteen bytes ok' : 'p'.repeat(65)),
        unsubscribe: async () => { localStorage.removeItem('__signed'); signed = null; return true }
      }
    }
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', crashed(errors))
  await onQuestion(page, (text) => { errors.push(`message: ${text}`) })
  const calls = []
  page.on('request', (r) => { if (r.method() === 'POST' && /notifications|logout/.test(r.url())) calls.push([r.url().slice(API.length), r.postDataJSON()]) })
  const state = { signedIn: true, conversations: [{ user: { ...user, id: 'u-ravi', name: 'Ravi' }, lastMessage: { body: 'Kumbalangi Nights tonight?', created_at: new Date().toISOString() }, unread: 1 }] }
  await mockApi(context, state)
  console.log(`${name} (${device})`)
  const shot = (n) => page.screenshot({ path: `${OUT}/${name}-${n}.png` })
  const step = async (label, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await shot(`FAILED-${label.replace(/\W+/g, '-')}`).catch(() => undefined)
      const text = await page.evaluate(() => document.body.innerText).catch(() => '')
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}\nScreen text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}\n${errors.join('\n')}\n${JSON.stringify(calls)}`)
    }
  }
  const devtools = await context.newCDPSession(page)
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.tag]))
  let registrationId = null
  devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { registrationId = registrations.find((r) => !r.isDeleted)?.registrationId ?? registrationId })
  await devtools.send('ServiceWorker.enable')
  const push = async (message) => {
    await devtools.send('ServiceWorker.deliverPushMessage', { origin: new URL(ORIGIN).origin, registrationId, data: JSON.stringify(message) })
    for (let i = 0; i < 30 && !(await shown()).some(([title]) => title === message.title); i++) await page.waitForTimeout(100)
  }
  const tap = (title) => context.serviceWorkers()[0].evaluate(async (t) => {
    const notification = (await self.registration.getNotifications()).find((n) => n.title === t)
    self.dispatchEvent(new NotificationEvent('notificationclick', { notification }))
  }, title)

  await step('Today offers notifications; one tap switches them on and the server hears of this browser', async () => {
    await page.goto(APP)
    await page.getByText('Finish later').click({ timeout: 60_000 }) // today's films come first
    const turnOn = page.getByRole('button', { name: 'Turn on notifications' })
    await turnOn.waitFor({ timeout: 15_000 })
    if (calls.length) throw new Error('asked for before anyone wanted it')
    await turnOn.scrollIntoViewIfNeeded()
    await shot('1-offer')
    await turnOn.click()
    await turnOn.waitFor({ state: 'detached', timeout: 15_000 })
    const [path, body] = calls[0]
    const { e, p, a } = JSON.parse(Buffer.from(body.token.slice('webpush:'.length), 'base64url').toString())
    if (path !== '/notifications/register' || body.platform !== 'web' || e !== 'https://fcm.googleapis.com/fcm/send/test' || Buffer.from(p, 'base64url').length !== 65 || Buffer.from(a, 'base64url').length !== 16) throw new Error(JSON.stringify(calls))
    if (!(await page.evaluate(() => window.__asked))) throw new Error('without userVisibleOnly browsers refuse')
  })
  await step('it is still on after opening the app again', async () => {
    calls.length = 0
    await page.goto(`${APP}settings/`)
    await page.getByText('Notifications are on').waitFor({ timeout: 30_000 })
    await page.getByText('Notifications are on').scrollIntoViewIfNeeded()
    await shot('2-settings')
    if (calls.length !== 1 || calls[0][0] !== '/notifications/register') throw new Error('registered again at each start')
  })
  await step('a message shows a notification; a second from the same person takes its place; a tap opens the chat', async () => {
    const message = { title: 'New message', body: 'Someone sent you a message on TwoTickets.', data: { event: 'new_message', fromUserId: 'u-ravi' } }
    await push(message)
    await push(message)
    const list = await shown()
    if (list.length !== 1 || list[0][2] !== 'new_message:u-ravi') throw new Error(JSON.stringify(list))
    await push({ title: 'It’s a match!', body: 'You both liked each other.', data: { event: 'new_match', peerId: 'u-2' } })
    if ((await shown()).length !== 2) throw new Error(JSON.stringify(await shown()))
    await tap('New message')
    await page.waitForURL(/\/chat\/u-ravi/, { timeout: 15_000 })
    if ((await shown()).length !== 1) throw new Error('the tapped one is still there')
    await tap('It’s a match!')
    await page.waitForURL(/\/messages/, { timeout: 15_000 })
  })
  await step('pulling the list down brings the newest; a short pull does nothing', async () => {
    let loads = 0
    page.on('request', (r) => { if (r.url().includes('/messages/conversations')) loads += 1 })
    const pull = async (far) => {
      const touch = (type, y) => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] })
      await touch('touchStart', 260)
      for (let y = 260; y <= 260 + far; y += 15) await touch('touchMove', y)
      if (far > 100) await shot('3-pull')
      await touch('touchEnd')
      await page.waitForTimeout(700)
    }
    await page.getByText('Chats', { exact: true }).first().waitFor()
    await page.waitForTimeout(800) // its own first load
    loads = 0
    await pull(60)
    if (loads) throw new Error('a short pull refreshed')
    await pull(260)
    if (loads !== 1) throw new Error(`${loads} refreshes for one pull`)
  })
  await step('switching them off, and signing out, end this browser’s address', async () => {
    await page.goto(`${APP}settings/`)
    await page.getByRole('button', { name: 'Turn off here' }).waitFor({ timeout: 30_000 })
    await page.waitForTimeout(500)
    calls.length = 0
    await page.getByRole('button', { name: 'Turn off here' }).click()
    await page.getByRole('button', { name: 'Turn on notifications' }).waitFor()
    if (calls.length !== 1 || calls[0][0] !== '/notifications/unregister' || !calls[0][1].token.startsWith('webpush:')) throw new Error('only the notifications end, not the sign-in')
    if (await page.evaluate(() => localStorage.getItem('__signed'))) throw new Error('the address is still there')
    await page.getByRole('button', { name: 'Turn on notifications' }).click()
    await page.getByText('Notifications are on').waitFor()
    await page.evaluate(() => sessionStorage.setItem('left', '1'))
    await page.getByRole('button', { name: /Log out|Sign out/ }).first().click()
    await question(page).getByRole('button', { name: /Log out|Sign out/ }).click({ timeout: 3000 }).catch(() => undefined)
    await page.getByText('Find your people.').waitFor({ timeout: 15_000 })
    if (await page.evaluate(() => localStorage.getItem('__signed') || localStorage.getItem('twotickets_push_token') || localStorage.getItem('twotickets_left_session'))) throw new Error('something of the account stayed')
  })
  const bad = errors.filter((e) => e.startsWith('pageerror'))
  if (bad.length) throw new Error(`${name}: page errors\n${bad.join('\n')}`)
  await browser.close()
}

// A new version of the site while someone has the app open, and for someone who comes back later. A small
// server in front of the site plays the update: the same files, with a mark in the pages and another version in
// the offline helper. Its pages may only talk to this site, so the real API is out of reach here too.
// The version before is as it was until 23 December 2026: the page Google returns to named its script without a
// version, and that script had never heard of the Android app.
async function runUpdate(name, browserType, device) {
  if (!mine()) return
  let updated = false
  const asBefore = (text) => text.replace(/google-callback\.js\?v=[0-9a-f]+/g, 'google-callback.js')
  const site = createServer(async (req, res) => {
    const from = await fetch(`${ORIGIN}${req.url}`)
    const type = from.headers.get('content-type') || 'application/octet-stream'
    let body = Buffer.from(await from.arrayBuffer())
    if (updated && type.startsWith('text/html')) body = body.toString().replace('<head>', '<head><meta name="new-version">')
    if (updated && req.url === `${BASE}/sw.js`) body = body.toString().replace(/const VERSION = '[^']+'/, "const VERSION = '99991231T2359-new'")
    if (!updated && (type.startsWith('text/html') || req.url === `${BASE}/sw.js`)) body = asBefore(body.toString())
    if (!updated && req.url === `${BASE}/google-callback.js`) body = "document.getElementById('msg').textContent = 'Done. You can close this window.'"
    res.writeHead(from.status, { 'content-type': type, 'cache-control': 'no-cache', 'content-security-policy': "connect-src 'self'" })
    res.end(body)
  })
  await new Promise((resolve) => site.listen(0, resolve))
  const app = `http://localhost:${site.address().port}${BASE}/`
  const browser = await browserType.launch()
  console.log(`${name} (${device})`)
  const step = async (label, page, fn) => {
    try {
      await fn()
      console.log(`  ✓ ${label}`)
    } catch (e) {
      await page.screenshot({ path: `${OUT}/${name}-FAILED-${label.replace(/\W+/g, '-')}.png` }).catch(() => undefined)
      throw new Error(`${name}: ${label}: ${e.message}\nAt ${page.url()}`)
    }
  }
  const isNew = (page) => page.evaluate(() => Boolean(document.querySelector('meta[name="new-version"]')))
  // Opens the app and waits until the phone has saved it, `versions` versions in all.
  const open = async (context, versions) => {
    const page = await context.newPage()
    await page.goto(app)
    await page.getByText('Find your people.').waitFor({ timeout: 60_000 })
    // A store is there from the start of a download, so also wait until no version is on its way.
    await until(
      page,
      async (n) => {
        const helper = await navigator.serviceWorker.getRegistration()
        const stored = (await caches.keys()).filter((k) => k.startsWith('twotickets-app-')).length
        return stored === n && helper?.active?.state === 'activated' && !helper.installing && !helper.waiting
      },
      versions
    )
    return page
  }
  const staying = await browser.newContext({ ...devices[device] })
  const returning = await browser.newContext({ ...devices[device] })
  const signingIn = await browser.newContext({ ...devices[device] })
  const page = await open(staying, 1)
  await (await open(returning, 1)).close()
  await (await open(signingIn, 1)).close()
  updated = true
  // The Android app sends people to Google in the phone's browser, which may still have the version before.
  if (device.startsWith('Pixel')) {
    const callback = await signingIn.newPage()
    await step('Google’s answer gets back to the Android app through a browser that still has the version before', callback, async () => {
      const answer = `state=app.${'0f'.repeat(16)}&id_token=a.b.c`
      // The page goes on to the app by itself, which this browser hasn't got: don't wait for it to settle.
      await callback.goto(`${app}google-callback.html#${answer}`, { waitUntil: 'commit' })
      const link = await callback.locator('#open-app').getAttribute('href', { timeout: 15_000 })
      if (link !== `twotickets://google-callback?${answer}`) throw new Error(`the button leads to ${link}`)
    })
  }
  await signingIn.close()
  await step('a new version arrives: one line says so, and Restart opens it', page, async () => {
    const tookOver = page.evaluate(() => new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', () => done(true), { once: true })))
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()))
    await tookOver
    const line = page.getByRole('button', { name: 'A new version is ready. Restart' })
    await line.waitFor({ timeout: 5000 })
    await page.screenshot({ path: `${OUT}/${name}-new-version.png` })
    if (await isNew(page)) throw new Error('it reloaded by itself')
    await line.click()
    await page.waitForFunction(() => document.querySelector('meta[name="new-version"]'), null, { timeout: 15_000 })
    await page.getByText('Find your people.').waitFor({ timeout: 30_000 })
    if (await line.count()) throw new Error('the line is still there in the new version')
  })
  const first = await open(returning, 2)
  await first.close()
  const second = await open(returning, 2)
  await step('someone who comes back later has the new version the time after', second, async () => {
    if (!(await isNew(second))) throw new Error('the version before opened again')
  })
  await browser.close()
  site.closeAllConnections()
  site.close()
}

// WEB_SMOKE_BROWSERS=chromium runs only the Chrome engine (for computers without WebKit and Firefox installed).
const only = (process.env.WEB_SMOKE_BROWSERS || 'webkit,chromium,firefox').split(',')
if (only.includes('webkit')) {
  await run('iphone-safari', webkit, 'iPhone 15')
  await runLinks('iphone-safari', webkit, 'iPhone 15')
  await runHomeScreen('iphone-home-screen', webkit, 'iPhone 15')
  await runTry('iphone-try', webkit, 'iPhone 15')
  await runInsideApp('iphone-instagram', webkit, 'iPhone 15', 'iphone')
  await runInsideApp('iphone-telegram', webkit, 'iPhone 15', 'iphone', 'Telegram')
  await runGoogleWindow('safari-google-window', webkit, 'Desktop Safari')
  await runFiles('iphone-files', webkit, 'iPhone 15')
  await runSearch('iphone-search', webkit, 'iPhone 15')
  await runExplore('iphone-explore', webkit, 'iPhone 15')
  await runNewDay('iphone-new-day', webkit, 'iPhone 15')
  await runShare('iphone-share', webkit, 'iPhone 15')
  await runMeet('iphone-meet', webkit, 'iPhone 15')
  await runStamps('iphone-stamps', webkit, 'iPhone 15')
  await runLists('iphone-lists', webkit, 'iPhone 15')
  await runTopTen('iphone-top10', webkit, 'iPhone 15')
  await runUpdate('iphone-update', webkit, 'iPhone 15')
  await runCodeMissing('iphone-code-missing', webkit, 'iPhone 15')
}
if (only.includes('chromium')) {
  await run('android-chrome', chromium, 'Pixel 7')
  await runLinks('android-chrome', chromium, 'Pixel 7')
  await runHomeScreen('android-home-screen', chromium, 'Pixel 7')
  await runWholeScreen('iphone-whole-screen', chromium)
  await runTry('android-try', chromium, 'Pixel 7')
  await runInsideApp('android-instagram', chromium, 'Pixel 7', 'android')
  await runGoogleWindow('chrome-google-window', chromium, 'Desktop Chrome')
  await runFiles('android-files', chromium, 'Pixel 7')
  await runSearch('android-chrome-search', chromium, 'Pixel 7')
  await runExplore('android-explore', chromium, 'Pixel 7')
  await runNewDay('android-new-day', chromium, 'Pixel 7')
  await runShare('android-share', chromium, 'Pixel 7')
  await runMeet('android-meet', chromium, 'Pixel 7')
  await runStamps('android-stamps', chromium, 'Pixel 7')
  await runLists('android-lists', chromium, 'Pixel 7')
  await runNotifications('android-notifications', chromium, 'Pixel 7')
  await runTopTen('android-top10', chromium, 'Pixel 7')
  await runTopTenShared('android-top10-shared', chromium, 'Pixel 7')
  await runTopTenComputer('computer-top10', chromium, { width: 1440, height: 900 })
  await runTopTenComputer('narrow-window-top10', chromium, { width: 500, height: 844 })
  await runOffline('android-offline', chromium, 'Pixel 7')
  await runUpdate('android-update', chromium, 'Pixel 7')
  await runCodeMissing('android-code-missing', chromium, 'Pixel 7')
  await runComputer('computer', chromium, { width: 1440, height: 900 })
  await runComputer('tablet', chromium, { width: 768, height: 1024 })
}
if (only.includes('firefox')) {
  const failed = []
  // Each on its own, so that one that fails doesn't hide what the others find.
  // Not runTopTenComputer: Playwright's Firefox shows no scrollbar, and that is what it is about.
  for (const [test, ...where] of [
    [run, 'firefox-phone', firefoxPhone, 'Firefox phone'],
    [runLinks, 'firefox-links', firefoxPhone, 'Firefox phone'],
    [runHomeScreen, 'firefox-home-screen', firefoxPhone, 'Firefox phone'],
    [runTry, 'firefox-try', firefoxPhone, 'Firefox phone'],
    [runGoogleWindow, 'firefox-google-window', firefox, 'Desktop Firefox'],
    [runFiles, 'firefox-files', firefoxPhone, 'Firefox phone'],
    [runSearch, 'firefox-search', firefoxPhone, 'Firefox phone'],
    [runExplore, 'firefox-explore', firefoxPhone, 'Firefox phone'],
    [runNewDay, 'firefox-new-day', firefoxPhone, 'Firefox phone'],
    [runShare, 'firefox-share', firefoxPhone, 'Firefox phone'],
    [runMeet, 'firefox-meet', firefoxPhone, 'Firefox phone'],
    [runStamps, 'firefox-stamps', firefoxPhone, 'Firefox phone'],
    [runTopTen, 'firefox-top10', firefoxPhone, 'Firefox phone'],
    [runOffline, 'firefox-offline', firefoxPhone, 'Firefox phone'],
    [runUpdate, 'firefox-update', firefoxPhone, 'Firefox phone'],
    [runCodeMissing, 'firefox-code-missing', firefoxPhone, 'Firefox phone'],
    [runComputer, 'firefox-computer', firefox, { width: 1440, height: 900 }]
  ]) await test(...where).catch((e) => failed.push(e.message))
  if (failed.length) {
    console.log(`\n${failed.length} of the Firefox tests failed:\n\n${failed.join('\n\n')}`)
    process.exit(1)
  }
}
console.log('Web smoke test passed')
