// Quick updates (docs/production/QUICK_UPDATES.md): the settings in the build, and the rules for sending one.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const vm = require('node:vm')
const { SourceSkips } = require('expo/fingerprint')
const fingerprint = require('../fingerprint.config.js')
const { parsePublishArgs, profileForChannel, updateEnv, bundleProblems, noMatchingBuildMessage } = require('../scripts/update-rules.cjs')

const appJson = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo
const eas = JSON.parse(fs.readFileSync('eas.json', 'utf8'))
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/versionLabel.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exports_ })
const { versionLabel } = exports_

// The machine's own release settings are left out: the workflows that build the APK and the Play file set them,
// and these tests run there too.
const RELEASE_SETTINGS = ['TWOTICKETS_RELEASE_CHECK', 'EAS_BUILD_PROFILE']

function appConfig(env) {
  const before = { ...process.env }
  for (const key of RELEASE_SETTINGS) delete process.env[key]
  Object.assign(process.env, env)
  try {
    return require('../app.config.js')({ config: JSON.parse(JSON.stringify(appJson)) })
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]
    Object.assign(process.env, before)
  }
}

test("updates come from this app's own Expo project, only to builds with the same phone code, and never hold up opening", () => {
  assert.equal(appJson.updates.url, `https://u.expo.dev/${appJson.extra.eas.projectId}`)
  assert.deepEqual(appJson.runtimeVersion, { policy: 'fingerprint' })
  assert.equal(appJson.updates.fallbackToCacheTimeout, 0)
  assert.equal(appJson.updates.checkAutomatically, 'ON_LOAD')
})

test("a release never asks the device check's stand-in server for updates", () => {
  const other = { TWOTICKETS_TEST_UPDATES_URL: 'http://10.0.2.2:4010/updates' }
  assert.equal(appConfig(other).updates.url, other.TWOTICKETS_TEST_UPDATES_URL)
  for (const name of ['production', 'preview']) {
    assert.equal(appConfig({ ...eas.build[name].env, ...other }).updates.url, appJson.updates.url)
  }
})

test('the Play build and an update work out the same app config, on any machine', () => {
  // On the build server EAS_BUILD_PROFILE is set; elsewhere only the settings in eas.json are.
  const { env } = eas.build.production
  assert.deepEqual(appConfig({ ...env, EAS_BUILD_PROFILE: 'production' }), appConfig(env))
})

test('each kind of build listens on its own channel, and development builds on none', () => {
  assert.equal(eas.build.production.channel, 'production')
  assert.equal(eas.build.preview.channel, 'preview')
  assert.equal(eas.build.development.channel, undefined)
  assert.equal(profileForChannel(eas, 'production').name, 'production')
  assert.throws(() => profileForChannel(eas, 'staging'), /No build profile .* "staging"/)
})

test("the fingerprint leaves out only what can't change the phone code", () => {
  for (const skip of ['PackageJsonScriptsAll', 'GitIgnore', 'ExpoConfigVersions']) assert.ok(fingerprint.sourceSkips & SourceSkips[skip], skip)
  for (const kept of ['ExpoConfigAll', 'ExpoConfigAssets', 'ExpoConfigExtraSection']) assert.equal(fingerprint.sourceSkips & SourceSkips[kept], 0, kept)
  assert.deepEqual(fingerprint.ignorePaths, ['eas.json'])
  assert.match(fs.readFileSync('.gitignore', 'utf8'), /^\/android\/$/m, 'otherwise a build and an update count different files')
})

test('sending one needs a channel and a message', () => {
  assert.deepEqual(parsePublishArgs(['--channel', 'production', '--message', 'Fix']), { channel: 'production', message: 'Fix', rollout: undefined, undo: false, dryRun: false })
  assert.equal(parsePublishArgs(['--channel', 'preview', '--message', 'x', '--rollout', '20']).rollout, 20)
  assert.equal(parsePublishArgs(['--channel', 'preview', '--message', 'x', '--dry-run']).dryRun, true)
  assert.equal(parsePublishArgs(['--channel', 'production', '--message', 'x', '--undo']).undo, true)
  assert.throws(() => parsePublishArgs(['--message', 'x']), /--channel/)
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', ' ']), /--message/)
  assert.throws(() => parsePublishArgs(['--channel', '--message', 'x']), /--channel needs a value/)
  for (const share of ['0', '101', '12.5', 'all']) assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', 'x', '--rollout', share]), /1 to 100/)
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', 'x', '--undo', '--rollout', '10']), /--undo/)
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', 'x', '--force']), /Unknown option --force/)
})

test("an update is made with the build's own settings, never this machine's", () => {
  const profile = { name: 'production', env: { EXPO_PUBLIC_API_URL: 'https://live.test/api', TWOTICKETS_RELEASE_CHECK: '1' } }
  assert.deepEqual(updateEnv({ PATH: '/bin', EXPO_PUBLIC_API_URL: 'http://localhost', EXPO_PUBLIC_EXTRA: '1', TWOTICKETS_TEST_UPDATES_URL: 'http://x', TWOTICKETS_ALLOW_NO_PUSH: '1' }, profile), {
    PATH: '/bin', EXPO_PUBLIC_API_URL: 'https://live.test/api', TWOTICKETS_RELEASE_CHECK: '1', EAS_BUILD_PROFILE: 'production', TWOTICKETS_REQUIRE_PUSH: '1', EXPO_NO_DOTENV: '1'
  })
})

test('an update that would lose the server, live chat or Google sign-in is stopped', () => {
  const { env } = eas.build.production
  const whole = `${'x'.repeat(200_000)}${env.EXPO_PUBLIC_API_URL} ${env.EXPO_PUBLIC_SUPABASE_URL} ${env.EXPO_PUBLIC_SUPABASE_ANON_KEY} ${env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID}`
  assert.deepEqual(bundleProblems(whole, env), [])
  // The server's address begins with the database's: without live chat only the missing key tells.
  assert.ok(env.EXPO_PUBLIC_API_URL.startsWith(env.EXPO_PUBLIC_SUPABASE_URL))
  for (const name of ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID']) {
    assert.match(bundleProblems(whole.replace(env[name], ''), env).join(), new RegExp(`does not contain ${name}`))
  }
  for (const name of ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID']) {
    assert.match(bundleProblems(whole, { ...env, [name]: undefined }).join(), new RegExp(`has no ${name}`))
  }
  assert.match(bundleProblems('tiny', env).join(), /suspiciously small/)
})

test('without a matching build it says that a new one is needed', () => {
  assert.match(noMatchingBuildMessage('production', '03d68acbbc2ae906'), /reach nobody[\s\S]*needs a new build/)
})

test('Settings and reports say which update a phone runs', () => {
  const update = { isEnabled: true, isEmbeddedLaunch: false, updateId: 'a1b2c3d4-0000-4000-8000-000000000000' }
  assert.equal(versionLabel('1.6.8', update), '1.6.8+a1b2c3d4')
  assert.equal(versionLabel('1.6.8', { ...update, isEmbeddedLaunch: true }), '1.6.8')
  assert.equal(versionLabel('1.6.8', { ...update, isEnabled: false }), '1.6.8')
  assert.equal(versionLabel('1.6.8', { isEnabled: true, isEmbeddedLaunch: false }), '1.6.8', 'the web version')
})

test('Play builds are shrunk, which also puts the mapping file for crash reports in the bundle', () => {
  const [, props] = appJson.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties')
  assert.equal(props.android.enableMinifyInReleaseBuilds, true)
  assert.equal(props.android.enableShrinkResourcesInReleaseBuilds, true)
})
