// What was tapped just now opens, also when Android had closed the app in the background to free memory. Opening an app
// again, Android first repeats what it was opened with the last time (a link, a notification), and hands over what was
// tapped just now a moment later, before the app's own code runs. That code then asks this start screen what opened the
// app (React Native's Linking.getInitialURL), and without the lines below it only hears of the first. So Google's answer
// from the browser was lost, and nobody could sign in that way. Once the app looks for quick updates (expo-updates), Expo
// drops the second altogether, and the chat behind a tapped notification is lost too.
// Here the first is dropped, and the second counts as what opened the app. Opened from the list of recent apps, there is
// nothing new either.
const { withMainActivity } = require('expo/config-plugins')

const START = 'override fun onCreate(savedInstanceState: Bundle?) {'
const TAKE_OVER = `override fun onNewIntent(intent: android.content.Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }

  `
const FRESH = `
    val fromRecents = (intent.flags and android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
    if (savedInstanceState != null || fromRecents) {
      intent = android.content.Intent(android.content.Intent.ACTION_MAIN)
      expo.modules.linking.ExpoLinkingModule.initialURL = null
    }
    // Only what Expo did not take comes here, because the app was not loaded yet: the libraries look at it as at a start.
    addOnNewIntentListener {
      it.data?.let { url -> expo.modules.linking.ExpoLinkingModule.initialURL = url }
      expo.modules.notifications.service.delegates.ExpoNotificationLifecycleListener().onCreate(this, null)
    }`

function freshStart(mainActivity) {
  if (mainActivity.includes(FRESH)) return mainActivity
  if (!mainActivity.includes(START) || mainActivity.includes('fun onNewIntent(')) {
    throw new Error(`Expo's MainActivity changed: it has no "${START}", or its own onNewIntent. See plugins/fresh-start.cjs`)
  }
  return mainActivity.replace(START, () => TAKE_OVER + START + FRESH)
}

module.exports = (config) =>
  withMainActivity(config, (mod) => {
    mod.modResults.contents = freshStart(mod.modResults.contents)
    return mod
  })
module.exports.freshStart = freshStart
