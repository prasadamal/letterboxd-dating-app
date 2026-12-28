#!/usr/bin/env node
// Makes the quick updates that the device check (device-checks.sh) offers to the installed app, from a real
// `expo export` of the same code:
//   good        the app's own code again, as an update: Settings then shows its ID after the version
//   other-build the same, but made for a build with other phone code: the app must never run it
//   broken      the same with an error before the first screen: the app must drop it by itself and open again
//   better, later, last     the app's own code again, each newer than the one before, for the line "A new version is ready"
//   broken-too  the broken one once more, for a tap on that line's "Restart"
//
//   node e2e/make-updates.mjs <export folder> <the same export as readable JavaScript> <fingerprint> <address the phone uses> <expo config, JSON> > ids
import { createHash, randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const [folder, readable, runtimeVersion, address, configFile] = process.argv.slice(2)
const expoClient = JSON.parse(readFileSync(configFile, 'utf8'))
const { bundle, assets } = JSON.parse(readFileSync(path.join(folder, 'metadata.json'), 'utf8')).fileMetadata.android
const types = { png: 'image/png', jpg: 'image/jpeg', ttf: 'font/ttf', js: 'application/javascript' }

function asset(file, ext) {
  const data = readFileSync(path.join(folder, file))
  return {
    key: createHash('md5').update(data).digest('hex'),
    hash: createHash('sha256').update(data).digest('base64url'),
    contentType: types[ext] || 'application/octet-stream',
    fileExtension: `.${ext}`,
    url: `${address}/${file}`
  }
}

// React Native itself starts, as it would in a real mistake, and then the app's first line fails.
const scripts = path.join(readable, '_expo', 'static', 'js', 'android')
const code = readFileSync(path.join(scripts, readdirSync(scripts).find((f) => f.endsWith('.js'))), 'utf8')
const start = code.lastIndexOf('\n__r(')
if (start < 0) throw new Error('Could not find where the app starts in its JavaScript')
writeFileSync(path.join(folder, 'broken.js'), `${code.slice(0, start)}\nthrow new Error('This update is broken on purpose (device check)');${code.slice(start)}`)
const offers = [
  ['other-build', asset(bundle, 'js'), '0'.repeat(40)],
  ['good', asset(bundle, 'js'), runtimeVersion],
  ['broken', asset('broken.js', 'js'), runtimeVersion],
  ['better', asset(bundle, 'js'), runtimeVersion],
  ['later', asset(bundle, 'js'), runtimeVersion],
  ['broken-too', asset('broken.js', 'js'), runtimeVersion],
  ['last', asset(bundle, 'js'), runtimeVersion]
]
offers.forEach(([name, launchAsset, runtime], i) => {
  const id = randomUUID()
  // Each a minute newer than the last, as the app only takes something newer than what it has.
  const manifest = { id, createdAt: new Date(Date.now() + i * 60_000).toISOString(), runtimeVersion: runtime, launchAsset, assets: assets.map((a) => asset(a.path, a.ext)), metadata: {}, extra: { expoClient } }
  writeFileSync(path.join(folder, `${name}.json`), JSON.stringify(manifest))
  console.log(`${name} ${id.replace(/-/g, '').slice(0, 8)}`)
})
