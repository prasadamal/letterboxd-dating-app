const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { androidPushConfig } = require('../scripts/push-config.cjs')

const PACKAGE = 'app.ariyoo.twotickets'
const playBuild = { EAS_BUILD: 'true', EAS_BUILD_PLATFORM: 'android', EAS_BUILD_PROFILE: 'production' }

function folderWith(packageName) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-push-'))
  if (packageName !== undefined) {
    const json = { project_info: { project_number: '1' }, client: [{ client_info: { android_client_info: { package_name: packageName } } }] }
    fs.writeFileSync(path.join(dir, 'google-services.json'), JSON.stringify(json))
  }
  return dir
}

test('a google-services.json next to app.json for this app turns Android push on', () => {
  const push = androidPushConfig({ env: {}, dir: folderWith(PACKAGE), packageName: PACKAGE })
  assert.deepEqual(push, { googleServicesFile: './google-services.json', enabled: true })
})

test('the GOOGLE_SERVICES_JSON file variable wins, and is checked when this machine can read it', () => {
  const dir = folderWith(PACKAGE)
  const file = path.join(dir, 'google-services.json')
  assert.equal(androidPushConfig({ env: { GOOGLE_SERVICES_JSON: file }, dir: folderWith(undefined), packageName: PACKAGE }).googleServicesFile, file)
  // A secret file variable isn't on a laptop: nothing to check there, the build server reads it.
  const unseen = androidPushConfig({ env: { GOOGLE_SERVICES_JSON: '/eas/secret/google-services.json' }, dir, packageName: PACKAGE })
  assert.deepEqual(unseen, { googleServicesFile: '/eas/secret/google-services.json', enabled: true })
})

test('a file made for another package name stops the build with a plain reason', () => {
  for (const other of ['com.twotickets.app', '']) {
    assert.throws(() => androidPushConfig({ env: {}, dir: folderWith(other), packageName: PACKAGE }), /app\.ariyoo\.twotickets/)
  }
  const dir = folderWith(undefined)
  fs.writeFileSync(path.join(dir, 'google-services.json'), '{ not json')
  assert.throws(() => androidPushConfig({ env: {}, dir, packageName: PACKAGE }), /isn't JSON/)
})

test('the Play build stops without the file; laptops, iOS, previews and dev builds carry on without push', () => {
  const dir = folderWith(undefined)
  assert.throws(() => androidPushConfig({ env: playBuild, dir, packageName: PACKAGE }), /GOOGLE_SERVICES_JSON/)
  assert.throws(() => androidPushConfig({ env: { TWOTICKETS_REQUIRE_PUSH: '1' }, dir, packageName: PACKAGE }), /GOOGLE_SERVICES_JSON/)
  for (const env of [{}, { EAS_BUILD_PROFILE: 'production' }, { ...playBuild, EAS_BUILD_PLATFORM: 'ios' }, { ...playBuild, EAS_BUILD_PROFILE: 'preview' }, { ...playBuild, TWOTICKETS_ALLOW_NO_PUSH: '1' }]) {
    assert.deepEqual(androidPushConfig({ env, dir, packageName: PACKAGE }), { googleServicesFile: undefined, enabled: false })
  }
})
