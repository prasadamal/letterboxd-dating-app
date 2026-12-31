#!/usr/bin/env node
// For home-screen.sh: serves the web version (dist-web) as ariyoo.app does, with the stand-in server (fake-api.mjs) under
// the same address, someone signed in, and a small script in the page that reports what the iPhone tells it.
//
//   npm run build:web && node e2e/ios/home-screen-server.mjs <port> <port of fake-api> <file for the reports>
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { extname, join, normalize } from 'node:path'

const [port, api, reports] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]]
const dir = new URL('../../dist-web', import.meta.url).pathname
const LIVE_API = 'https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1'
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf' }

function inThePage() {
  localStorage.setItem('twotickets_session', JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }))
  const height = (css) => {
    const probe = document.createElement('div')
    probe.style.cssText = `position:fixed;top:0;left:0;width:0;visibility:hidden;${css}`
    document.body.append(probe)
    const tall = Math.round(probe.getBoundingClientRect().height)
    probe.remove()
    return tall
  }
  const tell = () => {
    const bar = document.querySelector('[role=tablist]')
    const question = document.querySelector('[role=alertdialog]')?.getBoundingClientRect()
    const report = {
      homeScreen: navigator.standalone === true, path: location.pathname, screen: screen.height, inner: innerHeight, visual: Math.round(visualViewport.height), client: document.documentElement.clientHeight,
      vh: height('height:100vh'), dvh: height('height:100dvh'), svh: height('height:100svh'), lvh: height('height:100lvh'),
      top: height('height:env(safe-area-inset-top)'), bottom: height('height:env(safe-area-inset-bottom)'),
      app: document.getElementById('root').offsetHeight, menuBarEnds: bar ? Math.round(bar.getBoundingClientRect().bottom) : null, scrolled: Math.round(scrollY),
      typing: /INPUT|TEXTAREA/.test(document.activeElement?.tagName), question: question ? Math.round(question.top + question.height / 2) : null
    }
    fetch('/report', { method: 'POST', body: JSON.stringify(report) }).catch(() => undefined)
  }
  addEventListener('load', () => setInterval(tell, 1000))
}

createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  if (pathname === '/report') {
    let body = ''
    req.on('data', (part) => (body += part))
    return req.on('end', () => {
      appendFileSync(reports, `${JSON.stringify({ at: new Date().toISOString(), ...JSON.parse(body) })}\n`)
      res.writeHead(204).end()
    })
  }
  if (pathname.startsWith('/api/')) {
    const onward = request({ host: 'localhost', port: api, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers)
      answer.pipe(res)
    })
    onward.on('error', () => res.writeHead(502).end())
    return req.pipe(onward)
  }
  let file = normalize(join(dir, decodeURIComponent(pathname).replace(/^\/twotickets/, '')))
  if (!file.startsWith(dir)) return res.writeHead(403).end()
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) return res.writeHead(404).end('not found')
  let content = readFileSync(file)
  // The very build that goes live, only that it asks the stand-in server.
  if (extname(file) === '.js') content = String(content).replaceAll(LIVE_API, `http://localhost:${port}/api/v1`)
  if (file.endsWith('index.html')) content = String(content).replace('</head>', `<script>(${inThePage})()</script></head>`)
  res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  res.end(content)
}).listen(port, () => console.log(`http://localhost:${port}/twotickets/`))
