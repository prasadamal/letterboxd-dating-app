// What counts as the app's phone code for quick updates (app.json → runtimeVersion: fingerprint). An update only
// reaches builds with the same fingerprint, so it can never call phone code a build doesn't have. Left out here, because
// none of it changes what an update can call (anything else that changes needs a new build first):
//   - npm scripts and .gitignore
//   - eas.json: signing, build type and channel. Its EXPO_PUBLIC_* values that matter to the phone code get there
//     through app.config.js, which stays in.
//   - the version and build numbers: Expo counts the build number itself.
// Libraries, plugins, permissions, icons, google-services.json and the rest of the app config stay in.
// tests/quickUpdates.test.cjs checks this file.
const { SourceSkips } = require('expo/fingerprint')

/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips:
    SourceSkips.PackageJsonAndroidAndIosScriptsIfNotContainRun |
    SourceSkips.PackageJsonScriptsAll |
    SourceSkips.GitIgnore |
    SourceSkips.ExpoConfigVersions,
  ignorePaths: ['eas.json']
}
