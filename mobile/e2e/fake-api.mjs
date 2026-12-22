#!/usr/bin/env node
// A stand-in for the TwoTickets server, for the checks on an Android emulator (device-checks.sh). Canned answers
// for one invented member and one invented friend; nothing reaches the real server. Every change the app sends is
// written to requests.jsonl, so a check can say "exactly one report arrived".
//
//   node e2e/fake-api.mjs [port] [folder for requests.jsonl]
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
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
const platform = {
  maleCount: 0, femaleCount: 0, otherCount: 0, maleTarget: 50, femaleTarget: 50, totalRegistered: 0, datingLaunched: false,
  datingLaunchedAt: null, progressPercent: 0, datingCountries: null, inDatingCountry: true, hasMatches: true
}
const messages = [{ id: 1, from_user_id: 'u-friend', to_user_id: 'u-test', text: 'See you at the 7pm show', created_at: '2026-12-15T10:00:00.000Z', read_at: null }]

const routes = {
  'GET /health': () => ({ ok: true }),
  'GET /platform/status': () => platform,
  'GET /platform/status/me': () => platform,
  'POST /auth/login': (body) => (body.password === 'right-password' ? { token: 'test-access', refreshToken: 'test-refresh', user, platform } : [401, { message: 'Wrong email or password' }]),
  'POST /auth/refresh': () => ({ token: 'test-access', refreshToken: 'test-refresh' }),
  'GET /auth/me': () => ({ user, platform }),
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
  'GET /movies/daily': () => ({ number: 1, movies: films.slice(0, 3) }),
  'GET /movies/daily/results': () => [404, { message: 'Nothing rated yet' }],
  'GET /movies/search': () => ({ films, nextOffset: null }),
  'GET /movies/top': () => ({ films, nextOffset: null }),
  'GET /movies/editorial': () => ({ films, nextOffset: null }),
  'GET /movies/watchlist': () => ({ films: [] }),
  'GET /users/taste-stats': () => [404, { message: 'Not enough ratings yet' }],
  'PUT /users/profile': (body) => ({ user: { ...user, ...body } }),
  'PUT /users/film-picks': () => ({ user }),
  'GET /challenges/today': () => ({ challenge: null }),
  'GET /challenges/three': () => ({ challenges: [] }),
  'GET /challenges/three/films': () => ({ films: films.map((f) => ({ ...f, answer: 'love' })) }),
  'GET /dating/likes-you': () => ({ count: 0, plus: false, profiles: [] })
}

createServer((req, res) => {
  let raw = ''
  req.on('data', (part) => { raw += part })
  req.on('end', () => {
    const route = new URL(req.url, 'http://x').pathname.replace(/^\/api\/v1/, '')
    let body = {}
    try { body = raw ? JSON.parse(raw) : {} } catch { /* not JSON */ }
    if (req.method !== 'GET') appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), call: `${req.method} ${route}`, body: { ...body, ...(body.password ? { password: '…' } : {}) } })}\n`)
    const answer = routes[`${req.method} ${route}`]
    const result = answer ? answer(body) : {}
    const [status, data] = Array.isArray(result) ? result : [200, result]
    if (!answer) console.log(`not canned: ${req.method} ${route}`)
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(data))
  })
}).listen(port, () => console.log(`stand-in server on http://localhost:${port}/api/v1`))
