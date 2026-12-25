// Android's memory checker (GWP-ASan) stays off. Since Android 14 it runs in about 1 of 100 starts of every app, for
// people who look for faults in native code. To note who used a piece of memory it follows a chain that the running code
// keeps. The JavaScript engine (Hermes) keeps that chain on phones, but not in its version for Intel processors (virtual
// phones, some Chromebooks), and it compiles on a stack of its own. There the checker read past the end of that stack,
// and the app closed while it opened ("Fatal signal 11", android_unsafe_frame_pointer_chase). Wayfare does the same.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins')

function withoutMemoryChecker(manifest) {
  AndroidConfig.Manifest.getMainApplicationOrThrow(manifest).$['android:gwpAsanMode'] = 'never'
  return manifest
}

module.exports = (config) =>
  withAndroidManifest(config, (mod) => {
    mod.modResults = withoutMemoryChecker(mod.modResults)
    return mod
  })
module.exports.withoutMemoryChecker = withoutMemoryChecker
