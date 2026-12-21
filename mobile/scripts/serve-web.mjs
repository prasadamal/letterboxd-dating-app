#!/usr/bin/env node
// Serves dist-web/ at http://localhost:4173/twotickets/ (or the TWOTICKETS_WEB_BASE_URL path) to test the web build,
// the way ariyoo.app (a Render static site) does: a file or folder is served as it is, and any other address
// gets the site's not-found page (ariyoo.app/404.html), which hands a screen address to the app (public/open-link.js).
// TWOTICKETS_WEB_REWRITE=1 serves the app's index.html for those addresses instead, like a host rewrite rule.
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'

const dir = new URL('../dist-web', import.meta.url).pathname
const base = (process.env.TWOTICKETS_WEB_BASE_URL || '/twotickets').replace(/\/$/, '')
const port = Number(process.env.PORT || 4173)
const rewrite = process.env.TWOTICKETS_WEB_REWRITE === '1'
// Stands in for ariyoo.app/404.html (in the ariyoo-clone repo): the same script tag, status 404.
const notFound = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page not found · Ariyoo</title>\n<script src="${base}/open-link.js" data-not-found></script></head>\n<body><h1>We couldn't find that page.</h1></body></html>`
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg'
}
createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === base) return res.writeHead(301, { Location: `${base}/` }).end()
  const missing = () => res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(notFound)
  if (!path.startsWith(`${base}/`)) return missing()
  let file = normalize(join(dir, path.slice(base.length)))
  if (!file.startsWith(dir)) return res.writeHead(403).end()
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) {
    // Real files that are missing (a script, an icon) stay "not found"; screen addresses get the not-found page.
    if (extname(path)) return res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found')
    if (!rewrite) return missing()
    file = join(dir, 'index.html')
  }
  res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' })
  res.end(readFileSync(file))
}).listen(port, () => console.log(`http://localhost:${port}${base}/`))
