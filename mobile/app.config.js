const { releaseConfig } = require('./scripts/release-config.cjs')
module.exports = ({ config }) => {
  const release = ['production', 'preview', 'simulator'].includes(process.env.EAS_BUILD_PROFILE) || process.env.TWOTICKETS_RELEASE_CHECK === '1'
  const values = release ? releaseConfig(process.env) : null
  const projectId = values?.projectId || process.env.EXPO_PUBLIC_EAS_PROJECT_ID || config.extra?.eas?.projectId
  // The Play AAB workflow sets the version code for each upload (Play needs a higher one every time).
  const versionCode = Number(process.env.TWOTICKETS_ANDROID_VERSION_CODE)
  const android = Number.isInteger(versionCode) && versionCode > 0 ? { ...config.android, versionCode } : config.android
  // The web version is served under a path on ariyoo.app (for example /twotickets). scripts/build-web.mjs sets
  // TWOTICKETS_WEB_BASE_URL; phone builds leave it unset and keep the root path.
  const webBase = (process.env.TWOTICKETS_WEB_BASE_URL || '').replace(/\/$/, '')
  return {
    ...config,
    ...(webBase ? { experiments: { ...config.experiments, baseUrl: webBase } } : {}),
    android,
    extra: {
      ...config.extra,
      ...(values ? { webUrl: values.web, privacyPolicyUrl: `${values.web}/privacy`, termsUrl: `${values.web}/terms` } : {}),
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {})
    }
  }
}
