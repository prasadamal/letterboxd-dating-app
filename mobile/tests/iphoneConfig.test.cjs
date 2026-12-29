// The iPhone's own settings reach every iPhone build, and nothing of them reaches Android (scripts/iphone-config.cjs).
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')

const eas = JSON.parse(fs.readFileSync('eas.json', 'utf8'))
const appJson = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]))

function appConfig(env = {}) {
  const before = process.env.TWOTICKETS_IPHONE
  delete process.env.TWOTICKETS_IPHONE
  Object.assign(process.env, env)
  try {
    return require('../app.config.js')({ config: JSON.parse(JSON.stringify(appJson)) })
  } finally {
    if (before === undefined) delete process.env.TWOTICKETS_IPHONE
    else process.env.TWOTICKETS_IPHONE = before
  }
}

test('every iPhone build gets the iPhone’s settings, and no Android build does', () => {
  for (const [name, profile] of Object.entries(eas.build)) {
    const from = profile.extends ? eas.build[profile.extends] : {}
    assert.equal({ ...from.ios?.env, ...profile.ios?.env }.TWOTICKETS_IPHONE, '1', name)
    assert.equal({ ...from.env, ...profile.env, ...from.android?.env, ...profile.android?.env }.TWOTICKETS_IPHONE, undefined, name)
  }
  const iphone = appConfig({ TWOTICKETS_IPHONE: '1' })
  assert.equal(iphone.ios.usesAppleSignIn, true)
  assert.match(iphone.plugins.find((p) => p[0] === 'expo-secure-store')[1].faceIDPermission, /^TwoTickets keeps you logged in/)
  assert.equal(iphone.plugins.length, appJson.plugins.length)
  // Without it iOS closes the app when someone saves their result picture from the share sheet.
  assert.match(iphone.ios.infoPlist.NSPhotoLibraryAddUsageDescription, /photos/)
  assert.deepEqual({ ...iphone.ios.infoPlist, ...appJson.ios.infoPlist }, iphone.ios.infoPlist)
})

// Android's fingerprint covers all of the app config, also the part for iPhones.
test('without the iPhone’s switch the app config is what Android has always had', () => {
  const config = appConfig()
  assert.deepEqual(config.ios, appJson.ios)
  assert.deepEqual(config.plugins, appJson.plugins)
  assert.equal(appJson.ios.usesAppleSignIn, undefined, 'the iPhone’s settings go into scripts/iphone-config.cjs')
  assert.deepEqual(appJson.ios.privacyManifests, { NSPrivacyAccessedAPITypes: [] })
})

// Apple refuses an upload that uses these without saying why (node_modules/**/PrivacyInfo.xcprivacy).
test('the privacy manifest covers what the libraries declare', () => {
  const declared = new Map(appConfig({ TWOTICKETS_IPHONE: '1' }).ios.privacyManifests.NSPrivacyAccessedAPITypes.map((t) => [t.NSPrivacyAccessedAPIType, t.NSPrivacyAccessedAPITypeReasons]))
  const manifests = fs.readdirSync('node_modules').filter((name) => /^(expo|react-native)/.test(name)).flatMap((name) => files(`node_modules/${name}`)).filter((file) => file.endsWith('/PrivacyInfo.xcprivacy'))
  assert.ok(manifests.length > 5, 'the libraries’ own lists were found')
  for (const file of manifests) {
    for (const [, kind, reasons] of fs.readFileSync(file, 'utf8').matchAll(/<string>(NSPrivacyAccessedAPICategory\w+)<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([\s\S]*?)<\/array>/g)) {
      for (const [, reason] of reasons.matchAll(/<string>([\w.]+)<\/string>/g)) assert.ok(declared.get(kind)?.includes(reason), `${file}: ${kind} ${reason}`)
    }
  }
})

// react-native.config.js alone left it in: Expo finds the libraries that come with a part for Expo by itself.
test('Google’s library stays out of the iPhone app, and in Android’s', () => {
  const { execFileSync } = require('node:child_process')
  const google = '@react-native-google-signin/google-signin'
  const linked = (command, platform) => execFileSync('node', ['node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js', command, '-p', platform, '--json'], { encoding: 'utf8' })
  for (const command of ['resolve', 'react-native-config']) assert.ok(!linked(command, 'ios').includes(`"${google}"`), command)
  assert.ok(linked('react-native-config', 'android').includes(`"${google}"`))
})
