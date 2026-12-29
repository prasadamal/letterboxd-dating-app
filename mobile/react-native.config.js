// Google's own sign-in window needs its library on Android only. On the iPhone "Continue with Google" opens Google's page
// in Apple's secure sign-in sheet (lib/googleAuth.ts), so Google's library stays out of the iPhone app: it is one thing
// less to download, and it closes an app that has no iPhone client ID set up in Google Cloud.
// It also has a part for Expo, which Expo finds by itself: package.json leaves that one out ("expo" → "autolinking").
module.exports = {
  dependencies: { '@react-native-google-signin/google-signin': { platforms: { ios: null } } }
}
