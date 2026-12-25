const test = require('node:test')
const assert = require('node:assert/strict')
const { textWidths } = require('../plugins/text-widths.cjs')

// The style file as Expo writes it for the app.
const written = () => ({
  resources: {
    style: [
      { $: { name: 'AppTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' }, item: [{ _: '@drawable/rn_edit_text_material', $: { name: 'android:editTextBackground' } }] },
      { $: { name: 'Theme.App.SplashScreen', parent: 'AppTheme' }, item: [{ _: '@drawable/splashscreen_logo', $: { name: 'android:windowBackground' } }] }
    ]
  }
})
const items = (styles, name) => {
  const found = styles.resources.style.filter((s) => s.$.name === name)
  assert.equal(found.length, 1, `one style called ${name}`)
  return Object.fromEntries(found[0].item.map((i) => [i.$.name, i._]))
}

test('every text in the app breaks its lines the way React Native measured them, also on Android 15 and newer', () => {
  const styles = textWidths(written())
  assert.deepEqual(items(styles, 'AppTheme'), { 'android:editTextBackground': '@drawable/rn_edit_text_material', 'android:textViewStyle': '@style/AppText' })
  assert.deepEqual(items(styles, 'AppText'), { 'android:useBoundsForWidth': 'false' })
  assert.equal(styles.resources.style.find((s) => s.$.name === 'AppText').$.parent, 'Widget.AppCompat.TextView', 'everything else about text stays as it was')
  assert.deepEqual(items(styles, 'Theme.App.SplashScreen'), { 'android:windowBackground': '@drawable/splashscreen_logo' })
})

test('writing the styles twice changes nothing more', () => {
  const once = textWidths(written())
  assert.deepEqual(textWidths(structuredClone(once)), once)
})

test('the app is built with it', () => {
  assert.ok(require('../app.json').expo.plugins.includes('./plugins/text-widths.cjs'))
})
