#!/usr/bin/env node
// The full check: everything CI checks, on this computer, in about two minutes. Run it before pushing:
//
//   node scripts/check.mjs
//
// Server: state index, tests, Postgres functions, website build. App: types, tests, lint, phone bundles.
// Then it builds the web version and uses it in a real browser with a fake TwoTickets API and a fake Google.
// Nothing touches the live server. A part that can't run here (Safari's engine, Postgres) is listed at the end; CI runs it.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const hook = (...args) => spawnSync(process.execPath, [join(root, '.claude/hooks/full-check.mjs'), ...args], { cwd: root, encoding: 'utf8' }).stdout.trim()
const PORT = '4183'
const PARTS = 5 // the browser test's flows, split over this many browsers side by side
const SKIPPED = 77
const began = Date.now()
const notRun = []
const children = new Set()
const stopAll = () => { for (const c of children) try { process.kill(-c.pid) } catch { /* already gone */ } }
process.on('exit', stopAll)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1))

function start(cmd, args, dir, env) {
  const child = spawn(cmd, args, { cwd: join(root, dir), env: { ...process.env, CI: '1', ...env }, detached: true })
  children.add(child)
  child.log = ''
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { child.log += d })
  child.done = new Promise((resolve) => {
    child.on('error', (e) => { child.log += e.message; resolve(1) })
    child.on('close', (code) => { children.delete(child); resolve(code ?? 1) })
  })
  return child
}
async function step(name, cmd, args, dir = '.', env = {}) {
  const t = Date.now()
  const child = start(cmd, args, dir, env)
  const code = await child.done
  if (code === SKIPPED) { notRun.push(name); return }
  console.log(`${code ? 'FAIL' : 'ok  '} ${name} (${Math.round((Date.now() - t) / 1000)}s)`)
  if (code) {
    const lines = child.log.trim().split('\n')
    // A test that fails in the middle of hundreds isn't among the last lines: each one is shown with what it says.
    const failed = lines.flatMap((line, i) => (/^\s*not ok \d+/.test(line) ? lines.slice(i, i + 25) : []))
    console.log([...failed.slice(0, 150), ...lines.slice(-60)].join('\n'))
    throw new Error(name)
  }
}
async function install(dir) {
  const lock = join(root, dir, 'package-lock.json'), done = join(root, dir, 'node_modules/.package-lock.json')
  if (!existsSync(done) || statSync(done).mtimeMs < statSync(lock).mtimeMs) await step(`install ${dir === '.' ? 'server' : dir}`, 'npm', ['ci', '--no-audit', '--no-fund'], dir)
}
// Waits for all of them, so one failure doesn't hide the others. Returns the names that failed.
const all = async (steps) => (await Promise.allSettled(steps)).filter((r) => r.status === 'rejected').map((r) => r.reason.message)

// Builds the web version, then uses it in the browser while the other parts finish.
async function web() {
  const { chromium, webkit, firefox } = createRequire(join(root, 'mobile/package.json'))('playwright')
  const names = { chromium: 'Chrome', webkit: 'Safari', firefox: 'Firefox' }
  const engines = ['chromium']
  for (const engine of [webkit, firefox]) {
    if (existsSync(engine.executablePath())) engines.push(engine.name())
    else notRun.push(`web: ${names[engine.name()]} (its engine is not installed here)`)
  }
  await step('web: build', 'npm', ['run', 'build:web'], 'mobile')
  if (!existsSync(chromium.executablePath())) await step('install Chrome for the browser test', 'npx', ['playwright', 'install', 'chromium'], 'mobile')
  const site = start(process.execPath, ['scripts/serve-web.mjs'], 'mobile', { PORT })
  for (let i = 0; i < 50 && !site.log.includes(PORT); i++) await new Promise((r) => setTimeout(r, 100))
  for (const engine of engines) {
    const broken = await all(Array.from({ length: PARTS }, (_, i) => step(
      `web: use it in ${names[engine]}, part ${i + 1} of ${PARTS}`, process.execPath, ['scripts/web-smoke.mjs'], 'mobile',
      { WEB_SMOKE_BROWSERS: engine, WEB_SMOKE_PART: `${i + 1}/${PARTS}`, TWOTICKETS_WEB_ORIGIN: `http://localhost:${PORT}` }
    )))
    if (broken.length) throw new Error(broken.join('; '))
  }
}

const code = hook('fingerprint')
hook('running', code)
let failed = await all([install('.'), install('mobile')])
if (!failed.length && !existsSync(join(root, 'mobile/node_modules/playwright'))) {
  // The same version and the same way as .github/workflows/twotickets-web.yml: it is not a project dependency.
  failed = await all([step('install the browser test', 'npm', ['install', '--no-save', '--no-audit', '--no-fund', 'playwright@1.63.0'], 'mobile')])
}
if (!failed.length) {
  // The phone bundles get their own temporary folder: both exports keep a cache there and the web build clears it.
  const tmp = join(root, 'mobile/node_modules/.cache/full-check')
  mkdirSync(tmp, { recursive: true })
  failed = await all([
    step('server: state index', process.execPath, ['scripts/state-index.mjs', '--check']),
    step('server: Postgres functions', './scripts/check-postgres.sh', []),
    step('server: tests', 'npm', ['test']),
    step('server: website build', 'npm', ['run', 'build']),
    step('app: types', 'npm', ['run', 'typecheck'], 'mobile'),
    step('app: tests', 'npm', ['test'], 'mobile'),
    step('app: lint', 'npm', ['run', 'lint'], 'mobile'),
    step('app: phone bundles', 'npx', ['expo', 'export', '--platform', 'android', '--platform', 'ios', '--output-dir', join(tmp, 'bundles')], 'mobile', { TMPDIR: tmp }),
    web(),
  ])
}
const secs = Math.round((Date.now() - began) / 1000)
for (const name of notRun) console.log(`not run here: ${name}`)
if (failed.length) {
  console.log(`\nThe full check FAILED after ${secs}s: ${failed.join('; ')}`)
  process.exit(1)
}
if (hook('fingerprint') !== code) {
  console.log('\nEverything passed, but the code changed while the check ran. Run it again.')
  process.exit(1)
}
hook('passed', code)
console.log(`\nThe full check passed in ${secs}s.${notRun.length ? ' CI covers the parts that were not run here.' : ''} Screenshots are in mobile/web-smoke/.`)
process.exit(0)
