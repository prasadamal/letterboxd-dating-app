// Android push needs Firebase's google-services.json: without it the phone can't get a push token, so the daily
// reminder, match and message notifications never arrive (Expo: push-notifications/fcm-credentials).
//
// Where the file comes from, first match wins:
// 1. GOOGLE_SERVICES_JSON: an Expo Services file environment variable (expo.dev → Project → Environment
//    variables → type File, name GOOGLE_SERVICES_JSON). On the build server it holds the path to the file.
// 2. mobile/google-services.json: a copy saved next to app.json (git-ignored: this repository is public).
const fs = require('node:fs')
const path = require('node:path')

function findGoogleServicesFile(env, dir) {
  const fromEnv = String(env.GOOGLE_SERVICES_JSON || '').trim()
  if (fromEnv) return fromEnv
  return fs.existsSync(path.join(dir, 'google-services.json')) ? './google-services.json' : undefined
}

// Plain words for what's wrong with the file, or '' when it is fine. A file this machine can't read (a secret
// file variable while EAS CLI reads the config on a laptop) isn't checked here; the build server reads it.
function googleServicesProblem(file, dir, packageName) {
  const full = path.resolve(dir, file)
  if (!fs.existsSync(full)) return ''
  let json
  try {
    json = JSON.parse(fs.readFileSync(full, 'utf8'))
  } catch {
    return `${file} is not a valid google-services.json (it isn't JSON). Download it again from Firebase.`
  }
  const packages = (Array.isArray(json.client) ? json.client : [])
    .map((client) => client?.client_info?.android_client_info?.package_name)
    .filter(Boolean)
  if (!packages.includes(packageName)) {
    return (
      `${file} is for ${packages.length ? packages.join(', ') : 'no Android app'}, not ${packageName}. ` +
      `In Firebase, add an Android app with package name ${packageName} and download its google-services.json.`
    )
  }
  return ''
}

// The Play build (production profile, on Expo Services) or the GitHub Play workflow (TWOTICKETS_REQUIRE_PUSH=1)
// stops when the file is missing. EAS_BUILD and EAS_BUILD_PLATFORM exist only on the build server, so `eas build`
// on a laptop never stops here. TWOTICKETS_ALLOW_NO_PUSH=1 builds without push anyway (say so to testers).
function pushRequired(env) {
  if (env.TWOTICKETS_ALLOW_NO_PUSH === '1') return false
  if (env.TWOTICKETS_REQUIRE_PUSH === '1') return true
  return env.EAS_BUILD === 'true' && env.EAS_BUILD_PLATFORM === 'android' && env.EAS_BUILD_PROFILE === 'production'
}

/** The Android push settings for the app config: { googleServicesFile, enabled }. Throws when a build must stop. */
function androidPushConfig({ env, dir, packageName, configured }) {
  const file = configured || findGoogleServicesFile(env, dir)
  if (file) {
    const problem = googleServicesProblem(file, dir, packageName)
    if (problem) throw new Error(problem)
    return { googleServicesFile: file, enabled: true }
  }
  if (pushRequired(env)) {
    throw new Error(
      `Android push needs google-services.json for ${packageName}, and this Play build has none. ` +
        'Upload it as the file environment variable GOOGLE_SERVICES_JSON on expo.dev (docs/production/PUSH_NOTIFICATIONS.md). ' +
        'To build without notifications anyway, set TWOTICKETS_ALLOW_NO_PUSH=1.'
    )
  }
  return { googleServicesFile: undefined, enabled: false }
}

module.exports = { androidPushConfig, findGoogleServicesFile, googleServicesProblem, pushRequired }
