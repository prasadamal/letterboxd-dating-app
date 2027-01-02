#!/usr/bin/env node
// A stand-in for the TwoTickets server, for the checks on an Android emulator (device-checks.sh). Canned answers
// for one invented member and one invented friend; nothing reaches the real server. Every change the app sends is
// written to requests.jsonl, so a check can say "exactly one report arrived".
//
//   node e2e/fake-api.mjs [port] [folder for requests.jsonl] [folder with quick updates, from make-updates.mjs]
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'

const port = Number(process.argv[2] || 4010)
const out = process.argv[3] || '.'
mkdirSync(out, { recursive: true })
const log = path.join(out, 'requests.jsonl')
writeFileSync(log, '')

const films = [
  { id: 1, title: 'Drishyam', year: 2013, genres: ['Thriller'], origin_language: 'Malayalam', tags: [], myRating: null },
  { id: 2, title: 'Kumbalangi Nights', year: 2019, genres: ['Drama'], origin_language: 'Malayalam', tags: [], myRating: null },
  { id: 3, title: 'Spirited Away', year: 2001, genres: ['Animation'], origin_language: 'Japanese', tags: [], myRating: null },
  { id: 4, title: 'Parasite', year: 2019, genres: ['Thriller'], origin_language: 'Korean', tags: [], myRating: null },
  { id: 5, title: 'Inception', year: 2010, genres: ['Sci-Fi'], origin_language: 'English', tags: [], myRating: null }
]
const user = {
  id: 'u-test', email: 'tester@example.com', name: 'Asha', age: 27, city: '', country: '', gender: null, bio: '', hobbies: [],
  avatar_url: null, photo_url: null, loved: [], hated: [], dating_enabled: false, google_connected: false, email_verified: true,
  referral_code: 'ASHA42', prompts: [], topFilms: films.slice(0, 1), hatedFilms: [], taste_card_public: false,
  streak: { current: 0, best: 0, playedToday: false }
}
const friend = {
  ...user, id: 'u-friend', email: '', name: 'Meera', referral_code: null, topFilms: films.slice(1, 3), hatedFilms: films.slice(3, 4),
  score: 82, scored: true, sharedCount: 3, sharedLoved: ['Drishyam'], sharedHated: [], reasons: ['You both love Drishyam']
}
const comparison = {
  person: friend, score: 82, scored: true, isMatch: true, sharedCount: 3, conflicts: 0, sharedLoved: ['Drishyam'], sharedHated: [],
  theirFavorite: null, myFavorite: 'Drishyam', sharedTopIds: [], sharedBottomIds: [], pickClashes: [], reasons: friend.reasons,
  theirTopFilms: friend.topFilms, myTopFilms: user.topFilms, theirHatedFilms: friend.hatedFilms, myHatedFilms: [], bothWatchlist: [],
  watchTogether: { forYou: ['Parasite'], forThem: ['Inception'] }
}
const platform = { datingLaunched: false, datingLaunchedAt: null, datingCountries: null, inDatingCountry: true, hasMatches: true }
const day = (back) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10)
const diary = [
  { id: 'd-2', watchedOn: day(2), stars: 9, note: 'With Meera, second row.', rewatch: false, loggedAt: `${day(2)}T18:00:00.000Z`, film: films[1] },
  { id: 'd-1', watchedOn: day(45), stars: null, note: null, rewatch: true, loggedAt: `${day(45)}T18:00:00.000Z`, film: films[0] }
]
// Films rated on each of the last 24 days, for "My month in films".
const rated = Array.from({ length: 24 }, (_, i) => ({ rating: i % 4 === 3 ? 'meh' : 'love', ratedAt: `${day(i)}T10:00:00.000Z`, film: { ...films[i % films.length], id: 5000 + i } }))
const personality = { key: 'thrill-seeker', name: 'Thrill Seeker', emoji: '🔪', colors: ['#7A1F3D', '#D9485F'], tagline: 'You like to be kept guessing.', traits: ['Twists', 'Late nights'], ready: true }
const stats = {
  liked: 12, disliked: 3, notSeen: 5, likeRate: 80, topGenres: [{ name: 'Thriller', count: 7 }, { name: 'Drama', count: 4 }],
  topLanguages: [{ name: 'Malayalam', count: 8 }], topDecades: [{ name: '2010s', count: 9 }], leastLikedGenres: [{ name: 'Musical', count: 2 }],
  personality, hotTakes: { count: 1, badge: { key: 'maverick', name: 'Maverick', emoji: '🌶️', count: 1 }, takes: [{ movieId: 5, title: 'Inception', rating: 'hate', crowdPercent: 91 }] }
}
const today = films.slice(0, 3)
const answers = new Map()
const streak = () => ({ current: answers.size ? 1 : 0, best: 3, playedToday: answers.size > 0, freeze: { ready: true, pending: false, usedOn: null }, saved: null })
const results = () => ({
  day: day(0), number: 1, played: answers.size, total: today.length, complete: answers.size >= today.length, agreed: 1, comparable: 2,
  mostDivisive: { id: 2, title: 'Kumbalangi Nights', likedPercent: 52 }, crowdFavourite: { id: 1, title: 'Drishyam', likedPercent: 94 },
  debate: { enough: false, minVotes: 5, mostVotes: 2, agreed: null, disagreed: null }, shareText: 'TwoTickets #1', streak: streak(),
  films: today.map((f) => ({ ...f, myRating: answers.get(f.id) ?? null, likes: 9, dislikes: 1, notSeen: 2, likedPercent: 90 }))
})
const card = { name: 'Asha', code: 'ASHA42', liked: 12, disliked: 3, bestStreak: 3, personality, topFilms: films.slice(0, 2), hatedFilms: films.slice(3, 4), topGenres: ['Thriller', 'Drama'] }
const three = { code: 'THREE1', url: 'https://example.com/c/THREE1', ended: false, shareText: 'Three films, one friend.', films: films.slice(0, 3).map((f) => ({ ...f, answer: 'love' })), mine: { 1: 'love', 2: 'love', 3: 'hate' }, responses: [{ id: 'r-1', name: 'Ravi', answers: { 1: 'love', 2: 'hate', 3: 'hate' }, at: `${day(1)}T09:00:00.000Z` }] }
const messages = [{ id: 1, from_user_id: 'u-friend', to_user_id: 'u-test', text: 'See you at the 7pm show', created_at: '2026-12-15T10:00:00.000Z', read_at: null }]

// Film lists, which the real server has only with FILM_LISTS=on: here after "/film-lists?on=1".
let lists = null
const someLists = () => [{ code: 'NMLA2222', title: 'Most awaited of 2027', by: 'Meera', mine: false, ids: [2, 3, 4, 5] }]
const wholeList = ({ ids, ...list }) => ({ ...list, url: `https://ariyoo.app/twotickets/list/?code=${list.code}`, ...(list.mine ? {} : { ownerId: 'u-friend' }), films: ids.map((id) => ({ ...films.find((film) => film.id === id), poster_url: null })) })
const listCard = (list) => ({ code: list.code, title: list.title, by: list.mine ? null : list.by, count: list.ids.length, films: wholeList(list).films.slice(0, 3) })
const noList = [404, { message: 'This list isn’t there any more.', code: 'NOT_FOUND' }]
const status = () => (lists ? { ...platform, filmLists: true } : platform)

const routes = {
  'GET /lists': () => (lists ? { mine: lists.filter((l) => l.mine).map(listCard), friends: lists.filter((l) => !l.mine).map(listCard) } : noList),
  'POST /lists': ({ title, movieIds }) => {
    const list = { code: 'NEWW2222', title, by: 'Asha', mine: true, ids: movieIds }
    lists.unshift(list)
    return [201, { list: wholeList(list) }]
  },
  'GET /lists/:id': (_, code) => {
    const list = lists?.find((one) => one.code === code)
    return list ? { list: wholeList(list) } : noList
  },
  'GET /health': () => ({ ok: true }),
  'GET /platform/status': () => platform,
  'GET /platform/status/me': () => status(),
  'POST /auth/login': (body) => (body.password === 'right-password' ? { token: 'test-access', refreshToken: 'test-refresh', user, platform } : [401, { message: 'Wrong email or password' }]),
  'POST /auth/refresh': () => ({ token: 'test-access', refreshToken: 'test-refresh' }),
  'GET /auth/me': () => ({ user, platform: status() }),
  'POST /auth/logout': () => ({ ok: true }),
  'GET /friends': () => ({ friends: [friend], myCode: 'ASHA42' }),
  'POST /friends/add': () => [404, { message: 'Nobody has this code' }],
  'GET /friends/compare/u-friend': () => comparison,
  'GET /messages/conversations': () => ({ conversations: [] }),
  'GET /messages/u-friend': () => ({ chatUnlocked: true, hasEarlier: false, messages }),
  'POST /messages/u-friend/read': () => ({ ok: true }),
  'GET /messages/u-friend/starters': () => ({ starters: [] }),
  'POST /messages': (body) => {
    const message = { id: messages.length + 1, from_user_id: 'u-test', to_user_id: body.toUserId, text: String(body.text || ''), created_at: new Date().toISOString(), read_at: null }
    messages.push(message)
    return [201, { message }]
  },
  'POST /safety/report': () => [201, { ok: true }],
  'POST /safety/block': () => ({ ok: true }),
  'POST /feedback': () => [201, { ok: true }],
  // The server leaves out what is rated already. Only the update check asks for that: the other checks count on finding the
  // same film again.
  'GET /movies/daily': () => ({
    number: 1,
    movies: today.filter((f) => process.env.ONLY !== 'update' || !answers.has(f.id)).map((f) => ({ ...f, myRating: answers.get(f.id) ?? null }))
  }),
  'GET /movies/daily/results': () => ({ results: results() }),
  'GET /movies/search': () => ({ films, nextOffset: null }),
  'GET /movies/top': () => ({ films, nextOffset: null }),
  'GET /movies/editorial': () => ({ films, nextOffset: null }),
  'GET /movies/starter-picks': () => ({ films }),
  'GET /movies/watchlist': () => ({ films: [{ ...films[2], addedAt: `${day(3)}T10:00:00.000Z` }] }),
  'GET /movies/diary': () => ({ entries: diary, rated }),
  'POST /movies/import/letterboxd': () => ({ result: { rated: 0, liked: 0, disliked: 0, logged: 0, watchlisted: 0, diaryFull: false, watchlistFull: false, notFoundCount: 0, notFound: [], films: [] } }),
  'POST /movies/:id/rate': (body, id) => { answers.set(id, body.reaction); return { ok: true, streak: streak(), previous: null } },
  'DELETE /movies/:id/rate': (body, id) => { answers.delete(id); return { ok: true } },
  'PUT /movies/:id/watchlist': () => ({ ok: true }),
  'DELETE /movies/:id/watchlist': () => ({ ok: true }),
  'POST /movies/:id/diary': (body, id) => {
    const entry = { id: `d-${diary.length + 1}`, loggedAt: new Date().toISOString(), film: films.find((f) => f.id === id) || films[0], ...body }
    diary.unshift(entry)
    return [201, { entry }]
  },
  'PATCH /movies/diary/:id': (body, id) => ({ entry: Object.assign(diary.find((e) => e.id === id) || { ...diary[0], id }, body) }),
  'DELETE /movies/diary/:id': () => ({ ok: true }),
  'GET /users/taste-stats': () => ({ stats }),
  'GET /users/taste-card/preview': () => ({ public: false, card }),
  'PUT /users/taste-card': (body) => ({ public: Boolean(body.public) }),
  'POST /users/avatar': () => ({ user }),
  'POST /users/verification/request': () => ({ ok: true }),
  'PUT /users/profile': (body) => ({ user: { ...user, ...body } }),
  'PUT /users/film-picks': () => ({ user }),
  'GET /challenges/today': () => ({ challenge: null }),
  'POST /challenges': () => ({ challenge: { code: 'TEN1', url: 'https://example.com/c/TEN1', shareText: 'Ten films, one friend.', responses: [] } }),
  'GET /challenges/three': () => ({ challenges: [three] }),
  'POST /challenges/three': () => [201, { challenge: three }],
  'GET /challenges/three/films': () => ({ films: films.map((f) => ({ ...f, answer: 'love' })) }),
  'GET /public/taste/:id': () => ({ card }),
  'GET /public/challenges/:id': () => ({ challenge: { kind: 'three', name: 'Asha', number: 1, films: films.slice(0, 3) } }),
  'POST /friends': () => [404, { message: 'Nobody has this code' }],
  'DELETE /friends/:id': () => ({ ok: true }),
  'DELETE /safety/account': () => ({ ok: true }),
  // Like the real server (nonceMatches in server/services/googleAuthService.js): a token from the browser needs its secret.
  'POST /auth/google': (body) => {
    const nonce = `app.${createHash('sha256').update(String(body.secret || '')).digest('hex')}`
    if (body.idToken !== `device-test-token-for-${nonce}`) return [401, { message: 'Google sign-in failed. Try again.' }]
    if (newcomer && !body.profile) return [404, { message: 'No TwoTickets account for this Google account yet.', code: 'NEEDS_SIGNUP', email: user.email, name: 'Asha Test' }]
    return { token: 'test-access', refreshToken: 'test-refresh', user, platform, ...(newcomer ? { isNew: true } : {}) }
  },
  'POST /auth/google/connect': () => [401, { message: 'Google sign-in is not part of this check' }],
  'POST /auth/signup': () => [409, { message: 'This email already has an account' }],
  'POST /notifications/register': () => ({ ok: true }),
  'POST /feedback/client-errors': () => ({ ok: true }),
  'GET /dating/deck': () => [403, { message: 'Dating is not open yet', code: 'DATING_LOCKED' }],
  'GET /dating/likes-you': () => ({ count: 0, plus: false, profiles: [] })
}

/** The answer for a call: the exact address first, then one with a film, entry or code in place of :id. */
function find(call) {
  if (routes[call]) return [routes[call]]
  for (const [pattern, answer] of Object.entries(routes)) {
    if (!pattern.includes(':id')) continue
    const id = call.match(new RegExp(`^${pattern.replace(':id', '([^/]+)')}$`))?.[1]
    if (id) return [answer, /^\d+$/.test(id) ? Number(id) : decodeURIComponent(id)]
  }
  return []
}

// The pages a browser opens during the check: a stand-in for Google's account page, and the site's own callback page.
const site = (file) => readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8').split('__BASE__').join('/twotickets')
const pages = {
  '/fake-google': (query) => `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Stand-in for Google</title>
<body style="font:20px sans-serif;padding:24px"><h1>Choose an account</h1><p id="w"></p><p><a style="display:block;padding:20px;background:#ddd" href="${query.get('redirect_uri')}#state=${query.get('state')}&id_token=device-test-token-for-${query.get('nonce')}">Asha from the device test</a></p><script>document.getElementById('w').textContent = 'width ' + innerWidth</script>`,
  '/twotickets/google-callback.html': () => site('google-callback.html'),
  '/twotickets/google-callback.js': () => site('google-callback.js')
}

// Expo's update server, as far as the app can tell (docs.expo.dev/technical-specs/expo-updates-1). It offers the update
// named in the file `offer` in the results folder, to every build: a real one also checks the fingerprint, and here
// the app must refuse the wrong one by itself.
const updates = process.argv[4] ? path.resolve(process.argv[4]) : ''
const updateLog = path.join(out, 'updates.jsonl')
writeFileSync(updateLog, '')
function sendUpdate(req, res, pathname) {
  const note = (what) => appendFileSync(updateLog, `${JSON.stringify({ at: new Date().toISOString(), what, runtime: req.headers['expo-runtime-version'], running: req.headers['expo-current-update-id'], failed: req.headers['expo-recent-failed-update-ids'] })}\n`)
  const headers = { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' }
  if (pathname === '/updates') {
    const offer = existsSync(path.join(out, 'offer')) ? readFileSync(path.join(out, 'offer'), 'utf8').trim() : ''
    note(`asked, offered ${offer || 'nothing'}`)
    if (!offer || !updates) { res.writeHead(204, headers); return res.end() }
    res.writeHead(200, { ...headers, 'content-type': 'application/expo+json' })
    return res.end(readFileSync(path.join(updates, `${path.basename(offer)}.json`)))
  }
  const file = path.resolve(updates, `.${decodeURIComponent(pathname.slice('/updates'.length))}`)
  if (!updates || !file.startsWith(`${updates}${path.sep}`) || !existsSync(file)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': 'application/octet-stream' })
  res.end(readFileSync(file), () => note(`downloaded ${pathname}`))
}

// When the real server can't answer, its host answers in its place. "/away?visits=4" does the same here for the next four.
let turnAway = 0
// After "/newcomer" whoever signs in with Google has no account yet.
let newcomer = false

createServer((req, res) => {
  const address = new URL(req.url, 'http://x')
  if (address.pathname === '/updates' || address.pathname.startsWith('/updates/')) return sendUpdate(req, res, address.pathname)
  if (address.pathname === '/away') {
    turnAway = Number(address.searchParams.get('visits'))
    return res.end()
  }
  if (address.pathname === '/film-lists') {
    lists = address.searchParams.get('on') === '1' ? someLists() : null
    return res.end()
  }
  if (address.pathname === '/newcomer') {
    newcomer = true
    return res.end()
  }
  if (turnAway > 0) {
    turnAway -= 1
    res.writeHead(503, { 'content-type': 'application/json', 'sb-error-code': 'BOOT_ERROR' })
    return res.end('{"code":"BOOT_ERROR","message":"Function failed to start (please check logs)"}')
  }
  if (req.method === 'GET' && pages[address.pathname]) {
    res.writeHead(200, { 'content-type': address.pathname.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' })
    return res.end(pages[address.pathname](address.searchParams))
  }
  let raw = ''
  req.on('data', (part) => { raw += part })
  req.on('end', () => {
    const route = new URL(req.url, 'http://x').pathname.replace(/^\/api\/v1/, '')
    let body = {}
    try { body = raw ? JSON.parse(raw) : {} } catch { /* not JSON */ }
    if (req.method !== 'GET') appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), call: `${req.method} ${route}`, body: { ...body, ...(body.password ? { password: '…' } : {}) } })}\n`)
    const [answer, id] = find(`${req.method} ${route}`)
    // Like the real server: an address it doesn't know is "not found".
    const result = answer ? answer(body, id) : [404, { message: 'Not found' }]
    const [status, data] = Array.isArray(result) ? result : [200, result]
    if (!answer) console.log(`not canned: ${req.method} ${route}`)
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(data))
  })
}).listen(port, () => console.log(`stand-in server on http://localhost:${port}/api/v1`))
