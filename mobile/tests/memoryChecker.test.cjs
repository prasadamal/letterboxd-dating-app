const test = require('node:test')
const assert = require('node:assert/strict')
const { withoutMemoryChecker } = require('../plugins/memory-checker.cjs')

test("Android's memory checker, which could close the app while it opens, is off, and nothing else changes", () => {
  const application = { $: { 'android:name': '.MainApplication', 'android:allowBackup': 'false' }, activity: [{ $: { 'android:name': '.MainActivity' } }] }
  const manifest = withoutMemoryChecker({ manifest: { application: [structuredClone(application)] } })
  assert.deepEqual(manifest.manifest.application, [{ ...application, $: { ...application.$, 'android:gwpAsanMode': 'never' } }])
})

test('the app is built with it', () => {
  assert.ok(require('../app.json').expo.plugins.includes('./plugins/memory-checker.cjs'))
})
