// Lines keep their last word on Android 15 and newer. React Native makes a text box as wide as its letters' official
// widths. From Android 15 on, a text view also counts ink that leans over the edge, as handwriting does: the line then
// needs more room than it got, and its last word moves to a second line that nobody sees ("the year in films, yours").
// This keeps the way of Android 14 for the whole app. React Native's coming versions do the same (ReactTextView,
// setUseBoundsForWidth), so this step can go once the app uses one.
const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins')

const { assignStylesValue } = AndroidConfig.Styles

function textWidths(styles) {
  const add = (parent, name, value) => {
    styles = assignStylesValue(styles, { add: true, parent, name, value })
  }
  add({ name: 'AppText', parent: 'Widget.AppCompat.TextView' }, 'android:useBoundsForWidth', 'false')
  add({ name: 'AppTheme' }, 'android:textViewStyle', '@style/AppText')
  return styles
}

module.exports = (config) =>
  withAndroidStyles(config, (mod) => {
    mod.modResults = textWidths(mod.modResults)
    return mod
  })
module.exports.textWidths = textWidths
