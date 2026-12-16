const { releaseConfig } = require('./scripts/release-config.cjs')
module.exports = ({ config }) => {
  const release = ['production', 'preview', 'simulator'].includes(process.env.EAS_BUILD_PROFILE) || process.env.TWOTICKETS_RELEASE_CHECK === '1'
  const values = release ? releaseConfig(process.env) : null
  const projectId = values?.projectId || process.env.EXPO_PUBLIC_EAS_PROJECT_ID || config.extra?.eas?.projectId
  // The Play AAB workflow sets the version code for each upload (Play needs a higher one every time).
  const versionCode = Number(process.env.TWOTICKETS_ANDROID_VERSION_CODE)
  const android = Number.isInteger(versionCode) && versionCode > 0 ? { ...config.android, versionCode } : config.android
  // The web version is served under a path on ariyoo.app (for example /kando). scripts/build-web.mjs sets
  // TWOTICKETS_WEB_BASE_URL; phone builds leave it unset and keep the root path.
  const webBase = (process.env.TWOTICKETS_WEB_BASE_URL || '').replace(/\/$/, '')
  // The privacy policy and terms open on ariyoo.app (copies of docs/legal), which loads at once; the API's own
  // /privacy and /terms stay for older app versions but can take a minute to wake on Render's free plan.
  const policies = { privacyPolicyUrl: 'https://ariyoo.app/legal/twotickets/privacy/', termsUrl: 'https://ariyoo.app/legal/twotickets/terms/' }
  return {
    ...config,
    ...(webBase ? { experiments: { ...config.experiments, baseUrl: webBase } } : {}),
    android,
    extra: {
      ...config.extra,
      ...(values ? { webUrl: values.web, ...policies } : {}),
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {})
    }
  }
}
