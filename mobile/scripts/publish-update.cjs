#!/usr/bin/env node
// Sends a change in the app's JavaScript to installed apps without a new build or Play review (EAS Update).
//
//   npm run update:publish -- --channel production --message "Clearer rating buttons" [--rollout 20]
//   npm run update:publish -- --channel production --undo --message "Back to the build's own code"
//   add --dry-run to make and check everything without sending it
//
// Expo's workflow .eas/workflows/twotickets-update.yml runs this on Expo's machine, which has google-services.json.
// Steps: make the JavaScript with the build's own settings (eas.json) → check it reaches the server and Google →
// work out the fingerprint of the phone code → stop unless a finished build on that channel has the same one → send.
// How it works and what still needs a build: docs/production/QUICK_UPDATES.md. The rules: scripts/update-rules.cjs.
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { bundleProblems, noMatchingBuildMessage, parsePublishArgs, profileForChannel, updateEnv } = require('./update-rules.cjs')

const EAS_CLI = 'eas-cli@27.10.0'
const app = path.resolve(__dirname, '..')
const dist = path.join(app, 'dist')

function run(cmd, args, env, { capture = false } = {}) {
  const shown = [cmd, ...args].map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')
  console.log(`\n$ ${shown}`)
  const r = spawnSync(cmd, args, { cwd: app, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0) throw new Error(`Failed: ${shown}`)
  return r.stdout || ''
}

function readBundle() {
  const dir = path.join(dist, '_expo', 'static', 'js', 'android')
  if (!fs.existsSync(dir)) return ''
  return fs.readdirSync(dir).filter((f) => /\.(hbc|js)$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f)).toString('latin1')).join('\n')
}

function main() {
  const args = parsePublishArgs(process.argv.slice(2))
  const profile = profileForChannel(JSON.parse(fs.readFileSync(path.join(app, 'eas.json'), 'utf8')), args.channel)
  const env = updateEnv(process.env, profile)
  console.log(`Channel "${args.channel}", with the settings of the "${profile.name}" builds.`)

  if (!args.undo) {
    fs.rmSync(dist, { recursive: true, force: true })
    run('npx', ['expo', 'export', '--platform', 'android', '--output-dir', 'dist', '--dump-sourcemap', '--dump-assetmap'], env)
    const problems = bundleProblems(readBundle(), env)
    if (problems.length) throw new Error(problems.join('\n'))
    console.log('✔ The JavaScript reaches the server and Google sign-in.')
  }

  const runtime = JSON.parse(run('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', 'android'], env, { capture: true })).runtimeVersion
  console.log(`Phone code fingerprint: ${runtime}`)
  const builds = JSON.parse(
    run('npx', ['--yes', EAS_CLI, 'build:list', '--platform', 'android', '--channel', args.channel, '--runtime-version', runtime, '--status', 'finished', '--limit', '1', '--json', '--non-interactive'], env, { capture: true }) || '[]'
  )
  if (!builds.length) throw new Error(noMatchingBuildMessage(args.channel, runtime))
  console.log(`✔ Build ${builds[0].appVersion || ''} (${builds[0].appBuildVersion || '?'}) has the same phone code.`)

  if (args.dryRun) return console.log('\nChecked only: nothing was sent.')
  if (args.undo) {
    run('npx', ['--yes', EAS_CLI, 'update:roll-back-to-embedded', '--channel', args.channel, '--platform', 'android', '--runtime-version', runtime, '--message', args.message, '--non-interactive'], env)
    return console.log("\nDone: phones go back to their build's own code, at the start after their next one.")
  }
  run('npx', [
    '--yes', EAS_CLI, 'update', '--channel', args.channel, '--environment', profile.name, '--message', args.message, '--platform', 'android',
    '--skip-bundler', '--input-dir', 'dist', ...(args.rollout ? ['--rollout-percentage', String(args.rollout)] : []), '--non-interactive'
  ], env)
  console.log('\nSent. Phones download it at their next start and use it from the start after that.')
}

try {
  main()
} catch (err) {
  console.error(`\n✖ ${err instanceof Error ? err.message : err}`)
  process.exit(1)
}
