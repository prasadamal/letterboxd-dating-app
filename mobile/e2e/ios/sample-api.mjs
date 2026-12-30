#!/usr/bin/env node
// Answers for the App Store pictures (store-pictures.sh): what the server's own code said for made-up people on a test
// machine (scripts/play-sample.json, the same as in Google Play's pictures), with its days moved to today. No poster
// addresses: films show the app's own posters, and no studio's artwork ends up in the listing.
//
//   node e2e/ios/sample-api.mjs [port]      "/answered": from now on, today's ten films are answered
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'

const port = Number(process.argv[2] || 4010)
const text = readFileSync(new URL('../../../scripts/play-sample.json', import.meta.url), 'utf8')
const DAY = 86_400_000
const moved = Math.floor(Date.now() / DAY) - Math.floor(Date.parse(JSON.parse(text).time) / DAY)
const sample = JSON.parse(text, (key, value) => {
  if (key === 'poster_url') return null
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d(T|$)/.test(value)) return value
  return new Date(Date.parse(value.slice(0, 10)) + moved * DAY).toISOString().slice(0, 10) + value.slice(10)
})
const session = { token: 'sample', refreshToken: 'sample', user: sample.answers['/auth/me'].user, platform: sample.answers['/platform/status/me'] }

let answered = false
createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  if (path === '/answered') answered = true
  const route = path.replace(/^\/api\/v1/, '')
  const answer = req.method !== 'GET' ? (route.startsWith('/auth/') ? session : { ok: true }) : (answered && sample.answered[route]) || sample.answers[route]
  if (!answer && path !== '/answered') console.log(`no sample answer: ${req.method} ${route}`)
  req.resume()
  res.writeHead(answer || path === '/answered' ? 200 : 404, { 'content-type': 'application/json' })
  res.end(JSON.stringify(answer || { message: 'Not found' }))
}).listen(port, () => console.log(`sample answers on http://localhost:${port}/api/v1`))
