const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { gunzipSync } = require('node:zlib')
const { freshStart } = require('../plugins/fresh-start.cjs')

/** Android's start screen as the installed Expo makes it. */
function expoStartScreen() {
  const files = gunzipSync(readFileSync('node_modules/expo/template.tgz')).toString('utf8')
  const at = files.indexOf('class MainActivity : ReactActivity() {')
  return files.slice(files.lastIndexOf('package com.helloworld', at), files.indexOf('\n}\n', at) + 3)
}

test('what opened the app before Android closed it is dropped, and what is tapped just now is kept', () => {
  const before = expoStartScreen()
  const after = freshStart(before)
  const order = (...parts) => {
    const places = parts.map((part) => after.indexOf(part))
    assert.ok(places.every((place, i) => place > (places[i - 1] ?? -1)), `${parts.join(' … ')} in ${after}`)
  }
  // React Native reads the link that opened the app from the screen's own intent, so the new one goes there first of all.
  order('override fun onNewIntent(intent: android.content.Intent) {', 'setIntent(intent)', 'super.onNewIntent(intent)', 'override fun onCreate(')
  order('override fun onCreate(', 'if (savedInstanceState != null || fromRecents) {', 'intent = android.content.Intent(android.content.Intent.ACTION_MAIN)', 'addOnNewIntentListener {', 'initialURL = url', 'ExpoNotificationLifecycleListener().onCreate(this, null)', 'super.onCreate(null)')
  for (const line of before.split('\n').filter((l) => l.trim())) assert.ok(after.includes(line), `nothing of Expo's own is lost: ${line}`)
  assert.equal(freshStart(after), after, 'writing it twice changes nothing more')
  assert.throws(() => freshStart(before.replace('savedInstanceState: Bundle?', 'state: Bundle?')), /Expo's MainActivity changed/)
  assert.throws(() => freshStart(before.replace('override fun onCreate(', 'override fun onNewIntent(intent: Intent) {}\n\n  override fun onCreate(')), /Expo's MainActivity changed/)
})

test('Expo and the libraries still do what the start screen counts on', () => {
  const source = (file) => readFileSync(`node_modules/${file}`, 'utf8')
  // What Expo takes never reaches the start screen's own listener, and what it doesn't take always does.
  assert.match(source('expo/android/src/main/java/expo/modules/ReactActivityDelegateWrapper.kt'), /fun onNewIntent\(intent: Intent\?\): Boolean \{\s+if \(!loadAppReady\.isCompleted\) \{\s+return false\s+\}/)
  assert.match(source('expo-linking/android/src/main/java/expo/modules/linking/LinkingReactActivityLifecycleListener.kt'), /fun onNewIntent\(intent: Intent\?\): Boolean \{\s+onReceiveURL\(intent\?\.data\)\s+return true/)
  assert.match(source('react-native/ReactAndroid/src/main/java/com/facebook/react/ReactActivity.java'), /void onNewIntent\(Intent intent\) \{\s+if \(!mDelegate\.onNewIntent\(intent\)\) \{\s+super\.onNewIntent\(intent\);/)
  // The app's own code asks React Native what opened it, and React Native asks the screen.
  assert.match(source('expo-router/build/fork/useLinking.native.js'), /react_native_1\.Linking\.getInitialURL\(\)/)
  assert.match(source('react-native/ReactAndroid/src/main/java/com/facebook/react/modules/intent/IntentModule.kt'), /fun getInitialURL\(promise: Promise\)[\s\S]*?currentActivity[\s\S]*?\.intent[\s\S]*?\.data/)
  assert.match(source('expo-linking/android/src/main/java/expo/modules/linking/ExpoLinkingModule.kt'), /companion object \{\s+var initialURL: Uri\? = null/)
  assert.match(source('expo-notifications/android/src/main/java/expo/modules/notifications/service/delegates/ExpoNotificationLifecycleListener.kt'), /override fun onCreate\(activity: Activity[\s\S]*activity\.intent\?\.extras[\s\S]*onNotificationResponseFromExtras\(extras\)[\s\S]*override fun onNewIntent/)
})

test('the app is built with it', () => {
  assert.ok(require('../app.json').expo.plugins.includes('./plugins/fresh-start.cjs'))
})
