const { releaseConfig } = require('./scripts/release-config.cjs')
const { androidPushConfig } = require('./scripts/push-config.cjs')
// Read only for an iPhone build: a file that is read here counts in the fingerprint, and Android's must not change.
const iphoneConfig = (config) => require('./scripts/iphone-config.cjs').iphoneConfig(config)
module.exports = ({ config }) => {
  const release = ['production', 'preview', 'simulator'].includes(process.env.EAS_BUILD_PROFILE) || process.env.TWOTICKETS_RELEASE_CHECK === '1'
  const values = release ? releaseConfig(process.env) : null
  const projectId = values?.projectId || process.env.EXPO_PUBLIC_EAS_PROJECT_ID || config.extra?.eas?.projectId
  // The Play AAB workflow sets the version code for each upload (Play needs a higher one every time).
  const versionCode = Number(process.env.TWOTICKETS_ANDROID_VERSION_CODE)
  // Android push (FCM): Firebase's google-services.json, from the GOOGLE_SERVICES_JSON file variable or a local copy.
  // A Play build without it stops (scripts/push-config.cjs); the app skips asking for notifications when it's missing.
  const push = androidPushConfig({ env: process.env, dir: __dirname, packageName: config.android.package, configured: config.android.googleServicesFile })
  const android = {
    ...config.android,
    ...(Number.isInteger(versionCode) && versionCode > 0 ? { versionCode } : {}),
    ...(push.googleServicesFile ? { googleServicesFile: push.googleServicesFile } : {})
  }
  // The web version is served under a path on ariyoo.app (for example /twotickets). scripts/build-web.mjs sets
  // TWOTICKETS_WEB_BASE_URL; phone builds leave it unset and keep the root path.
  const webBase = (process.env.TWOTICKETS_WEB_BASE_URL || '').replace(/\/$/, '')
  // The privacy policy and terms open on ariyoo.app (copies of docs/legal), which loads at once; the API's own
  // /privacy and /terms, on Render, are only for older app versions.
  const policies = { privacyPolicyUrl: 'https://ariyoo.app/legal/twotickets/privacy/', termsUrl: 'https://ariyoo.app/legal/twotickets/terms/' }
  // The device check (e2e/) gets its updates from the stand-in server; a release always asks Expo.
  const testUpdates = !release && process.env.TWOTICKETS_TEST_UPDATES_URL
  return {
    ...(process.env.TWOTICKETS_IPHONE === '1' ? iphoneConfig(config) : config),
    ...(testUpdates ? { updates: { ...config.updates, url: testUpdates } } : {}),
    ...(webBase ? { experiments: { ...config.experiments, baseUrl: webBase } } : {}),
    android,
    extra: {
      ...config.extra,
      androidPush: push.enabled,
      ...(values ? { webUrl: values.web, ...policies } : {}),
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {})
    }
  }
}
