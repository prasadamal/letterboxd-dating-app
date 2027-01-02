const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { fasterCode } = require('../plugins/faster-code.cjs')

test('Android may make the code faster: in the build file of the installed Expo', () => {
  const template = execFileSync('tar', ['xzOf', 'node_modules/expo/template.tgz', 'package/android/app/build.gradle'], { encoding: 'utf8' })
  const after = fasterCode(template)
  assert.match(after, /proguardFiles getDefaultProguardFile\("proguard-android-optimize\.txt"\), "proguard-rules\.pro"/)
  assert.ok(!after.includes('"proguard-android.txt"'))
  assert.equal(fasterCode(after), after, 'writing it twice changes nothing more')
  assert.throws(() => fasterCode(template.replace('proguard-android.txt', 'other.txt')), /Expo's build\.gradle changed/)
})

test('the app is built with it, and shrunk', () => {
  const { plugins } = require('../app.json').expo
  assert.ok(plugins.includes('./plugins/faster-code.cjs'))
  assert.equal(plugins.find((p) => p[0] === 'expo-build-properties')[1].android.enableMinifyInReleaseBuilds, true)
})

// Settings reach Expo's phone parts by the name of an annotation. Without these rules "Restart" into a new version did
// nothing in the optimised app (phone test of 2 January 2027). Expo 58 brings the same rules along.
test('the optimiser leaves alone what Expo finds by its name, as long as Expo does not say so itself', () => {
  const { extraProguardRules } = require('../app.json').expo.plugins.find((p) => p[0] === 'expo-build-properties')[1].android
  const rules = extraProguardRules.split('\n')
  for (const name of ['interface expo.modules.kotlin.records.Record', '@interface expo.modules.kotlin.records.Field { *; }', '@interface expo.modules.kotlin.records.Required { *; }']) assert.ok(rules.includes(`-keep ${name}`), name)
  const own = require('node:fs').readFileSync('node_modules/expo-modules-core/android/proguard-rules.pro', 'utf8')
  assert.ok(!own.includes('@interface expo.modules.kotlin.records.Field'), 'Expo brings the rule along now: extraProguardRules in app.json can go')
})
