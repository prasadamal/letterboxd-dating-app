// Android's own shrinker (R8) may make the code faster too, not only smaller, as Google Play asks for. Expo 57's template
// still names the older list of rules, which switches that off; Expo 58's names the newer one by itself. Wayfare does the same.
const { withAppBuildGradle } = require('expo/config-plugins')

const OLDER = 'getDefaultProguardFile("proguard-android.txt")'
const NEWER = 'getDefaultProguardFile("proguard-android-optimize.txt")'

function fasterCode(buildGradle) {
  if (buildGradle.includes(NEWER)) return buildGradle
  if (!buildGradle.includes(OLDER)) throw new Error(`Expo's build.gradle changed: it has no ${OLDER}. See plugins/faster-code.cjs`)
  return buildGradle.replace(OLDER, NEWER)
}

module.exports = (config) =>
  withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = fasterCode(mod.modResults.contents)
    return mod
  })
module.exports.fasterCode = fasterCode
