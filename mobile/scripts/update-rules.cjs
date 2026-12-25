// Quick updates (EAS Update): the rules scripts/publish-update.cjs follows, kept apart so they are tested
// (tests/quickUpdates.test.cjs). An update carries only the app's JavaScript and pictures. It is made with exactly the
// settings the store build had, and goes out only when a finished build with the same phone code exists to receive it.

const USAGE =
  'npm run update:publish -- --channel production --message "What it changes" [--rollout 20] [--dry-run]\n' +
  '  back to the build\'s own code:  npm run update:publish -- --channel production --undo --message "Why"'

function parsePublishArgs(argv) {
  const withValue = ['--channel', '--message', '--rollout']
  const flags = ['--dry-run', '--undo']
  const given = {}
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i]
    if (flags.includes(name)) given[name] = true
    else if (withValue.includes(name)) {
      const value = argv[i + 1]
      if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value.\n${USAGE}`)
      given[name] = value.trim()
      i += 1
    } else throw new Error(`Unknown option ${name}.\n${USAGE}`)
  }
  if (!given['--channel']) throw new Error(`Say which phones get it with --channel (preview or production).\n${USAGE}`)
  if (!given['--message']) throw new Error(`Say what it changes with --message; it shows on expo.dev.\n${USAGE}`)
  const undo = Boolean(given['--undo'])
  let rollout
  if (given['--rollout'] !== undefined) {
    rollout = Number(given['--rollout'])
    if (!Number.isInteger(rollout) || rollout < 1 || rollout > 100) throw new Error('--rollout must be a whole number from 1 to 100.')
    if (undo) throw new Error('--undo goes to every phone at once; leave out --rollout.')
  }
  return { channel: given['--channel'], message: given['--message'], rollout, undo, dryRun: Boolean(given['--dry-run']) }
}

/** The build profile in eas.json whose builds listen on this channel; its env is what they were built with. */
function profileForChannel(eas, channel) {
  const listening = Object.entries(eas.build || {}).filter(([, p]) => p.channel === channel && !p.developmentClient)
  if (listening.length !== 1) {
    throw new Error(listening.length ? `More than one build profile in eas.json uses the channel "${channel}".` : `No build profile in eas.json uses the channel "${channel}".`)
  }
  const [name, profile] = listening[0]
  return { name, env: { ...(profile.env || {}) } }
}

/** The environment an update is made in: the build's own settings from eas.json, none from this machine or .env files. */
function updateEnv(shell, profile) {
  const env = {}
  for (const [key, value] of Object.entries(shell)) {
    if (value !== undefined && !/^(EXPO_PUBLIC_|TWOTICKETS_)/.test(key)) env[key] = value
  }
  // TWOTICKETS_REQUIRE_PUSH: without google-services.json the update would switch notifications off (app.config.js).
  return { ...env, ...profile.env, EAS_BUILD_PROFILE: profile.name, TWOTICKETS_REQUIRE_PUSH: '1', EXPO_NO_DOTENV: '1' }
}

/** What is wrong with an update's JavaScript, found before it is sent. */
function bundleProblems(bundle, env) {
  if (bundle.length < 100_000) return ['The JavaScript is suspiciously small; the export probably failed.']
  const needed = [
    ['EXPO_PUBLIC_API_URL', 'the app could not reach its server'],
    ['EXPO_PUBLIC_SUPABASE_URL', 'chat would stop being live'],
    // The server's address begins with the database's, so finding that one in the JavaScript proves nothing by itself.
    // The key next to it is used for live chat alone.
    ['EXPO_PUBLIC_SUPABASE_ANON_KEY', 'chat would stop being live'],
    ['EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', 'nobody could sign in with Google']
  ]
  return needed.flatMap(([name, harm]) => {
    const value = env[name]
    if (!value) return [`eas.json has no ${name} for this channel: ${harm}.`]
    return bundle.includes(value) ? [] : [`The JavaScript does not contain ${name} (${value}): ${harm}.`]
  })
}

function noMatchingBuildMessage(channel, runtimeVersion) {
  return (
    `No finished Android build on the channel "${channel}" has this phone code (${runtimeVersion.slice(0, 12)}…), so the update would reach nobody.\n` +
    'Either the phone side changed since that build (a library, a permission, an icon, a plugin or app.config.js), and this\n' +
    'needs a new build, or no build listens on this channel yet.'
  )
}

module.exports = { parsePublishArgs, profileForChannel, updateEnv, bundleProblems, noMatchingBuildMessage }
