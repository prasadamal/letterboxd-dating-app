#!/usr/bin/env node
// Builds the web version of TwoTickets (for iPhone and computers, in the browser) into dist-web/.
// It is served from a path on ariyoo.app: /twotickets unless TWOTICKETS_WEB_BASE_URL says otherwise.
//
//   npm run build:web                                  # → dist-web/, for https://ariyoo.app/twotickets/
//   TWOTICKETS_WEB_BASE_URL=/somewhere npm run build:web
//
// 1. Exports the app for the web with that base path (app.config.js reads TWOTICKETS_WEB_BASE_URL), with the
//    release checks on, so the Terms and Privacy links point at the live pages.
// 2. Fills the base path into the files in public/ (index.html, manifest, sw.js, sign-in helper pages), and the
//    script's fingerprint into the page Google sends people back to.
// 3. Fonts: keeps the Latin, punctuation and symbol letters of the text fonts and stores every font the app
//    loads as WOFF2 (about 0.5 MB instead of 2 MB). Other scripts fall back to the phone's own fonts.
// 4. Moves fonts and icons out of assets/node_modules/, which .gitignore files skip and some hosts won't serve.
// 5. index.html: starts loading the app's fonts with the page, and lists the iPhone launch screens.
// 6. Copies index.html into a folder for each screen (settings/index.html, home/index.html…), so a reload or a
//    link to a screen opens the app on a plain static host such as ariyoo.app, with no rewrite rules.
//    Screens with an id in the address (a chat) need a host rewrite from <base>/* to <base>/index.html until
//    the offline helper (sw.js) is installed; after that it opens every address itself.
// 7. Fills in the offline helper's list of files and version, and checks the output has everything.
// No Expo account or EAS build is used: this runs on any computer or in GitHub Actions.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, extname, join, relative } from 'node:path'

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
  EXPO_PUBLIC_API_URL: 'https://kounpkxjjkuoabbofgay.supabase.co/functions/v1/api/v1',
  EXPO_PUBLIC_WEB_URL: 'https://ariyoo.app/twotickets',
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

// The page Google sends people back to always comes from the site, but the offline helper answers its script from the
// copy it saved, maybe a build behind: Android people who had opened the web version before were left on that page
// instead of going back to the app. With the script's fingerprint in its address, an older copy is never a match.
const callbackScript = `google-callback.js?v=${createHash('md5').update(readFileSync(join(out, 'google-callback.js'))).digest('hex').slice(0, 10)}`
{
  const page = join(out, 'google-callback.html')
  const text = readFileSync(page, 'utf8')
  if (!text.includes('google-callback.js?v=__CALLBACK__')) {
    console.error('google-callback.html does not load google-callback.js?v=__CALLBACK__')
    process.exit(1)
  }
  writeFileSync(page, text.replace('google-callback.js?v=__CALLBACK__', callbackScript))
}

// Fonts. Text fonts keep these letters (Latin with accents, punctuation, currency, arrows and symbols);
// icon fonts keep everything. All become WOFF2 under a new name, and the code is pointed at it.
const require = createRequire(import.meta.url)
const subsetFont = require('subset-font')
const fontverter = require('fontverter')
const KEEP = [[0x20, 0x7e], [0xa0, 0x24f], [0x2b0, 0x36f], [0x1e00, 0x1eff], [0x2000, 0x206f], [0x20a0, 0x20cf], [0x2100, 0x214f], [0x2190, 0x21ff], [0x2200, 0x23ff], [0x25a0, 0x27bf], [0xfb00, 0xfb06]]
let keepText = ''
for (const [from, to] of KEEP) for (let c = from; c <= to; c++) keepText += String.fromCodePoint(c)
const fontRenames = new Map() // old address -> new address, both under assets/node_modules/
const nmDir = join(out, 'assets/node_modules')
const fontFiles = existsSync(nmDir) ? walk(nmDir).filter((f) => f.endsWith('.ttf') && (f.includes('/@expo-google-fonts/') || /\/Ionicons\.[0-9a-f]{32}\.ttf$/.test(f))) : []
let fontBytes = [0, 0]
for (const file of fontFiles) {
  const source = readFileSync(file)
  const woff2 = file.includes('/@expo-google-fonts/') ? await subsetFont(source, keepText, { targetFormat: 'woff2' }) : await fontverter.convert(source, 'woff2')
  const name = basename(file).replace(/\.[0-9a-f]{32}\.ttf$/, `.${createHash('md5').update(woff2).digest('hex')}.woff2`)
  writeFileSync(join(dirname(file), name), woff2)
  rmSync(file)
  fontRenames.set(`${base}/${relative(out, file)}`, `${base}/${relative(out, join(dirname(file), name))}`)
  fontBytes = [fontBytes[0] + source.length, fontBytes[1] + woff2.length]
}
if (!fontFiles.some((f) => f.includes('/Ionicons.')) || !fontFiles.some((f) => f.includes('Inter_400Regular'))) {
  console.error('Fonts not found in the web build (Ionicons, Inter)')
  process.exit(1)
}
console.log(`Fonts: ${fontFiles.length} files, ${Math.round(fontBytes[0] / 1024)} KB -> ${Math.round(fontBytes[1] / 1024)} KB`)

// Fonts and icons: assets/node_modules/ → assets/pkg/, pointing the code there under a new bundle name.
const nm = join(out, 'assets/node_modules')
if (existsSync(nm)) {
  renameSync(nm, join(out, 'assets/pkg'))
  const jsDir = join(out, '_expo/static/js/web')
  let html = readFileSync(join(out, 'index.html'), 'utf8')
  for (const name of readdirSync(jsDir).filter((f) => f.endsWith('.js'))) {
    let code = readFileSync(join(jsDir, name), 'utf8')
    for (const [from, to] of fontRenames) {
      if (!code.includes(`"${from}"`)) continue
      code = code.split(`"${from}"`).join(`"${to}"`)
      fontRenames.delete(from)
    }
    code = code.split(`${base}/assets/node_modules/`).join(`${base}/assets/pkg/`)
    const hash = createHash('md5').update(code).digest('hex')
    const renamed = name.replace(/-[0-9a-f]{32}\.js$/, `-${hash}.js`)
    rmSync(join(jsDir, name))
    writeFileSync(join(jsDir, renamed), code)
    html = html.split(name).join(renamed)
  }
  writeFileSync(join(out, 'index.html'), html)
}
if (fontRenames.size) {
  console.error(`The app's code doesn't name these fonts, so they couldn't be renamed: ${[...fontRenames.keys()].join(', ')}`)
  process.exit(1)
}

// index.html: the fonts the app waits for (app/_layout.tsx) start loading with the page, not after the code.
{
  const layout = readFileSync(join(root, 'app/_layout.tsx'), 'utf8')
  const wanted = new Set([...layout.matchAll(/\b([A-Z][A-Za-z]+_\d{3}[A-Za-z]+)\b/g)].map((m) => m[1]))
  const pkg = join(out, 'assets/pkg')
  const fonts = walk(pkg).filter((f) => f.endsWith('.woff2') && (wanted.has(basename(f).split('.')[0]) || /\/Ionicons\.[0-9a-f]{32}\.woff2$/.test(f)))
  if (fonts.length !== wanted.size + 1) {
    console.error(`Preloads: found ${fonts.length} fonts for ${wanted.size + 1} (${[...wanted].join(', ')}, Ionicons)`)
    process.exit(1)
  }
  const links = fonts.map((f) => `<link rel="preload" href="${base}/${relative(out, f)}" as="font" type="font/woff2" crossorigin />`)
  // iPhone launch screens: public/splash/apple-splash-<width>x<height>@<scale>.png (scripts/make-web-images.mjs).
  const splashes = readdirSync(join(out, 'splash'))
    .map((f) => f.match(/^apple-splash-(\d+)x(\d+)@(\d)\.png$/))
    .filter(Boolean)
    .map(([file, w, h, s]) => `<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${s}) and (orientation: portrait)" href="${base}/splash/${file}" />`)
  if (splashes.length < 10) {
    console.error('iPhone launch screens missing from public/splash (run node scripts/make-web-images.mjs)')
    process.exit(1)
  }
  let html = readFileSync(join(out, 'index.html'), 'utf8')
  for (const [mark, lines] of [['<!-- font preloads -->', links], ['<!-- apple-touch-startup-image -->', splashes]]) {
    if (!html.includes(mark)) {
      console.error(`index.html has no "${mark}"`)
      process.exit(1)
    }
    html = html.replace(mark, lines.join('\n    '))
  }
  writeFileSync(join(out, 'index.html'), html)
}

// One copy of index.html per screen. Expo Router addresses drop "(group)" folders: app/(tabs)/home.tsx → /home.
const appDir = join(root, 'app')
const screens = walk(appDir)
  .map((f) => f.slice(appDir.length + 1).replace(/\.tsx$/, ''))
  .filter((r) => !r.split('/').some((part) => part.startsWith('_') || part.startsWith('+') || part.startsWith('[')))
  .map((r) => r.split('/').filter((part) => !/^\(.*\)$/.test(part)).join('/'))
  // A folder's index screen is the folder's own address: app/c/index.tsx → /c/.
  .map((r) => r.replace(/\/index$/, ''))
  .filter((r) => r && r !== 'index')
const indexHtml = readFileSync(join(out, 'index.html'), 'utf8')
for (const screen of new Set(screens)) {
  mkdirSync(join(out, screen), { recursive: true })
  writeFileSync(join(out, screen, 'index.html'), indexHtml)
}
// The Top 10 game goes round in chats, so its link says what it is there: its own title, line and picture.
{
  let page = indexHtml
  for (const [tag, value] of [
    ['og:title', 'My top 10 of 2026'],
    ['og:description', 'Choose your films, then two at a time: tap the one you liked more until your ten are in order.'],
    ['og:image', `https://ariyoo.app${base}/icons/top10-link.png`]
  ]) {
    const filled = page.replace(new RegExp(`(<meta property="${tag}" content=")[^"]*"`), (_, start) => `${start}${value}"`)
    if (!filled.includes(`content="${value}"`)) {
      console.error(`index.html has no ${tag} to fill in for the Top 10 game`)
      process.exit(1)
    }
    page = filled
  }
  writeFileSync(join(out, 'top10', 'index.html'), page)
}

// The offline helper stores, at install, what the app needs to open with no network: the code, the fonts it
// loads at the start, the pictures on the first screens, the icons, launch picture and sign-in helper pages.
// Its version (the build time, then a fingerprint of those files) changes with any of them, so each new build
// installs fresh copies and the browser takes the newest version (sw.js keeps the newest older one too).
{
  const files = walk(out).map((f) => relative(out, f))
  const offline = files
    .filter(
      (f) =>
        f.startsWith('_expo/static/js/web/') ||
        (f.startsWith('assets/pkg/') && f.endsWith('.woff2') && preloadedInIndex(f)) ||
        f.startsWith('assets/assets/') ||
        f.startsWith('assets/pkg/expo-router/assets/react-navigation/') ||
        ['manifest.json', 'open-link.js', 'register-sw.js', 'favicon.ico', 'google-callback.html', 'google-callback.js'].includes(f) ||
        (f.startsWith('icons/') && !['icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/link.png', 'icons/top10-link.png'].includes(f))
    )
    .sort()
  if (!offline.some((f) => f.startsWith('_expo/static/js/web/')) || !offline.some((f) => f.includes('Ionicons'))) {
    console.error('The offline list is missing the app code or the icon font')
    process.exit(1)
  }
  const fingerprint = createHash('md5')
  for (const f of ['index.html', ...offline]) fingerprint.update(f).update(readFileSync(join(out, f)))
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)
  const version = `${stamp}-${fingerprint.digest('hex').slice(0, 10)}`
  const swPath = join(out, 'sw.js')
  const sw = readFileSync(swPath, 'utf8')
  const filled = sw
    .replace("const VERSION = 'dev'; // filled in by the build", `const VERSION = '${version}';`)
    .replace('const PRECACHE = []; // filled in by the build', `const PRECACHE = ${JSON.stringify(offline.map((f) => `${base}/${f === 'google-callback.js' ? callbackScript : f}`))};`)
  if (filled === sw || filled.includes("'dev'") || filled.includes('PRECACHE = []')) {
    console.error('Could not fill in the offline list in sw.js')
    process.exit(1)
  }
  writeFileSync(swPath, filled)
  console.log(`Offline helper: ${offline.length} files, version ${version}`)
}
function preloadedInIndex(file) {
  return readFileSync(join(out, 'index.html'), 'utf8').includes(`${base}/${file}`)
}

const must = ['index.html', 'manifest.json', 'sw.js', 'open-link.js', 'register-sw.js', 'settings/index.html', 'home/index.html', 'google-callback.html', 'google-callback.js', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/splash.png', 'icons/apple-touch-icon.png', 'assets/pkg']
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
// By this name register-sw.js knows that the app's code has run: without it every page would take the code for missing.
const entry = html.match(new RegExp(`src="${base}/(_expo/static/js/web/[^"]+)"`))[1]
if (!readFileSync(join(out, entry), 'utf8').includes('.__r=')) {
  console.error(`${entry} no longer sets __r, which public/register-sw.js looks for`)
  process.exit(1)
}
const leftovers = walk(out).filter((f) => !f.includes('/_expo/') && ['.html', '.json', '.js'].includes(extname(f)) && readFileSync(f, 'utf8').includes('__BASE__'))
if (leftovers.length) {
  console.error(`Base path not filled in: ${leftovers.join(', ')}`)
  process.exit(1)
}
console.log(`Web build ready in dist-web/ (served from ${base}/, ${new Set(screens).size} screen addresses)`)
