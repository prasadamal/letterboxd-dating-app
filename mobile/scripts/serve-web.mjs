#!/usr/bin/env node
// Serves dist-web/ at http://localhost:4173/kando/ (or the TWOTICKETS_WEB_BASE_URL path) to test the web build,
// the way ariyoo.app (a Render static site) does: a folder serves its index.html, anything else is 404.
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'

const dir = new URL('../dist-web', import.meta.url).pathname
const base = (process.env.TWOTICKETS_WEB_BASE_URL || '/kando').replace(/\/$/, '')
const port = Number(process.env.PORT || 4173)
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg'
}
createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === base) return res.writeHead(301, { Location: `${base}/` }).end()
  if (!path.startsWith(`${base}/`)) return res.writeHead(404).end('not found')
  let file = normalize(join(dir, path.slice(base.length)))
  if (!file.startsWith(dir)) return res.writeHead(403).end()
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) return res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found')
  res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' })
  res.end(readFileSync(file))
}).listen(port, () => console.log(`http://localhost:${port}${base}/`))
