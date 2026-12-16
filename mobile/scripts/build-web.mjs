#!/usr/bin/env node
// Builds the web version of TwoTickets (for iPhone and computers, in the browser) into dist-web/.
// It is served from a path on ariyoo.app: /twotickets unless TWOTICKETS_WEB_BASE_URL says otherwise.
//
//   npm run build:web                                  # → dist-web/, for https://ariyoo.app/twotickets/
//   TWOTICKETS_WEB_BASE_URL=/somewhere npm run build:web
//
// 1. Exports the app for the web with that base path (app.config.js reads TWOTICKETS_WEB_BASE_URL), with the
//    release checks on, so the Terms and Privacy links point at the live pages.
// 2. Fills the base path into the files in public/ (index.html, manifest, sign-in helper pages).
// 3. Moves fonts and icons out of assets/node_modules/, which .gitignore files skip and some hosts won't serve.
// 4. Copies index.html into a folder for each screen (settings/index.html, home/index.html…), so a reload or a
//    link to a screen opens the app on a plain static host such as ariyoo.app, with no rewrite rules.
//    Screens with an id in the address (a chat) need a host rewrite from <base>/* to <base>/index.html.
// 5. Checks the output has everything the page needs.
// No Expo account or EAS build is used: this runs on any computer or in GitHub Actions.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const out = join(root, 'dist-web')
const base = (process.env.TWOTICKETS_WEB_BASE_URL || '/twotickets').replace(/\/$/, '')
if (!/^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(base)) {
  console.error(`TWOTICKETS_WEB_BASE_URL must look like /twotickets (got "${base}")`)
  process.exit(1)
}

// The same public settings the phone builds use (GitHub APK and AAB workflows). None of these is a secret.
const defaults = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://kounpkxjjkuoabbofgay.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_mGGVjbDjEE9KET5IjaiUmw_nuk-I_gv',
  EXPO_PUBLIC_API_URL: 'https://reelmates-api-kshi.onrender.com/api/v1',
  EXPO_PUBLIC_WEB_URL: 'https://reelmates-api-kshi.onrender.com',
  EXPO_PUBLIC_EAS_PROJECT_ID: 'a3bbbbc6-34c1-4388-b870-ef4c49eaad72',
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '637012456949-o0g6gcgmjh03aom7bjau323ob1e4omg9.apps.googleusercontent.com'
}
const env = { ...defaults }
for (const [key, value] of Object.entries(process.env)) if (value) env[key] = value
Object.assign(env, { TWOTICKETS_WEB_BASE_URL: base, EXPO_PUBLIC_WEB_BASE_URL: base, NODE_ENV: 'production', CI: '1', EXPO_NO_TELEMETRY: '1', TWOTICKETS_RELEASE_CHECK: '1' })

rmSync(out, { recursive: true, force: true })
const r = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', out, '--clear'], { cwd: root, stdio: 'inherit', env })
if (r.status !== 0) process.exit(r.status ?? 1)

// Fill the base path into the copied public/ files.
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}
for (const file of walk(out)) {
  if (!['.html', '.json', '.js'].includes(extname(file)) || file.includes('/_expo/')) continue
  const text = readFileSync(file, 'utf8')
  if (text.includes('__BASE__')) writeFileSync(file, text.split('__BASE__').join(base))
}

// Fonts and icons: assets/node_modules/ → assets/pkg/, pointing the code there under a new bundle name.
const nm = join(out, 'assets/node_modules')
if (existsSync(nm)) {
  renameSync(nm, join(out, 'assets/pkg'))
  const jsDir = join(out, '_expo/static/js/web')
  let html = readFileSync(join(out, 'index.html'), 'utf8')
  for (const name of readdirSync(jsDir).filter((f) => f.endsWith('.js'))) {
    const code = readFileSync(join(jsDir, name), 'utf8').split(`${base}/assets/node_modules/`).join(`${base}/assets/pkg/`)
    const hash = createHash('md5').update(code).digest('hex')
    const renamed = name.replace(/-[0-9a-f]{32}\.js$/, `-${hash}.js`)
    rmSync(join(jsDir, name))
    writeFileSync(join(jsDir, renamed), code)
    html = html.split(name).join(renamed)
  }
  writeFileSync(join(out, 'index.html'), html)
}

// One copy of index.html per screen. Expo Router addresses drop "(group)" folders: app/(tabs)/home.tsx → /home.
const appDir = join(root, 'app')
const screens = walk(appDir)
  .map((f) => f.slice(appDir.length + 1).replace(/\.tsx$/, ''))
  .filter((r) => !r.split('/').some((part) => part.startsWith('_') || part.startsWith('+') || part.startsWith('[')))
  .map((r) => r.split('/').filter((part) => !/^\(.*\)$/.test(part)).join('/'))
  .filter((r) => r && r !== 'index')
const indexHtml = readFileSync(join(out, 'index.html'), 'utf8')
for (const screen of new Set(screens)) {
  mkdirSync(join(out, screen), { recursive: true })
  writeFileSync(join(out, screen, 'index.html'), indexHtml)
}

const must = ['index.html', 'manifest.json', 'settings/index.html', 'home/index.html', 'google-callback.html', 'google-callback.js', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'assets/pkg']
const missing = must.filter((f) => !existsSync(join(out, f)))
if (missing.length) {
  console.error(`Missing from the web build: ${missing.join(', ')}`)
  process.exit(1)
}
const html = readFileSync(join(out, 'index.html'), 'utf8')
if (!html.includes(`src="${base}/_expo/static/js/web/`)) {
  console.error(`index.html does not load the app from ${base}/_expo/`)
  process.exit(1)
}
const leftovers = walk(out).filter((f) => !f.includes('/_expo/') && ['.html', '.json', '.js'].includes(extname(f)) && readFileSync(f, 'utf8').includes('__BASE__'))
if (leftovers.length) {
  console.error(`Base path not filled in: ${leftovers.join(', ')}`)
  process.exit(1)
}
console.log(`Web build ready in dist-web/ (served from ${base}/, ${new Set(screens).size} screen addresses)`)
