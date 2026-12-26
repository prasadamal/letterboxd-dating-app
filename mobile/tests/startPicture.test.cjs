const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('pngjs')
const { expo } = require('../app.json')

// Android 12 and newer shows the start picture through a round window, 192 dp across. What lies outside is cut off:
// the name under the tickets had lost half of its first and last letter.
test('the whole logo fits in the round window Android shows while the app starts', () => {
  const [, splash] = expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen')
  const { width, height, data } = PNG.sync.read(fs.readFileSync(path.join(__dirname, '..', splash.image)))
  let farthest = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 40) farthest = Math.max(farthest, Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2))
    }
  }
  const reach = (farthest / width) * splash.imageWidth
  assert.ok(reach > 80 && reach <= 96, `the logo reaches ${reach.toFixed(1)} dp from the middle, and 96 dp shows`)
})
