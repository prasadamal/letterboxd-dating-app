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
